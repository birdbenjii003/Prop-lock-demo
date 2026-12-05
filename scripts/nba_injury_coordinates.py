"""Candidate-only extraction using pdfplumber table geometry, not character offsets."""
import datetime as dt
import hashlib
import re
from io import BytesIO
from scripts.nba_injury_extract import CODES, TEAM_NAMES, STATUSES
from scripts.probe_nba_official_injury import LIMIT, inspect_layout

def clean(value):
    return " ".join((value or "").split())

def extract_tables(tables, *, allow_incomplete=False):
    groups = []
    keys = set()
    date = clock = matchup = current = None
    explicit = set()
    locations = {}
    structure = []
    for table_index, table in enumerate(tables, 1):
        for row_index, raw in enumerate(table, 1):
            if len(raw) != 7:
                raise ValueError("Unexpected coordinate table width")
            d,t,m,team,player,status,reason = map(clean,raw)
            if (d,t,m,team,player,status,reason) == ("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"):
                continue
            if not any((d,t,m,team,player,status,reason)):
                continue
            if any((d,t,m,team)):
                structure.append((table_index,row_index,d,t,m,CODES.get(team) if team else None))
            if d:
                date = dt.datetime.strptime(d,"%m/%d/%Y").date().isoformat()
                clock = matchup = current = None
            if t:
                if not re.fullmatch(r"(?:0?[1-9]|1[0-2]):[0-5]\d\s*\(ET\)",t):
                    raise ValueError("Unknown coordinate clock")
                clock = t.split()[0].zfill(5)
                matchup = current = None
            if m:
                matchup = m.split("@")
                if len(matchup)!=2 or matchup[0]==matchup[1] or any(x not in TEAM_NAMES for x in matchup):
                    raise ValueError("Unknown coordinate matchup")
                current = None
            if team:
                code = CODES.get(team)
                if not date or not clock or not matchup or code not in matchup:
                    raise ValueError("Unresolved coordinate team label")
                key = (date,clock,*matchup,code)
                if key in keys:
                    raise ValueError("Duplicate coordinate team")
                keys.add(key)
                locations[key] = (table_index,row_index)
                current = dict(gameDate=date,clockET=clock,away=matchup[0],home=matchup[1],team=code,reportSubmitted=True,entries=[])
                groups.append(current)
            if not any((player,status,reason)):
                continue
            if current is None:
                raise ValueError("Orphan coordinate record")
            key = (current["gameDate"],current["clockET"],current["away"],current["home"],current["team"])
            # Merged submission cells can be placed in any of the final three columns.
            values = [v for v in (player,status,reason) if v]
            if len(values)==1 and values[0] in {"NONE","NOT YET SUBMITTED"}:
                if key in explicit or current["entries"]:
                    raise ValueError("Conflicting coordinate submission")
                current["reportSubmitted"] = values[0]=="NONE"
                explicit.add(key)
                continue
            if key in explicit or status not in STATUSES or player.count(",")!=1 or not all(x.strip() for x in player.split(",")):
                raise ValueError("Invalid coordinate player row")
            if any(e["name"]==player for e in current["entries"]):
                raise ValueError("Duplicate coordinate player")
            current["entries"].append(dict(name=player,status=status.upper()))
    if not groups:
        raise ValueError("No coordinate groups")
    for g in groups:
        key = (g["gameDate"],g["clockET"],g["away"],g["home"],g["team"])
        other = g["home"] if g["team"]==g["away"] else g["away"]
        if key not in explicit and not g["entries"]:
            raise ValueError("Coordinate team lacks report evidence")
        if (*key[:4],other) not in keys:
            print("OPPONENT_GROUP_DIAGNOSTIC", {"observed": key, "missing": (*key[:4],other), "location": locations.get(key), "group_keys": sorted(keys), "structure": structure[:150]}, flush=True)
            if not allow_incomplete:
                raise ValueError("Coordinate opponent group missing")
    return groups

