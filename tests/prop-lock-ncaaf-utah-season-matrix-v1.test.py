import importlib.util
from pathlib import Path
p=Path(__file__).resolve().parents[1]/"scripts"/"prop-lock-ncaaf-utah-season-matrix-v1.py"
s=importlib.util.spec_from_file_location("p",p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
header="    Player GP-GS "+" ".join(m.COLUMNS)
lines=[f"{i%99} Player {i} 2/1 START XXX "+" ".join(["..."]*10) for i in range(60)]
r=m.parse(header+"\n"+"\n".join(lines));assert len(r["rows"])==60 and r["rows"][0]["states"][1]=="PLAYED"
