"""
The snapshot gate must be able to say no.
==========================================
    python tests/test_snapshot_gate.py     # or: pytest tests/test_snapshot_gate.py

A validator that passes everything is decoration. Each control below breaks a
copy of the live snapshot in one specific way and asserts the validator (or
the publish step) refuses it. The live snapshot itself must pass.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import publish_snapshot  # noqa: E402
import validate_snapshot as vs  # noqa: E402

LIVE = vs.LIVE_DIR


def _copy_live() -> str:
    d = tempfile.mkdtemp(prefix="fes-gate-")
    for n in os.listdir(LIVE):      # 2026/ is another season's folder
        if not n.startswith(".") and os.path.isfile(os.path.join(LIVE, n)):
            shutil.copyfile(os.path.join(LIVE, n), os.path.join(d, n))
    return d


def _edit_players(d: str, fn) -> None:
    p = os.path.join(d, "players.json")
    with open(p, encoding="utf-8") as fh:
        snap = json.load(fh)
    fn(snap)
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(snap, fh, ensure_ascii=False, separators=(",", ":"))


def _codes(rep, severity="FAIL") -> set:
    return {code for (sev, code) in rep.findings if sev == severity}


def _hash_dir(d: str) -> dict:
    return {n: hashlib.sha256(open(os.path.join(d, n), "rb").read()).hexdigest()
            for n in sorted(os.listdir(d)) if not n.startswith(".") and os.path.isfile(os.path.join(d, n))}


def run() -> list[str]:
    baseline = vs.load_baseline(vs.BASELINE)
    out, ok = [], True

    def check(name: str, cond: bool, detail: str = ""):
        nonlocal ok
        ok &= cond
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + detail) if detail else ''}")

    live = vs.validate(LIVE, None, baseline)
    check("live snapshot passes", live.count("FAIL") == 0, f"{live.count('WARN')} warnings")

    bare = vs.validate(LIVE, None, [])
    check("without the known-issues file it FAILS (the file is what passes the reviewed rows)",
          bare.count("FAIL") > 0, ", ".join(sorted(_codes(bare))))

    stale = vs.validate(LIVE, None, baseline + [{"code": "K1-shot-count", "who": "Nobody (Nowhere, La Liga)",
                                                 "reason": "test"}])
    check("an entry that matches nothing is reported stale", "baseline-stale" in _codes(stale, "WARN"))

    d = _copy_live()
    try:
        def goals_over_shots(snap):
            I = {c: i for i, c in enumerate(snap["cols"])}
            r = next(r for r in snap["rows"] if r[I["Sh"]] > 5 and "GK" not in r[I["Pos"]])
            r[I["Gls"]] = r[I["Sh"]] + 1
        _edit_players(d, goals_over_shots)
        rep = vs.validate(d, None, baseline)
        check("goals > shots is refused", "R2-goals>shots" in _codes(rep))
    finally:
        shutil.rmtree(d, ignore_errors=True)

    d = _copy_live()
    try:
        def drop_half_a_league(snap):
            I = {c: i for i, c in enumerate(snap["cols"])}
            seen = [0]
            def keep(r):
                if r[I["League"]] != "Serie A":
                    return True
                seen[0] += 1
                return seen[0] % 2 == 0
            snap["rows"] = [r for r in snap["rows"] if keep(r)]
        _edit_players(d, drop_half_a_league)
        rep = vs.validate(d, LIVE, baseline)
        check("a half-fetched league is refused against the live snapshot",
              "P1-league-dropped" in _codes(rep), ", ".join(sorted(_codes(rep))))
    finally:
        shutil.rmtree(d, ignore_errors=True)

    # publish must leave the live files byte-for-byte alone when the candidate fails
    before = _hash_dir(LIVE)
    real_export = publish_snapshot.export_snapshot.export

    def bad_export(out_dir, **kw):
        res = real_export(out_dir=out_dir)
        _edit_players(out_dir, goals_over_shots)
        return res

    publish_snapshot.export_snapshot.export = bad_export
    try:
        code = publish_snapshot.publish(dry_run=False)
    finally:
        publish_snapshot.export_snapshot.export = real_export
    check("publish refuses a failing candidate", code == 1)
    check("and the live snapshot is byte-identical afterwards", _hash_dir(LIVE) == before)

    out.append("PASS" if ok else "FAIL")
    return out


def main() -> int:
    import contextlib
    import io
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):  # publish() prints its own report
        lines = run()
    print("Snapshot gate controls")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_snapshot_gate():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