def page_tables(found, page_number):
    # Preserve every data table in reading order. Ignore only exact document
    # title/footer regions, never arbitrary tables of unexpected width.
    accepted = []
    for table in sorted(found,key=lambda item:(item.bbox[1],item.bbox[0])):
        rows = table.extract()
        cells = [clean(v) for row in rows for v in row if clean(v)]
        if not cells:
            continue
        joined = " ".join(cells)
        # The full-width title banner may be detected as two overlapping
        # cells containing the same report title. Accept only identical,
        # complete titles, at the top of the page.
        if (len(rows)==1 and len(rows[0])==2 and len(cells)==2
                and cells[0]==cells[1] and table.bbox[1]<80 and table.bbox[3]<=85
                and re.fullmatch(r"Injury Report:\s*\d{2}/\d{2}/\d{2}\s+\d{1,2}:\d{2}\s+[AP]M",cells[0])):
            continue
        if re.fullmatch(r"Injury Report:\s*\d{2}/\d{2}/\d{2}\s+\d{1,2}:\d{2}\s+[AP]M",joined) or re.fullmatch(r"Page \d+ of \d+",joined):
            continue
        if any(len(r)!=7 for r in rows):
            # Expose bounded structural metadata for every detected region.
            # Unknown content remains rejected; never infer a player or team.
            signatures = []
            for cell in cells:
                if re.fullmatch(r"(?:Injury Report:?|Page|of|Game Date|Game Time|Matchup|Team|Player Name|Current Status|Reason|\d{2}/\d{2}/\d{2}|\d{1,2}:\d{2}\s+[AP]M|\d+)",cell):
                    signatures.append(cell)
                elif cell in {"NONE","NOT YET SUBMITTED"} or cell in STATUSES:
                    signatures.append("REPORT_DATA_MARKER:"+cell)
                else:
                    signatures.append("OTHER(length="+str(len(cell))+",words="+str(len(cell.split()))+")")
            raise ValueError(
                f"Coordinate page {page_number}: unsupported table geometry\n"
                f"Widths: {sorted(set(map(len,rows)))}; rows: {len(rows)}\n"
                f"Bounds: {tuple(round(v,1) for v in table.bbox)}\n"
                f"Cell signatures: {signatures[:14]}"
            )
        accepted.append(rows)
    if not accepted:
        raise ValueError(f"Coordinate page {page_number}: no data tables")
    return accepted


HEADER = ("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason")

def header_geometry(words):
    """Locate exact header phrases in a common horizontal band.
    Return text anchors, not inferred cell boundaries."""
    tokens = tuple(token for label in HEADER for token in label.split())
    candidates = []
    # The banner ends near 75 PDF points; inspect the upper body only.
    upper = [w for w in words if 70 <= w["top"] <= 150]
    for seed in upper:
        if seed["text"] != tokens[0]:
            continue
        line = sorted((w for w in upper if abs(w["top"]-seed["top"])<=3),
                      key=lambda w:w["x0"])
        for index in range(len(line)-len(tokens)+1):
            run = line[index:index+len(tokens)]
            if tuple(w["text"] for w in run)!=tokens:
                continue
            if any(a["x1"]>b["x0"]+0.5 for a,b in zip(run,run[1:])):
                continue
            anchors = []
            k=0
            for label in HEADER:
                n=len(label.split())
                anchors.append((run[k]["x0"],run[k+n-1]["x1"]))
                k+=n
            # Deduplicate repeated scans of the same physical words, not
            # separate header bands that share horizontal coordinates.
            candidate=(tuple(anchors), tuple((w["top"],w["bottom"]) for w in run))
            if candidate not in candidates:
                candidates.append(candidate)
    if len(candidates)>1:
        raise ValueError("Header calibration: ambiguous word headers")
    return candidates[0][0] if candidates else None

