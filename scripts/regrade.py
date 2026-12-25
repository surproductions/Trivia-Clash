#!/usr/bin/env python3
"""Changes the difficulty of existing questions, and can remove questions.

  python3 scripts/regrade.py list science            numbered list of a category
  python3 scripts/regrade.py apply science e:1,5-9 m:12 h:40 x:77 drop:80
  python3 scripts/regrade.py edit science < edits.txt

An edit line is `start of prompt|drop` or `start of prompt|field=value|...`,
where the fields are d (difficulty), p (prompt), a (answer), w1-w3, e
(explanation) and s (source).

Numbers are the ones `list` prints. Use every change for a category in one
`apply` call: dropping questions renumbers the rest.
"""
import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("m", ROOT / "scripts" / "merge_staging.py")
M = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M)


def numbers(text: str) -> list[int]:
    out = []
    for part in filter(None, text.split(",")):
        a, _, b = part.partition("-")
        out += range(int(a), int(b or a) + 1)
    return out


def main() -> int:
    cmd, cat, *changes = sys.argv[1:]
    path = ROOT / "questions" / f"{cat}.json"
    bank = json.loads(path.read_text(encoding="utf-8"))
    rows = bank["questions"]
    if cmd == "list":
        for n, r in enumerate(rows, 1):
            print(f"{n}{r[0]} {r[1]} | {r[2]}")
        return 0
    if cmd == "edit":
        fields = {"d": 0, "p": 1, "a": 2, "w1": 3, "w2": 4, "w3": 5, "e": 6, "s": 7}
        for line in filter(str.strip, sys.stdin.read().splitlines()):
            start, *parts = line.split("|")
            hits = [r for r in rows if r[1].startswith(start)]
            if len(hits) != 1:
                print(f"   ✗ {len(hits)} matches for {start!r}")
                continue
            if parts == ["drop"]:
                rows.remove(hits[0])
                continue
            for part in parts:
                k, _, v = part.partition("=")
                hits[0][fields[k]] = "wp:" + v.replace(" ", "_") if k == "s" and not v.startswith("http") else v
        M.write_bank(path, bank)
        print(cat, dict(Counter(r[0] for r in rows)), len(rows))
        return 0
    drop, seen = set(), set()
    for change in changes:
        grade, _, nums = change.partition(":")
        for n in numbers(nums):
            if n in seen:  # the last grade given wins
                print(f"  question {n} is listed twice; using {grade}")
                drop.discard(n)
            seen.add(n)
            if grade == "drop":
                drop.add(n)
            elif grade in M.Q.DIFFICULTY:
                rows[n - 1][0] = grade
            else:
                raise SystemExit(f"unknown grade {grade!r}")
    bank["questions"] = [r for n, r in enumerate(rows, 1) if n not in drop]
    M.write_bank(path, bank)
    print(cat, dict(Counter(r[0] for r in bank["questions"])), f"dropped {len(drop)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
