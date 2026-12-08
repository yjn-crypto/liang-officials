"""Build the static household search index and its evidence files from edited records."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DETAIL_FIELDS = {"quote", "source", "note", "before", "after", "timeBasis", "identityBasis", "link", "links", "sourceUrl", "url", "originalId", "contextSources", "parallel", "stageTime", "stage", "hostIdentity", "hostHeading", "rankBasis", "basis", "origin", "period", "time", "timeBasis", "recordId"}
CHUNK_BYTES = 210_000

def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

def character_variants(records, dictionary):
    if dictionary is None:
        return {}
    fields = ("person", "host", "hostAliases", "office", "duty", "duties", "category", "agency", "rankCategories")
    chars = {c for row in records for field in fields for c in compact(row.get(field, ""))}
    pairs = {}
    for line in dictionary.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        old, targets = line.split("\t", 1)
        new = targets.split()[0]
        if len(old) == len(new) == 1 and old != new and (old in chars or new in chars):
            pairs[old] = new
    return pairs


def build(records, destination, dictionary):
    destination.mkdir(parents=True, exist_ok=True)
    chunks, summaries, seen = [{}], [], set()
    size = 0
    for record in records:
        key = record["key"]
        if key in seen:
            raise ValueError("Repeated evidence identifier " + key)
        seen.add(key)
        if not record.get("source") or not record.get("quote"):
            raise ValueError("Missing source passage for " + key)
        detail = {k: v for k, v in record.items() if k in DETAIL_FIELDS and v}
        cost = len(compact(detail).encode("utf-8"))
        if chunks[-1] and size + cost > CHUNK_BYTES:
            chunks.append({})
            size = 0
        size += cost
        chunks[-1][key] = detail
        summary = {k: v for k, v in record.items() if k not in DETAIL_FIELDS and (v or k == "rankRowIds")}
        summary["file"] = f"evidence-{len(chunks):02}.js"
        summaries.append(summary)
    for i, chunk in enumerate(chunks, 1):
        script = "window.HOUSEHOLD_EVIDENCE = window.HOUSEHOLD_EVIDENCE || {};\n"
        script += "Object.assign(window.HOUSEHOLD_EVIDENCE," + compact(chunk) + ");\n"
        (destination / f"evidence-{i:02}.js").write_text(script, encoding="utf-8")
    index = {"records": summaries, "searchVariants": character_variants(records, dictionary)}
    (destination / "index.js").write_text("window.HOUSEHOLD_INDEX = " + compact(index) + ";\n", encoding="utf-8")
    for file in destination.glob("evidence-*.js"):
        if file.name not in {r["file"] for r in summaries}:
            file.unlink()
    print(f"{len(summaries)} records in {len(chunks)} evidence files")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records", type=Path)
    parser.add_argument("--output", default=ROOT / "data" / "households", type=Path)
    parser.add_argument("--character-dictionary", type=Path, help="OpenCC TSCharacters.txt for additional search variants")
    args = parser.parse_args()
    build(json.loads(args.records.read_text(encoding="utf-8")), args.output, args.character_dictionary)
