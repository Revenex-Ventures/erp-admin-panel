"""Read-only, local-only demo authentication smoke test. Run inside WSL.

Pass paths to ignored account/password and public-key files. Never prints secrets.
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:54321"
EMAILS = [
    "principal@revenex.test", "teacher@revenex.test", "student@revenex.test",
    "parent@revenex.test", "admin@revenex.test", "accountant@revenex.test",
]


def post(path, body, headers):
    req = urllib.request.Request(
        BASE + path, json.dumps(body).encode(),
        {"Content-Type": "application/json", **headers}, method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: verify_live.py <ignored-accounts.json> <ignored-local.env>")
    accounts = json.loads(Path(sys.argv[1]).read_text())
    env = {}
    for line in Path(sys.argv[2]).read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    key = env["PUBLISHABLE_KEY"]
    for email in EMAILS:
        status, auth = post("/auth/v1/token?grant_type=password",
                            {"email": email, "password": accounts[email]}, {"apikey": key})
        assert status == 200 and auth.get("access_token"), f"{email}: password sign-in failed ({status})"
        headers = {"apikey": key, "Authorization": "Bearer " + auth["access_token"]}
        status, active = post("/rest/v1/rpc/revenex_demo_mode", {}, headers)
        assert status == 200 and active is True, f"{email}: demo marker unavailable ({status})"
        print(f"PASS {email.split('@')[0]}: password login and server-confirmed demo policy")


if __name__ == "__main__":
    main()
