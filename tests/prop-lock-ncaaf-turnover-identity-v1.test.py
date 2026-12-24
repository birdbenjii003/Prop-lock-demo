import runpy
from pathlib import Path
p=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/prop-lock-ncaaf-turnover-identity-v1.py"))
names=p["index"]([{"team_id":"1","athlete_id":"11","full_name":"John Smith","athlete_display_name":"John Smith"},{"team_id":"2","athlete_id":"22","full_name":"Joe Jones","athlete_display_name":"Joe Jones"},{"team_id":"2","athlete_id":"33","full_name":"John Smith Jr","athlete_display_name":"John Smith Jr"}])
eligible={("1","11"),("2","22"),("2","33")}
def parse(text,conflict=False):
    return p["parse"]({"text":text,"type":"","conflict":conflict},names,eligible,{"2":["ABC"]})[0]
assert parse("John Smith fumbles, recovered by ABC Joe Jones at the 20")=={"fumbler":("1","11"),"recoverer":("2","22"),"opposing_recovery_pair":("1","11")}
assert parse("Pass intercepted by Joe Jones at the 20")=={"interception":("2","22")}
assert not parse("Pass intercepted by John Smith Jr at the 20") # ambiguous prefix
assert not parse("Pass intercepted by Joe Jones, penalty")
assert not parse("Pass intercepted by Joe Jones",True)
assert not parse("Pass defended by Joe Jones")
assert not parse("Fumble forced by Joe Jones")
assert not parse("John Smith fumbles, Joe Jones fumbles, recovered by ABC Joe Jones")
assert not p["match_at"]("Joe Jones at the 20",names,{("1","11")},{})
print("Turnover identity candidate tests passed")
