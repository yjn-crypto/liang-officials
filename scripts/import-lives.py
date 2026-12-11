"""Build person-indexed histories from 梁书陈书人物任官履历汇编.docx."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

NS = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
OUT = Path(__file__).resolve().parents[1] / 'data' / 'lives'
# Editorial readings in the earlier office concordance. Keep raw quotes intact.
LABELS = {'臧\ue402夌': '臧棱', '虞\ue4be爵': '虞〔日旁爵，名待校〕', '顾\ue407亘': '顾〔烜〕（底本缺字）'}


def extract(path):
    with ZipFile(path) as archive:
        root = ET.fromstring(archive.read('word/document.xml'))
    people = {}
    person = group = entry = None
    for p in root.find(NS+'body').findall(NS+'p'):
        elem = p.find(NS+'pPr/'+NS+'pStyle')
        style = elem.get(NS+'val') if elem is not None else ''
        text = ''.join(t.text or '' for t in p.iter(NS+'t'))
        if style == 'Heading1' and text != '人名索引':
            name, _, alias = text.partition('　')
            name = LABELS.get(name, name)
            if name in people:
                raise ValueError('重名未分目 ' + name)
            person = people[name] = dict(alias=alias, groups=[])
            group = entry = None
        elif person is not None:
            if style == 'MilitaryMeta':
                group = []
                person['groups'].append([text, group])
                entry = None
            elif style == 'MilitaryEntry':
                date, title, kind = re.fullmatch(r'(.+?)　(.+)　［(.+)］', text).groups()
                entry = [date, title, kind]
                group.append(entry)
            elif style == 'MilitaryQuote' and entry and len(entry) == 3:
                ref, quote = text.split('　', 1)
                if not re.fullmatch(r'[梁陈]\d+·\d+|《[梁陈]书》卷\d+', ref) or not quote:
                    raise ValueError(text)
                entry.extend([ref, quote])
            elif style == 'NoteLine' and entry and len(entry) == 5:
                entry.append(text)
            elif text:
                raise ValueError('无法归入人物条目 ' + text)
    for name, person in people.items():
        if not person['groups'] or any(not rows or any(len(r)<5 for r in rows)
                                       for _, rows in person['groups']):
            raise ValueError(name)
    return people


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def write(people):
    OUT.mkdir(parents=True, exist_ok=True)
    index, batch = {}, {}
    part, size = 1, 0

    def save():
        (OUT / f'records-{part}.js').write_text(
            'Object.assign(window.LIFE_RECORDS,' + dump(batch) + ');\n', encoding='utf-8')

    for name, person in people.items():
        groups = person['groups']
        length = len(dump(groups).encode())
        if batch and size + length > 94500:
            save()
            part, batch, size = part + 1, {}, 0
        index[name] = [part, sum(len(rows) for _, rows in groups), person['alias']]
        batch[name] = groups
        size += length + len(name.encode()) + 4
    save()
    (OUT / 'index.js').write_text('window.LIFE_INDEX=' + dump(index) +
                                  ';\nwindow.LIFE_RECORDS={};\n', encoding='utf-8')
    print(len(index), '人物条目', sum(item[1] for item in index.values()), '条记载', part, '组')


if __name__ == '__main__':
    write(extract(sys.argv[1]))
