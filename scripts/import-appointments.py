"""Import the edited Word concordance (its named bookmarks and paragraph styles).

Run with Python 3.9+ and the path to 萧梁十八班官职任官史料汇编.docx.
The Word document, including corrections made after extraction, is authoritative.
"""
import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "appointments"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def text(element):
    return "".join(run.text or "" for run in element.iter(W + "t"))


def parse_docx(path):
    with ZipFile(path) as archive:
        body = ElementTree.fromstring(archive.read("word/document.xml")).find(W + "body")
    sections = {}
    people = {}
    rosters = {}
    section = None
    part = person = None
    record = None
    for item in body:
        if item.tag == W + "tbl":
            table = [[text(cell) for cell in row.findall(W + "tc")] for row in item.findall(W + "tr")]
            if table[0][0] == "所见政权":
                roster = {}
                for period, line in table[1:]:
                    period = period.split("（")[0]
                    names = line.split("。")[0]
                    if period == "晋、宋":
                        for regime, name in re.findall(r"([晋宋])([^，。、]+)", names):
                            roster[name] = regime
                    else:
                        roster.update(dict.fromkeys(names.split("、"), period))
                rosters[section] = roster
            continue
        if item.tag != W + "p":
            continue
        style_tag = item.find(f"{W}pPr/{W}pStyle")
        style = style_tag.get(W + "val") if style_tag is not None else ""
        bookmark = item.find(W + "bookmarkStart")
        anchor = bookmark.get(W + "name") if bookmark is not None else ""
        value = text(item)
        if style == "Heading1":
            section = None
        if re.fullmatch(r"(?:office|group)\d+", anchor):
            section = anchor
            title = value.split("　", 1)[-1]
            sections[section] = {"title": title, "related": [], "parts": []}
            people[section] = defaultdict(dict)
            part = ""
            person = None
        elif section and style == "Heading3":
            part = value
            sections[section]["parts"].append(part)
            person = None
        elif section and style == "OfficeNote" and value.startswith("分职未检得具名任官　"):
            sections[section]["parts"].extend(value.split("　", 1)[1].rstrip("。").split("、"))
        elif section and style == "Note" and value.startswith("具体职务合检"):
            sections[section]["related"] = [link.get(W + "anchor") for link in item.findall(W + "hyperlink")]
        elif style == "SourceLine":
            if not section or record is not None:
                raise ValueError(f"Source outside its section or missing paired career line: {value}")
            runs = [text(run).strip() for run in item.findall(W + "r")]
            if len(runs) == 4:
                person = runs.pop(0)
            if not person or len(runs) != 3:
                raise ValueError(f"Unidentified subject: {value}")
            label, cite, quote = runs
            status, date = label.removeprefix("〔").removesuffix("〕").split(" · ", 1)
            if not re.fullmatch(r"[梁陈]\d+·\d+", cite) or not (quote.startswith("“") and quote.endswith("”")):
                raise ValueError(f"Unrecognised citation: {value}")
            record = {"kind": status, "time": date, "cite": cite, "quote": quote[1:-1]}
            people[section][part].setdefault(person, []).append(record)
        elif style == "CareerLine":
            if record is None:
                raise ValueError(f"Career line without source: {value}")
            career, *notes = value.split("　｜　")
            if career != "前后任官未详":
                match = re.fullmatch(r"前见 (.*?)　　后见 (.+)", career)
                if not match:
                    raise ValueError(f"Unrecognised career line: {value}")
                for key, office in zip(("before", "after"), match.groups()):
                    if office != "未详":
                        record[key] = office
            if notes:
                record["notes"] = notes
            record = None
    if record is not None:
        raise ValueError("Final record lacks a career line")
    return sections, people, rosters


# Spellings of individual offices and contextual abbreviations in this concordance.
# Never distribute one member's evidence to every office in its rank row.
ALIASES = {
    "尚书右仆射":"右仆射", "仆射（省称）":"仆射", "太府卿":"太府", "宗正卿":"宗正",
    "领军将军":"领军", "护军将军":"护军", "中领军":"中领", "大匠卿":"大匠",
    "左光禄大夫":"左光禄", "右光禄大夫":"右光禄", "司农卿":"司农 大司农",
    "少府卿":"少府", "廷尉卿":"廷尉", "太仆卿":"太仆", "太子家令":"家令",
    "太子率更令":"率更令 太子率更", "太子左卫率":"太子左率 左卫率 左率", "太子右卫率":"太子右率 右卫率 右率",
    "骁骑将军（左右未分）":"骁骑将军 骁骑", "游击将军（左右未分）":"游击将军 游击",
    "步兵校尉":"步骑校尉 步骑", "太子步兵校尉":"太子步骑校尉 太子步兵", "旅贲中郎将":"太子旅贲中郎将",
    "太子冗从仆射":"冗从仆射", "太子詹事丞":"詹事丞", "太子庶子":"庶子",
    "《易》博士":"周易博士", "《礼》博士":"礼记博士", "《诗》博士":"诗经博士",
    "《尚书》博士":"尚书博士", "《春秋》博士":"春秋博士", "五经博士":"《五经》博士",
    "尚书郎（曹名未详）":"尚书郎", "庙令":"高庙令", "太市令":"大市令",
    "汝阴国郎中令":"汝阴王郎中令", "巴陵国郎中令":"巴陵王郎中令",
    "王国郎中令":"郎中令", "王国大农":"国大农 王大农", "王国常侍":"国常侍 王常侍",
    "王国中尉":"国中尉 王中尉", "王国侍郎":"国侍郎 王侍郎", "州西曹祭酒等":"西曹从事 祭酒从事 议曹从事 部传从事",
    "州主簿":"州主簿", "谘议参军":"谘议 咨议参军", "治中从事":"治中 治中从事史 中从事",
    "记室参军":"记室 记事参军", "中记室参军":"中记室 中记事参军", "中录事参军":"中录事",
    "录事参军":"录事", "功曹（省称）":"功曹", "参军（曹名未详）":"参军 参军事",
    "通事舍人（省署未明）":"通事舍人", "东宫仆射（原文省称）":"东宫仆射",
    "诸曹正参军":"正参军", "二卫司马":"左卫司马 右卫司马 左卫将军司马 右卫将军司马",
    "王国文学":"王文学", "别驾":"别驾从事 别驾从事史", "太子洗马":"洗马",
}