def header_char_geometry(chars):
    """Match all seven exact labels on one physical baseline, ignoring whitespace."""
    expected = "".join(HEADER).replace(" ","")
    upper = [c for c in chars if 70 <= c["top"] <= 150 and c["text"].strip()]
    candidates = {}
    for seed in upper:
        if seed["text"] != expected[0]:
            continue
        line = sorted((c for c in upper if abs(c["top"]-seed["top"])<=3),
                      key=lambda c:c["x0"])
        # Require an exact entire header band. No fuzzy matching or guessed columns.
        if "".join(c["text"] for c in line)!=expected:
            continue
        if any(a["x1"]>b["x0"]+0.5 for a,b in zip(line,line[1:])):
            continue
        if any(len(c["text"])!=1 for c in line):
            continue
        anchors=[]
        k=0
        for label in HEADER:
            n=len(label.replace(" ",""))
            anchors.append((line[k]["x0"],line[k+n-1]["x1"]))
            k+=n
        key=tuple((c["x0"],c["top"],c["x1"],c["bottom"]) for c in line)
        candidates[key]=tuple(anchors)
    if len(candidates)>1:
        raise ValueError("Header calibration: ambiguous character headers")
    return next(iter(candidates.values()),None)

def continuation_geometry(words_by_page, page_sizes, recognizer=header_geometry):
    """Independent heading anchor gate; does not validate data rows."""
    if not words_by_page or len(words_by_page)!=len(page_sizes):
        raise ValueError("Header calibration: missing pages")
    baseline = recognizer(words_by_page[0])
    if baseline is None:
        raise ValueError("Header calibration: first page header missing from supplied coordinates")
    width,height = page_sizes[0]
    if any(a<0 or b<=a or b>width for a,b in baseline):
        raise ValueError("Header calibration: anchors outside page")
    results=[]
    for index,(words,size) in enumerate(zip(words_by_page,page_sizes),1):
        if any(abs(a-b)>1 for a,b in zip(size,(width,height))):
            raise ValueError(f"Header calibration: page {index} size changed")
        observed=recognizer(words)
        if observed is not None and any(abs(a-b)>1 for old,new in zip(baseline,observed) for a,b in zip(old,new)):
            raise ValueError(f"Header calibration: page {index} header shifted")
        results.append(dict(page=index,source="OBSERVED" if observed else "INHERITED",anchors=baseline))
    return results

def body_character_bands(chars, page_number, page_count):
    """Recover physical text bands without requiring any table borders.
    Keep all body characters; do not assign teams, players or columns here."""
    ordered = sorted((c for c in chars if c["text"].strip()),key=lambda c:(c["top"],c["x0"]))
    bands=[]
    for c in ordered:
        if not bands or c["top"]-bands[-1][0]["top"]>3:
            bands.append([])
        bands[-1].append(c)
    body=[]
    title_count=footer_count=header_count=0
    for band in bands:
        line=sorted(band,key=lambda c:c["x0"])
        compact="".join(c["text"] for c in line)
        top=min(c["top"] for c in line)
        if top<85 and re.fullmatch(r"InjuryReport:\d{2}/\d{2}/\d{2}\d{1,2}:\d{2}[AP]M",compact):
            title_count+=1
            continue
        if re.fullmatch(r"Page"+str(page_number)+r"of"+str(page_count),compact):
            footer_count+=1
            continue
        if 70<=top<=150 and compact=="".join(HEADER).replace(" ",""):
            header_count+=1
            continue
        body.append(line)
    if title_count!=1 or footer_count!=1 or header_count>1 or (page_number==1 and header_count!=1):
        raise ValueError(f"Body geometry page {page_number}: metadata bands title={title_count}, footer={footer_count}, header={header_count}")
    if not body:
        raise ValueError(f"Body geometry page {page_number}: no text bands")
    return body

def validate_body_geometry(chars_by_page, layout):
    """Independent borderless text recovery gate with Poppler text coverage.
    Compare character multisets rather than relying on word segmentation.
    This is coverage evidence only, not row or identity validation."""
    from collections import Counter
    pages=[p for p in layout.split("\f") if p.strip()]
    if len(pages)!=len(chars_by_page):
        raise ValueError("Body geometry: page count mismatch")
    results=[]
    for i,(chars,text) in enumerate(zip(chars_by_page,pages),1):
        bands=body_character_bands(chars,i,len(pages))
        lines=[]
        for line in text.splitlines():
            compact="".join(line.split())
            if not compact:
                continue
            if re.fullmatch(r"InjuryReport:\d{2}/\d{2}/\d{2}\d{1,2}:\d{2}[AP]M",compact) or compact==f"Page{i}of{len(pages)}" or compact=="".join(HEADER).replace(" ",""):
                continue
            lines.append(compact)
        actual=Counter(ch for band in bands for c in band for ch in c["text"] if not ch.isspace())
        expected=Counter("".join(lines))
        if actual!=expected:
            raise ValueError(f"Body geometry page {i}: text coverage mismatch; missing={sum((expected-actual).values())}; extra={sum((actual-expected).values())}; bands={len(bands)}")
        results.append(dict(page=i,bands=len(bands),characters=sum(actual.values())))
    return results

