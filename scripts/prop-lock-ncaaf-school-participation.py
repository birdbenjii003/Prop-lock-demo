"""Bounded, read-only school boxscore participation extraction; no inferred stats."""
import json
import re
import sys
from html.parser import HTMLParser
from urllib.request import Request, urlopen

SAMPLES = [
    {"date":"2024-09-14","teams":{"Alabama":"333","Wisconsin":"275"},"scores":{"Alabama":42,"Wisconsin":10},"url":"https://rolltide.com/sports/football/stats/2024/wisconsin/boxscore/12467"},
    {"date":"2025-11-15","teams":{"Alabama":"333","Oklahoma":"201"},"scores":{"Alabama":21,"Oklahoma":23},"url":"https://rolltide.com/sports/football/stats/2025/oklahoma/boxscore/19781"},
]

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.outside, self.rows, self.row, self.cell = [], [], None, None, None
        self.skip = 0
        self.link, self.links = None, []
        self.linked_name_cells = 0
        self.decorated_name_cells = 0
    def handle_starttag(self, tag, attrs):
        if tag in ("script","style"): self.skip += 1
        if self.skip: return
        if tag == "table":
            if self.rows is not None: raise ValueError("NESTED_TABLE")
            self.rows = []
        elif tag == "tr" and self.rows is not None: self.row = []
        elif tag in ("td","th") and self.row is not None:
            self.cell, self.links, self.link = [], [], None
        elif tag == "a" and self.cell is not None:
            self.link = []
        elif tag == "img":
            alt = dict(attrs).get("alt","")
            if alt:
                # Logo alt text identifies a team outside name links. Player
                # thumbnail alt text is not part of the linked player name.
                if self.cell is not None:
                    self.cell.append(alt)
                elif self.rows is None:
                    self.outside.append(alt)
    def handle_endtag(self, tag):
        if tag in ("script","style"):
            self.skip = max(0,self.skip-1)
            return
        if self.skip: return
        if tag == "a" and self.link is not None:
            self.links.append(" ".join(" ".join(self.link).split()))
            self.link = None
        if tag in ("td","th") and self.cell is not None:
            value = " ".join(" ".join(self.cell).split())
            # Prefer a single directly linked name when a player cell adds
            # decorative image alt or separate accessibility/action text.
            # No substring/fuzzy alias is ever manufactured.
            candidates=[x for x in self.links if x.count(",")==1 and all(z.strip() for z in x.split(","))]
            if self.row is not None and len(self.row)==1 and len(candidates)==1 and re.fullmatch(r"\d{1,2}",self.row[0]):
                self.linked_name_cells+=1
                if value!=candidates[0]: self.decorated_name_cells+=1
                value=candidates[0]
            self.row.append(value)
            self.cell = None
            self.link, self.links = None, []
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        elif tag == "table" and self.rows is not None:
            self.tables.append((" ".join(self.outside), self.rows))
            self.outside, self.rows = [], None
    def handle_data(self, value):
        if self.skip: return
        value = value.strip()
        if not value: return
        if self.cell is not None:
            self.cell.append(value)
            if self.link is not None: self.link.append(value)
        elif self.rows is None: self.outside.append(value)