def unit_aliases(title):
    names = set(ALIASES.get(title, "").split())
    if title.startswith("《") and title.endswith("》博士"):
        names.add(title.replace("《", "").replace("》", ""))
    if title.endswith(("校尉", "将军")):
        names.update([title.removesuffix("校尉").removesuffix("将军")])
    if title in ("前军将军", "后军将军", "左军将军", "右军将军"):
        names.add(title.replace("军将军", "将军"))
    if title in ("领军长史", "护军长史", "领军司马", "护军司马"):
        names.add(title.replace("军", "军将军", 1))
    if title.endswith("郎中") and len(title) == 4:
        names.update([title[:-1], "尚书" + title, "尚书" + title[:-1]])
    if title.endswith("侍郎") and len(title) == 4 and title[:2] not in ("尚书", "中书", "散骑"):
        names.add("尚书" + title)
    return sorted(name for name in names if len(name) >= 2 and name != title)


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def export(path):
    sections, people, rosters = parse_docx(path)
    positions = json.loads((ROOT / "data/officials-data.js").read_text().split(" = ", 1)[1].strip().removesuffix(";"))
    rows = positions["tables"]["liangOfficials"]["rows"]
    units = {}
    row_index = {}
    payload = {}
    for section, meta in sections.items():
        is_row = section.startswith("office")
        if is_row:
            row = rows[int(section.removeprefix("office")) - 1]
            if meta["title"] != row["name"]:
                raise ValueError(f"Row title mismatch: {section} {meta['title']}")
        ids = []
        parts = list(dict.fromkeys(meta["parts"])) or [""]
        for number, part in enumerate(parts, 1):
            key = section if part == "" else f"{section}-{number}"
            ids.append(key)
            title = part or meta["title"]
            members = people[section][part]
            roster = rosters.get(section, {})
            if roster and set(roster) != set(members):
                raise ValueError(f"Roster does not match the names in {section}: {set(roster) ^ set(members)}")
            ordered_names = list(roster) if roster else members
            entries = []
            for name in ordered_names:
                entry = {"name": name, "records": members[name]}
                if name in roster:
                    entry["regime"] = roster[name]
                entries.append(entry)
            aliases = set(unit_aliases(title))
            if is_row and parts == [""]:
                aliases.update(row["searchTerms"])
            units[key] = {"title": title, "count": sum(len(p["records"]) for p in entries)}
            aliases.discard(title)
            if aliases:
                units[key]["aliases"] = sorted(aliases)
            if entries:
                payload[key] = entries
        if is_row:
            row_index[row["id"]] = {"units": ids, "related": meta["related"]}

    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Keep offices intact. The browser loads only the bundles used by the selected office.
    bundles = []
    batch = {}
    size = 0
    for key, members in payload.items():
        length = len(compact(members).encode("utf-8"))
        if batch and size + length > 240_000:
            bundles.append(batch)
            batch = {}
            size = 0
        batch[key] = members
        size += length
    if batch:
        bundles.append(batch)
    for number, data in enumerate(bundles, 1):
        filename = f"records-{number:02d}.js"
        for key in data:
            units[key]["file"] = filename
        code = "Object.assign(window.APPOINTMENT_RECORDS, {\n" + ",\n".join(
            f'  {compact(key)}:{compact(entries)}' for key, entries in data.items()
        ) + "\n});\n"
        (OUTPUT / filename).write_text(code, encoding="utf-8")
    book_counts = Counter(rec["cite"][0] for entries in payload.values() for p in entries for rec in p["records"])
    manifest = {"bookCounts": dict(book_counts), "rows": row_index, "units": units}
    (OUTPUT / "index.js").write_text("window.APPOINTMENT_INDEX = " + compact(manifest)
                                     + ";\nwindow.APPOINTMENT_RECORDS = Object.create(null);\n", encoding="utf-8")
    print(f"{len(row_index)} positions, {sum(book_counts.values())} source records, {len(bundles)} bundles")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("document", type=Path)
    export(parser.parse_args().document)
