"""Preflight all exact release metadata before downloading any pinned asset."""
import hashlib
import json
import re

def preflight(source,tags,prefixes,expected,get):
    selected=[]
    for kind,tag in tags.items():
        metadata=json.loads(get(f"https://api.github.com/repos/{source}/releases/tags/{tag}",4_000_000,True))
        if metadata.get("tag_name")!=tag:raise ValueError("RELEASE_TAG_MISMATCH")
        for year in (2026,2027):
            name=f"{prefixes[kind]}_{year}.csv"
            pin=expected[name]
            url=f"https://github.com/{source}/releases/download/{tag}/{name}"
            matches=[a for a in metadata["assets"] if a["name"]==name]
            if len(matches)!=1:raise ValueError("PINNED_ASSET_UNAVAILABLE:"+name)
            a=matches[0]
            if (not re.fullmatch(r"[a-f0-9]{64}",pin["sha256"])
                or not isinstance(pin["size"],int) or not 0<pin["size"]<=180_000_000
                or a["browser_download_url"]!=url or a.get("digest")!="sha256:"+pin["sha256"]
                or a["size"]!=pin["size"] or a["updated_at"]!=pin["updatedAt"]):
                raise ValueError("PINNED_ASSET_METADATA_CHANGED:"+name)
            selected.append((year,kind,name,url,pin))
    if {x[2] for x in selected}!=set(expected):raise ValueError("PINNED_ASSET_SCOPE_CHANGED")
    return selected

def fetch_exact(source,tags,prefixes,expected,get):
    selected=preflight(source,tags,prefixes,expected,get)
    out={2026:{},2027:{}}
    for year,kind,name,url,pin in selected:
        raw=get(url,pin["size"],False)
        if len(raw)!=pin["size"] or hashlib.sha256(raw).hexdigest()!=pin["sha256"]:
            raise ValueError("PINNED_ASSET_BYTES_CHANGED:"+name)
        out[year][kind]=raw
    return out,expected