def borderless_rows(bands, anchors, page_number):
    """Recover left-aligned fields from calibrated header starts.
    No team is inferred from a player's name or from roster membership."""
    from bisect import bisect_right
    # The documented report uses left-aligned headings and body fields.
    # Four points of padding accommodate glyph bearings, not whole words.
    starts=[a-4 for a,b in anchors]
    if len(starts)!=7 or any(b<=a for a,b in zip(starts,starts[1:])):
        raise ValueError("Record geometry: invalid column anchors")
    def render(chars):
        value=""
        last=None
        for c in chars:
            if last is not None and c["x0"]-last["x1"]>1.5:
                value+=" "
            value+=c["text"]
            last=c
        return clean(value)
    rows=[]
    for index,band in enumerate(bands,1):
        fields=[[] for _ in range(7)]
        for c in sorted(band,key=lambda c:c["x0"]):
            column=bisect_right(starts,c["x0"])-1
            if column<0 or (column<6 and c["x1"]>starts[column+1]+1):
                raise ValueError(f"Record geometry page {page_number} band {index}: glyph crosses column boundary")
            fields[column].append(c)
        row=[render(cell) for cell in fields]
        d,t,m,team,player,status,reason=row
        compact=lambda s:"".join(s.split())
        if d:
            row[0]=compact(d)
        if t:
            clock=compact(t)
            if re.fullmatch(r"\d{1,2}:\d{2}\(ET\)",clock):
                row[1]=clock.replace("(ET)"," (ET)")
        if m:
            row[2]=compact(m)
        if team:
            # Exact whitespace-insensitive match only; no fuzzy aliases.
            matches=[name for name in CODES if compact(name)==compact(team)]
            if len(matches)!=1:
                raise ValueError(f"Record geometry page {page_number} band {index}: unknown team; glyphs={len(compact(team))}")
            row[3]=matches[0]
        if status:
            matches=[s for s in STATUSES if compact(s)==compact(status)]
            if len(matches)!=1:
                raise ValueError(f"Record geometry page {page_number} band {index}: unknown status; glyphs={len(compact(status))}")
            row[5]=matches[0]
        if compact(reason) in {"NONE","NOTYETSUBMITTED"}:
            row[6]="NONE" if compact(reason)=="NONE" else "NOT YET SUBMITTED"
        elif reason:
            # Reasons are intentionally not part of candidate availability.
            # All body characters were independently checked before this step.
            row[6]=""
        if any(row):
            rows.append(row)
    if not rows:
        raise ValueError(f"Record geometry page {page_number}: no candidate rows")
    return rows

def verify_ordered_records(groups, layout):
    """Cross-check ordered name/status pairs against independent Poppler lines.
    Counts alone cannot establish that the correct player owns a status."""
    compact=lambda s:"".join(s.split())
    lines=[compact(line) for line in layout.splitlines()]
    observed=[]
    for group in groups:
        for entry in group["entries"]:
            status=next(s for s in STATUSES if s.upper()==entry["status"])
            observed.append(compact(entry["name"])+status)
    cursor=0
    for index,marker in enumerate(observed,1):
        while cursor<len(lines) and marker not in lines[cursor]:
            cursor+=1
        if cursor==len(lines):
            raise ValueError(f"Record geometry: ordered player/status cross-check failed at record {index}")
        cursor+=1

