#!/usr/bin/env python3
"""Create the hollowvale repo + enable GitHub Pages (gh-pages branch).

Uses the stored `custom.github` connector credential (never a raw key).
"""
import json
import sys
import urllib.request
import urllib.error

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

API = "https://api.github.com"
ALLOWED = ["api.github.com"]
CRED = "custom.github"
REPO = "jaydonweircontracting-ux/hollowvale"


def api(method, path, payload=None):
    url = API + path
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    if data:
        req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, CRED, allowed_hosts=ALLOWED)
    try:
        with urllib.request.urlopen(req) as resp:
            if resp.status == 204:
                return {}
            return read_json_response(resp)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:600]
        raise RuntimeError(f"GitHub API {method} {path} -> HTTP {e.code}: {body}")


def main():
    action = sys.argv[1]
    if action == "create":
        try:
            r = api("POST", "/user/repos", {
                "name": "hollowvale",
                "description": "Hollowvale — a blank 2D world: green grass, a player sprite, and a RuneScape-style 600ms tick clock. Vite + TypeScript + Canvas 2D.",
                "public": True,
                "has_issues": True,
                "has_projects": False,
                "has_wiki": False,
            })
            print("created:", r.get("full_name"), r.get("html_url"))
        except RuntimeError as e:
            if "422" in str(e) and "already exists" in str(e):
                print("repo already exists")
            else:
                raise
    elif action == "pages":
        try:
            r = api("POST", f"/repos/{REPO}/pages", {"source": {"branch": "gh-pages", "path": "/"}})
            print("pages created:", r.get("html_url"), "status:", r.get("status"))
        except RuntimeError as e:
            if "409" in str(e):
                r = api("PUT", f"/repos/{REPO}/pages", {"source": {"branch": "gh-pages", "path": "/"}})
                print("pages updated:", r.get("html_url"), "status:", r.get("status"))
            else:
                raise
    elif action == "status":
        r = api("GET", f"/repos/{REPO}/pages")
        print("pages:", r.get("html_url"), "status:", r.get("status"))
    else:
        print("unknown action", action)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
