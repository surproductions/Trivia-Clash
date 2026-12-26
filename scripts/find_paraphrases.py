#!/usr/bin/env python3
"""List pairs of questions that share an answer and most of their wording.

The build already refuses near-identical prompts. This looser check finds the
same fact asked in different words, for a person to judge:

    python3 scripts/find_paraphrases.py [minimum shared-word score, default 0.34]
"""
import json
import pathlib
import re
import sys
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
STOP = set("""a an the of in on at to for from by with and or is are was were be been do does did what which who
whom whose how when where why that this these those it its his her their as into name called known most one
you we people many much other than used often said said famous first""".split())


def stem(word):
    for end in ("ing", "ies", "ed", "es", "s"):
        if word.endswith(end) and len(word) > len(end) + 3:
            return word[: -len(end)]
    return word


def words(text):
    return {stem(w) for w in re.findall(r"[^\W_]+", text.lower()) if w not in STOP}


def main():
    low = float(sys.argv[1]) if len(sys.argv) > 1 else 0.34
    by_answer = defaultdict(list)
    for path in sorted((ROOT / "questions").glob("*.json")):
        for i, q in enumerate(json.loads(path.read_text()).get("questions", []), 1):
            key = re.sub(r"\(.*?\)|^(the|a|an) ", "", q[2].lower()).strip()
            by_answer[key].append((path.stem, i, q[0], q[1], words(q[1])))
    found = 0
    for answer, rows in by_answer.items():
        for a in range(len(rows)):
            for b in range(a + 1, len(rows)):
                x, y = rows[a], rows[b]
                shared = len(x[4] & y[4])
                score = shared / max(1, min(len(x[4]), len(y[4])))
                if shared >= 2 and score >= low or score >= 0.99 and shared:
                    found += 1
                    print(f"{answer} | {x[0]}#{x[1]}{x[2]} {x[3]} || {y[0]}#{y[1]}{y[2]} {y[3]}")
    # Reversed or re-answered questions: compare prompt and answer words together.
    rows = [(r[0], r[1], r[2], r[3], r[4] | words(answer)) for answer, rs in by_answer.items() for r in rs]
    index = defaultdict(list)
    for i, r in enumerate(rows):
        for w in r[4]:
            index[w].append(i)
    seen = set()
    for ids in index.values():
        if len(ids) > 60:
            continue
        for n, a in enumerate(ids):
            for b in ids[n + 1:]:
                if (a, b) in seen:
                    continue
                seen.add((a, b))
                x, y = rows[a], rows[b]
                shared = len(x[4] & y[4])
                if shared >= 3 and shared / len(x[4] | y[4]) >= low:
                    found += 1
                    print(f"~ | {x[0]}#{x[1]}{x[2]} {x[3]} || {y[0]}#{y[1]}{y[2]} {y[3]}")
    print(f"{found} pairs")


if __name__ == "__main__":
    main()
