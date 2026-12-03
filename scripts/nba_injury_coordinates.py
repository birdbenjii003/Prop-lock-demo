"""Candidate-only extraction using pdfplumber table geometry, not character offsets."""
import datetime as dt
import hashlib
import re
from io import BytesIO
from scripts.nba_injury_extract import CODES, TEAM_NAMES, STATUSES
from scripts.probe_nba_official_injury import LIMIT, inspect_layout

def clean(value):
    return " ".join((value or "").split())

def extract_tables(tables):
    groups = []
    keys = set()
    date = clock = matchup = current = None
    explicit = set()
    for table in tables:
        for raw in table:
            if len(raw) != 7:
                raise ValueError("Unexpected coordinate table width")
            d,t,m,team,player,status,reason = map(clean,raw)
            if (d,t,m,team,player,status,reason) == ("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"):
                continue
            if not any((d,t,m,team,player,status,reason)):
                continue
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

def header_geometry(found):
    """Return physical column edges from an exact seven-cell header, if present."""
    matches = []
    for table in found:
        for index, row in enumerate(table.extract()):
            if tuple(map(clean,row)) != HEADER:
                continue
            cells = table.rows[index].cells
            if len(cells)!=7 or any(c is None for c in cells):
                raise ValueError("Header calibration: incomplete header cells")
            if any(c[2]<=c[0] for c in cells):
                raise ValueError("Header calibration: invalid cell widths")
            if any(abs(a[2]-b[0])>1 for a,b in zip(cells,cells[1:])):
                raise ValueError("Header calibration: nonadjacent columns")
            edges = (cells[0][0], *(c[2] for c in cells))
            if any(b<=a for a,b in zip(edges,edges[1:])):
                raise ValueError("Header calibration: unordered edges")
            matches.append(edges)
    if len(matches)>1:
        raise ValueError("Header calibration: ambiguous headers")
    return matches[0] if matches else None

def continuation_geometry(found_by_page, page_sizes):
    """Validate reusable column geometry independently of record extraction."""
    if not found_by_page or len(found_by_page)!=len(page_sizes):
        raise ValueError("Header calibration: missing pages")
    baseline = header_geometry(found_by_page[0])
    if baseline is None:
        raise ValueError("Header calibration: first page header missing")
    width,height = page_sizes[0]
    if baseline[0]<0 or baseline[-1]>width+1:
        raise ValueError("Header calibration: edges outside page")
    results = []
    for index,(found,size) in enumerate(zip(found_by_page,page_sizes),1):
        if any(abs(a-b)>1 for a,b in zip(size,(width,height))):
            raise ValueError(f"Header calibration: page {index} size changed")
        observed = header_geometry(found)
        if observed is not None and any(abs(a-b)>1 for a,b in zip(observed,baseline)):
            raise ValueError(f"Header calibration: page {index} header shifted")
        results.append(dict(page=index,source="OBSERVED" if observed else "INHERITED",
                            edges=baseline))
    return results

def extract_pdf(raw, filename, layout):
    import pdfplumber
    if not raw.startswith(b"%PDF-") or len(raw)>LIMIT:
        raise ValueError("Invalid PDF")
    audit = inspect_layout(layout,filename,hashlib.sha256(raw).hexdigest())
    tables = []
    with pdfplumber.open(BytesIO(raw)) as pdf:
        if len(pdf.pages)!=audit["pages"]:
            raise ValueError("Coordinate page count mismatch")
        found_by_page = [page.find_tables(table_settings={"vertical_strategy":"lines","horizontal_strategy":"lines","snap_tolerance":3,"join_tolerance":3}) for page in pdf.pages]
        geometry = continuation_geometry(found_by_page, [(p.width,p.height) for p in pdf.pages])
        # Independent gate: reported before the existing record extraction.
        print("HEADER_GEOMETRY_PASS", [(g["page"],g["source"]) for g in geometry],
              "edges", [round(x,2) for x in geometry[0]["edges"]], flush=True)
        for i,found in enumerate(found_by_page,1):
            tables.extend(page_tables(found,i))
    groups = extract_tables(tables)
    # Independent conservative count gate; ambiguous count means no acceptance.
    if sum(len(g["entries"]) for g in groups)!=audit["status_word_markers"]:
        raise ValueError("Coordinate status count mismatch")
    if sum(not g["reportSubmitted"] for g in groups)!=audit["unsubmitted_markers"]:
        raise ValueError("Coordinate submission count mismatch")
    if len(groups)!=2*audit["matchup_markers"]:
        raise ValueError("Coordinate matchup count mismatch")
    return dict(status="CANDIDATE_EXTRACTION",audit=audit,groups=groups,method="PDF_CELL_GEOMETRY")
