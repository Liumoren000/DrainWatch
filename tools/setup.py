"""Create the private NodeMCU header locally, outside tracked source."""
from pathlib import Path
from getpass import getpass
from urllib.parse import urlsplit
import json, secrets, re

dest = Path(__file__).resolve().parents[1] / "firmware/DrainWatch/secrets.h"
if dest.exists():
    raise SystemExit("secrets.h already exists. Edit the local file or move it aside first.")
url = input("Your deployed workers.dev URL (https://...): ").strip()
u = urlsplit(url)
if (u.scheme != "https" or not re.fullmatch(r"[a-zA-Z0-9.-]+[.]workers[.]dev", u.netloc)
        or u.path not in ("", "/") or u.query or u.fragment):
    raise SystemExit("Please paste the base HTTPS workers.dev URL only.")
name = input("2.4 GHz Wi-Fi name: ")
password = getpass("Wi-Fi password (hidden): ")
if not name or len(name.encode()) > 32 or len(password.encode()) > 63:
    raise SystemExit("Check the SSID and password lengths.")
token = secrets.token_hex(32)
with dest.open("x", encoding="utf8") as f:
    for k, v in zip(("WIFI_NAME","WIFI_PASSWORD","CLOUD_HOST","WRITE_TOKEN"),
                    (name,password,u.hostname,token)):
        f.write("#define " + k + " " + json.dumps(v,ensure_ascii=False) + "\n")
dest.chmod(0o600)
print("Created secrets.h. Keep it private. Run npx wrangler secret put WRITE_TOKEN")
print("Paste only the value between quotes on the WRITE_TOKEN line when prompted.")
