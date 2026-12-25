#!/usr/bin/env python3
"""Merges staged question batches into the bank.

  python3 scripts/merge_staging.py questions/_staging/science-1.txt [...]

A staging file is named <category>-<anything>.txt and has one question per line:

  difficulty|prompt|correct|wrong1|wrong2|wrong3|explanation|source

The source is a bare English Wikipedia title (spaces allowed) or an https URL.
Rows that are malformed, or duplicate or nearly duplicate the bank or an earlier
line, are listed and never merged. Accepted rows are appended to
questions/<category>.json and the staging file is deleted.

Accepted rows that deserve a second look are printed too: the same answer and
overlapping wording as an existing question, an answer that appears in its own
prompt, or a correct option much longer than the wrong ones.
"""
import importlib.util
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("q", ROOT / "scripts" / "questions.py")
Q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(Q)


# Question words that say nothing about the subject.
FILLER = set("how many country city term word name used does come make mean many first also only one two three".split())


def write_bank(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as fh:
        fh.write('{\n  "category": "%s",\n  "format": "%s",\n  "questions": [\n' % (data["category"], data["format"]))
        fh.write(",\n".join("    " + json.dumps(q, ensure_ascii=False) for q in data["questions"]))
        fh.write("\n  ]\n}\n")


def parse(line: str) -> list[str]:
    row = [x.strip() for x in line.split("|")]
    if len(row) == 8 and not row[7].startswith(("wp:", "https://")):
        row[7] = "wp:" + row[7].replace(" ", "_")
    return row


def main() -> int:
    questions, errors = Q.load()
    errors += Q.check(questions)
    if errors:
        print("The bank itself has problems; fix them first:", *errors[:10], sep="\n  ")
        return 1
    ids = {q["id"] for q in questions}
    by_answer = defaultdict(list)
    for q in questions:
        by_answer[Q.norm(q["correct"])].append(q)

    for staged in map(Path, sys.argv[1:]):
        cat = staged.stem.split("-")[0]
        path = ROOT / "questions" / f"{cat}.json"
        bank = json.loads(path.read_text(encoding="utf-8"))
        accepted, rejected, look = 0, [], []
        for line in staged.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            row = parse(line)
            q, errs = Q.check_row(cat, f"{cat}.json#{len(bank['questions']) + 1}", row)
            if len(row) > 1 and re.search(r"\.\.\. (Which|Who|What|In which|Where|How)\b", row[1]):
                errs.append("prompt has a false start")
            if q and not errs:
                if q["id"] in ids:
                    errs.append("duplicate prompt")
                same = by_answer[Q.norm(q["correct"])]
                mine = Q.tokens(q["prompt"]) - FILLER
                for other in same:
                    theirs = Q.tokens(other["prompt"]) - FILLER
                    shared = mine & theirs
                    if mine and theirs and len(shared) / len(mine | theirs) >= Q.NEAR_DUP_THRESHOLD:
                        errs.append(f"near-duplicate of {other['prompt']!r}")
                    elif len(shared) >= 2 and len(shared) / min(len(mine), len(theirs)) >= 0.4:
                        look.append((row[1], f"same answer as [{other['where']}] {other['prompt']}"))
            if errs:
                rejected.append((row[1] if len(row) > 1 else line, errs[0]))
                continue
            wrong = max(len(o) for o in row[3:6])
            if len(row[2]) > 24 and len(row[2]) > 2 * wrong:
                look.append((row[1], f"answer much longer than the others: {row[2]}"))
            ans = Q.tokens(row[2])
            if ans and ans <= Q.tokens(row[1]) and not any(Q.tokens(o) <= Q.tokens(row[1]) for o in row[3:6]):
                look.append((row[1], f"answer appears in the prompt: {row[2]}"))
            bank["questions"].append(row)
            ids.add(q["id"])
            by_answer[Q.norm(q["correct"])].append(q)
            accepted += 1
        write_bank(path, bank)
        staged.unlink()
        c = Counter(r[0] for r in bank["questions"])
        print(f"{cat}: +{accepted}, {len(rejected)} rejected → {dict(c)} total {len(bank['questions'])}")
        for prompt, why in rejected:
            print(f"   ✗ {prompt[:80]}  ({why[:140]})")
        for prompt, why in look:
            print(f"   ? {prompt[:90]}  ({why[:150]})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