def extract(html, sample):
    parser = Tables()
    parser.feed(html)
    names = list(sample["teams"])
    date = sample["date"][5:7]+"/"+sample["date"][8:10]+"/"+sample["date"][:4]
    if date not in " ".join(c for c,_ in parser.tables): raise ValueError("DATE_NOT_FOUND")
    scores = []
    for _, rows in parser.tables:
        if not rows or not rows[0] or not re.search(r"\bteam\b",rows[0][0],re.I) or not re.search(r"\btotal\b",rows[0][-1],re.I): continue
        actual = {}
        for row in rows[1:]:
            if not row: continue
            team = [n for n in names if re.search(r"\b"+re.escape(n)+r"\b",row[0],re.I)]
            if len(team)==1 and row[-1].isdigit(): actual[team[0]]=int(row[-1])
        if len(actual)==2 and actual!=sample["scores"]: raise ValueError("SCHOOL_SCORE_CONFLICT")
        if actual == sample["scores"]: scores.append(actual)
    if len(scores) != 1:
        # Some templates label the first cell solely with a logo and the
        # rendered final scoreboard is outside the table. Require the exact
        # date and an unambiguous two-team final-score block in that context.
        blocks=[]
        for context,_ in parser.tables:
            for match in re.finditer(re.escape(date),context):
                segment=context[match.end():match.end()+600]
                for first,second in ((names[0],names[1]),(names[1],names[0])):
                    pattern=(r"\b"+re.escape(first)+r"\b.{0,180}?\b"+str(sample["scores"][first])+
                             r"\s+Final\s+"+str(sample["scores"][second])+r"\b.{0,180}?\b"+re.escape(second)+r"\b")
                    if re.search(pattern,segment,re.I): blocks.append((first,second))
        if len(set(blocks))!=1:
            raise ValueError("SCHOOL_SCORE_NOT_VERIFIED")
    result, sections = [], set()
    active = False
    for context, rows in parser.tables:
        if re.search(r"\bStarters\b",context): active=True
        if not active or not rows: continue
        rows=[r for r in rows if any(r)]
        if not rows: continue
        head = [x.lower() for x in rows[0]]
        if head not in (["#","player","pos."],["#","player"]): continue
        team_matches = [(m.start(), n) for n in names for m in re.finditer(r"\b"+re.escape(n)+r"\b",context,re.I)]
        if not team_matches: raise ValueError("PARTICIPATION_TEAM_NOT_FOUND")
        team = max(team_matches)[1]
        role = "substitute"
        if len(head)==3:
            matches = list(re.finditer(r"\b(Offense|Defense)\b",context,re.I))
            if not matches: raise ValueError("STARTING_ROLE_NOT_FOUND")
            role = matches[-1].group().lower()
            # Ignore redundant display header rows, but never ignore a candidate player.
            rows=[rows[0]]+[r for r in rows[1:] if [x.lower() for x in r]!=head and not (len(r)==1 and r[0].strip().lower() in ("offense","defense"))]
            if not 2<=len(rows)<=12: raise ValueError("STARTER_COUNT_OUT_OF_BOUNDS:"+str(len(rows)-1))
        elif len(rows)<2: raise ValueError("SUBSTITUTES_MISSING")
        if (team,role) in sections: raise ValueError("DUPLICATE_PARTICIPATION_SECTION")
        sections.add((team,role))
        for row in rows[1:]:
            if len(row)!=len(head) or not re.fullmatch(r"\d{1,2}",row[0]) or row[1].count(",")!=1: raise ValueError("PARTICIPANT_ROW_INVALID")
            last,first=map(str.strip,row[1].split(","))
            if not first or not last: raise ValueError("PARTICIPANT_NAME_INVALID")
            result.append({"team":sample["teams"][team],"name":first+" "+last,"jersey":row[0],"role":role})
        if len(sections)==6: break
    if sections != {(n,r) for n in names for r in ("offense","defense","substitute")}: raise ValueError("PARTICIPATION_SECTIONS_MISSING")
    keys=[(r["team"],r["name"].casefold()) for r in result]
    if len(set(keys))!=len(keys): raise ValueError("DUPLICATE_PARTICIPANT")
    return {"date":sample["date"],"scores":{sample["teams"][n]:v for n,v in sample["scores"].items()},"participants":result,"sourceFormatting":{"linkedNameCells":parser.linked_name_cells,"decoratedNameCells":parser.decorated_name_cells}}

def main():
    results=[]
    for sample in SAMPLES:
        with urlopen(Request(sample["url"],headers={"User-Agent":"PropLock historical research audit/1.0"}),timeout=20) as res:
            if res.url!=sample["url"] or res.status!=200: raise ValueError("UNEXPECTED_SOURCE_REDIRECT_OR_STATUS")
            raw=res.read(8*1024*1024+1)
            if len(raw)>8*1024*1024: raise ValueError("SOURCE_TOO_LARGE")
        results.append(extract(raw.decode("utf-8"),sample))
    json.dump(results,sys.stdout)

if __name__ == "__main__":
    try: main()
    except Exception as e:
        print("SCHOOL_PARTICIPATION_SOURCE_FAILED:"+type(e).__name__+":"+str(e)[:120],file=sys.stderr)
        sys.exit(1)
