"""Check a deployed read endpoint without publishing synthetic data."""
from urllib.request import urlopen
from urllib.parse import urlsplit
import sys, json, time
base = (sys.argv[1] if len(sys.argv)>1 else input("Dashboard URL: ")).strip().rstrip("/")
u = urlsplit(base)
if u.scheme != "https" or not (u.hostname or "").endswith(".workers.dev") or u.path or u.query or u.fragment:
    raise SystemExit("Expected a workers.dev base URL over HTTPS.")
def latest():
    with urlopen(base+"/api/readings?limit=1",timeout=12) as response:
        return json.load(response)
with urlopen(base,timeout=12) as web:
    if b"DrainWatch" not in web.read():
        raise SystemExit("Dashboard not found.")
previous = None
for _ in range(12):
    data=latest()
    if data["rows"]:
        row=data["rows"][-1]
        age=(data["server_ms"]-row["ts"])/1000
        print("seq",row["seq"],"age",round(age,1),"s",row["status"],"depth",row["water_level_cm"])
        if previous is not None and row["ts"]>previous and age<=45:
            print("Two successive receipt times observed. Compare the sequence and values with Serial Monitor.")
            break
        previous=row["ts"]
    else:
        print("Dashboard ready, waiting for data...")
    time.sleep(4)
else:
    raise SystemExit("No new reading within the check window. Check Wi-Fi, clock sync, TLS and POST status.")
