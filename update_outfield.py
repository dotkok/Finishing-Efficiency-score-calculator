"""
Inchstone's daily step: match details in, scores out (outfield.py).
====================================================================
    python update_outfield.py               # read new match details, score, check, save
    python update_outfield.py --no-fetch    # score what is already read
    python update_outfield.py --dry-run     # everything but the save
    python update_outfield.py --measure     # how steady each measure is, on today's matches
    python update_outfield.py --measure --save   # ...and keep those numbers

Runs after update_2026.py in the site's daily job, on the season that step
has just read, and apart from it: if this fails, FES still updates.

1. For each league match update_2026.py knows, read what happened in it
   (events/{id}/incidents/) and each player's numbers (events/{id}/player-stats/)
   into data/bzzoiro/matches.db, two requests a match. A match is read again
   until 48 hours after kick-off, as the feed corrects itself for a while.
   At most --limit matches a run, so the first run of a season catches up over
   a day or two without eating the budget FES needs.
2. Score, once every match has its details (outfield.build).
3. Check the candidate (outfield.check). Only a clean one replaces
   web/public/data/2026/outfield.json, matches.json, goals.json, scores.json, few.json and
   the folder goals/; a failing one changes nothing, and the last good scores
   stay.

Exit 0 saved (or dry run passed), 1 failed, 2 the budget ran out, 3 still
catching up (nothing scored yet, nothing wrong).
"""

from __future__ import annotations

import argparse
import json
import os
import sys

import fetch_bzzoiro
import outfield
from sources import bzzoiro as bz

LIMIT = 900     # matches a run: 1,800 requests, about half an hour at one a second


def _keep(k, v) -> bool:
    return v not in (None, 0) and not isinstance(v, (dict, list))


def trim(rows: list) -> list:
    """A match's player rows: only those who played, without their empty counters."""
    return [{k: v for k, v in r.items() if k in ("player_id", "team_id") or _keep(k, v)}
            for r in rows if (r.get("minutes_played") or 0) > 0]


def league_events(main) -> list:
    """(id, kick-off) of every league match update_2026.py has read."""
    out = {}
    for _, _, events in bz.raw_items(main, "events"):
        for e in events:
            if (e.get("stage") or "regular-season") == "regular-season" and not e.get("replaced_by"):
                out[e["id"]] = e["event_date"]
    return sorted(out.items())


def fetch(client: bz.Client, main, con, limit: int = LIMIT, log=print, now=bz.utcnow) -> dict:
    done = {"read": 0, "settled": 0, "left": 0}
    todo = []
    for eid, kickoff in league_events(main):
        have = bz.get_raw(con, "inc", eid), bz.get_raw(con, "mp", eid)
        if all(h and fetch_bzzoiro.settled(h[0], kickoff) for h in have):
            done["settled"] += 1
        else:
            todo.append(eid)
    try:
        for eid in todo[:limit]:
            bz.put_raw(con, "inc", eid, client.get(f"events/{eid}/incidents/"), bz.stamp(now()))
            bz.put_raw(con, "mp", eid, trim(bz.results(client.get(f"events/{eid}/player-stats/"))), bz.stamp(now()))
            done["read"] += 1
    except bz.BudgetExhausted as e:
        log(f"STOPPED: {e}. What was read is kept; the next run carries on.")
        done["stopped"] = str(e)
    done["left"] = len(todo) - done["read"]
    done["requests"] = client.made
    return done


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Inchstone's scores: match details in, scores out")
    ap.add_argument("--no-fetch", action="store_true", help="score what is already read")
    ap.add_argument("--dry-run", action="store_true", help="check the candidate, save nothing")
    ap.add_argument("--limit", type=int, default=LIMIT, help="matches read a run")
    ap.add_argument("--measure", action="store_true", help="how steady each measure is, on today's matches")
    ap.add_argument("--save", action="store_true", help="with --measure: keep those numbers")
    ap.add_argument("--out", default=outfield.OUT)
    a = ap.parse_args(argv)

    if not a.no_fetch:
        main_db = bz.open_cache(bz.CACHE_PATH)
        con = bz.open_cache(outfield.MATCHES)
        try:
            # the budget is counted in the season's own cache, shared with update_2026.py
            client = bz.Client(bz.token_from_env(), main_db)
            r = fetch(client, main_db, con, a.limit)
        except bz.BzzoiroError as e:
            print(f"FAILED: {e}")
            return 1
        finally:
            con.close()
            main_db.close()
        print(f"{r['requests']} requests: {r['read']} matches read, {r['settled']} settled from the cache, "
              f"{r['left']} still to read")
        if "stopped" in r:
            return 2
        if r["left"]:
            print("Still catching up: the scores wait until every match is read.")
            return 3

    try:
        new = outfield.build()
    except (RuntimeError, FileNotFoundError) as e:
        print(f"NOT SCORED: {e}")
        return 3 if "no details yet" in str(e) else 1

    if a.measure:
        K = outfield.measure_steadiness(new)
        was = outfield.steadiness()
        for c in outfield.MEASURES:
            print(f"  {c:7} {round(was.get(c, 0)):6} -> {round(K[c]):6}")
        if a.save:
            with open(outfield.STEADY, "w", encoding="utf-8") as f:
                json.dump(K, f, indent=1, sort_keys=True)
            print(f"Saved to {outfield.STEADY}: commit it, then the next run scores with it.")
        return 0

    prev_path = os.path.join(a.out, "outfield.json")
    previous = None
    if os.path.exists(prev_path):
        with open(prev_path, encoding="utf-8") as f:
            previous = json.load(f)
    bad = outfield.check(new, previous)
    if bad:
        print("NOT SAVED: the last good scores stay.")
        for b in bad:
            print(f"  FAIL {b}")
        return 1
    if a.dry_run:
        print("PASS (dry run): nothing was saved.")
        return 0
    outfield.write(new, a.out)
    print(f"SAVED outfield.json, matches.json, goals.json, scores.json, few.json and goals/ to {a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
