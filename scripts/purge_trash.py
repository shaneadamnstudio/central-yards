#!/usr/bin/env python3
"""Empty the board bin.

A removed block is marked, not destroyed, so the undo in the interface has
something to restore. This clears anything that has been sitting in the bin for
more than a day, file included, so the bucket does not fill with things nobody
asked for.

Run nightly from the sync wrapper. Safe to run by hand; it only ever touches
rows that already carry a deleted_at older than the cutoff.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

URL = os.environ.get("CY_SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("CY_SUPABASE_SERVICE_ROLE_KEY", "")
KEEP_HOURS = 24
BUCKET = "moodboard"


def api(path, method="GET", body=None, headers=None):
    h = {"apikey": KEY, "Authorization": "Bearer " + KEY}
    if body is not None:
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    req = urllib.request.Request(URL + path, method=method, headers=h,
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=45) as r:
        raw = r.read().decode()
        return json.loads(raw) if raw else None


def main():
    if not URL or not KEY:
        print("purge: Supabase is not configured", file=sys.stderr)
        return 1

    cutoff = (datetime.now(timezone.utc) - timedelta(hours=KEEP_HOURS)).isoformat()
    rows = api(f"/rest/v1/board_blocks?select=id,storage_path&deleted_at=lt.{urllib.parse.quote(cutoff)}")
    if not rows:
        print("purge: bin empty")
        return 0

    paths = [r["storage_path"] for r in rows if r.get("storage_path")]
    if paths:
        try:
            api(f"/storage/v1/object/{BUCKET}", method="DELETE", body={"prefixes": paths})
        except Exception as e:  # a missing object should not block the row delete
            print(f"purge: storage sweep skipped ({str(e)[:80]})", file=sys.stderr)

    ids = ",".join(urllib.parse.quote(r["id"]) for r in rows)
    api(f"/rest/v1/board_blocks?id=in.({ids})", method="DELETE")
    print(f"purge: cleared {len(rows)} block(s) from the bin")
    return 0


if __name__ == "__main__":
    sys.exit(main())