def extract_pdf(raw, filename, layout):
    import pdfplumber
    if not raw.startswith(b"%PDF-") or len(raw)>LIMIT:
        raise ValueError("Invalid PDF")
    audit = inspect_layout(layout,filename,hashlib.sha256(raw).hexdigest())
    tables = []
    with pdfplumber.open(BytesIO(raw)) as pdf:
        if len(pdf.pages)!=audit["pages"]:
            raise ValueError("Coordinate page count mismatch")
        words_by_page = [p.dedupe_chars().extract_words() for p in pdf.pages]
        try:
            geometry = continuation_geometry([p.dedupe_chars().chars for p in pdf.pages], [(p.width,p.height) for p in pdf.pages], recognizer=header_char_geometry)
        except ValueError:
            # Show only report heading vocabulary and geometry. Never print
            # unidentified text, player names or injury reasons.
            tokens = {token.casefold() for label in HEADER for token in label.split()}
            words = words_by_page[0]
            print("HEADER_DIAGNOSTIC page=1 size=", (pdf.pages[0].width,pdf.pages[0].height), flush=True)
            for w in sorted(words,key=lambda w:(w["top"],w["x0"])):
                value = w["text"]
                if value.casefold() in tokens or all(t.casefold() in tokens for t in value.split()):
                    print("HEADER_WORD", repr(value), "box", tuple(round(w[k],2) for k in ("x0","top","x1","bottom")), flush=True)
            chars = pdf.pages[0].dedupe_chars().chars
            band = sorted((c for c in chars if abs(c["top"]-107.74)<=3 and c["text"].strip()),key=lambda c:c["x0"])
            observed = "".join(c["text"] for c in band)
            expected = "".join(HEADER).replace(" ","")
            print("HEADER_CHAR_DIAGNOSTIC", "glyphs",len(band),"expected",len(expected),"exact",observed==expected,flush=True)
            print("HEADER_UPPER_BANDS", sorted({round(w["top"],1) for w in words if w["top"]<=180}), flush=True)
            raise
        # Independent gate: reported before the existing record extraction.
        print("HEADER_GEOMETRY_PASS", [(g["page"],g["source"]) for g in geometry],
              "anchors", [[round(x,2) for x in pair] for pair in geometry[0]["anchors"]], flush=True)
        coverage = validate_body_geometry([p.dedupe_chars().chars for p in pdf.pages], layout)
        print("BODY_GEOMETRY_PASS", coverage, flush=True)
        for i,page in enumerate(pdf.pages,1):
            bands = body_character_bands(page.dedupe_chars().chars,i,len(pdf.pages))
            tables.append(borderless_rows(bands,geometry[i-1]["anchors"],i))
        print("RECORD_GEOMETRY_PASS", [len(rows) for rows in tables], flush=True)
    groups = extract_tables(tables, allow_incomplete=True)
    verify_ordered_records(groups,layout)
    # Independent conservative count gate; ambiguous count means no acceptance.
    if sum(len(g["entries"]) for g in groups)!=audit["status_word_markers"]:
        raise ValueError("Coordinate status count mismatch")
    if sum(not g["reportSubmitted"] for g in groups)!=audit["unsubmitted_markers"]:
        raise ValueError("Coordinate submission count mismatch")
    pairs = {}
    for g in groups:
        key = (g["gameDate"],g["clockET"],g["away"],g["home"])
        pairs.setdefault(key,set()).add(g["team"])
    if len(pairs)!=audit["matchup_markers"]:
        raise ValueError("Coordinate matchup count mismatch")
    # Retain every observed group for independent count checks. Never synthesize
    # a missing team or imply availability. Downstream rejects both sides.
    incomplete = [dict(gameDate=k[0],clockET=k[1],away=k[2],home=k[3],
                       missingTeams=sorted(set(k[2:])-teams))
                  for k,teams in sorted(pairs.items()) if teams!=set(k[2:])]
    if incomplete:
        print("MATCHUPS_QUARANTINED", incomplete, flush=True)
    print("CROSS_PAGE_CONTEXT_PASS", len(groups), "groups", flush=True)
    return dict(status="CANDIDATE_EXTRACTION",audit=audit,groups=groups,incompleteMatchups=incomplete,method="PDF_CHARACTER_GEOMETRY")
