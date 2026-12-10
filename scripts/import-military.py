"""Import the title-organized Word concordance, preserving its evidence order."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
attr = '{%s}val' % ns['w']
with ZipFile(sys.argv[1]) as archive:
    doc = ET.fromstring(archive.read('word/document.xml'))
titles = {}
title = group = record = None
for p in doc.findall('.//w:body/w:p', ns):
    style = p.find('w:pPr/w:pStyle', ns)
    style = style.get(attr) if style is not None else ''
    text = ''.join(t.text or '' for t in p.findall('.//w:t', ns))
    if style == 'Heading1' and text != '军号索引':
        title = text
        titles[title] = []
        group = record = None
    elif title:
        if style == 'Heading2':
            group, record = text, None
        elif style == 'MilitaryEntry' and group:
            name, date, action, ref = re.fullmatch(r'(.+?)　(.+?)　｜　(.+?)　([梁陈]\d+·\d+)', text).groups()
            record = dict(name=name, date=date, action=action, ref=ref, group=group)
            titles[title].append(record)
        elif record is not None:
            if style == 'MilitaryMeta' and text.startswith('前见　'):
                before, after = text[3:].split('　　　 后见　')
                if before: record['before'] = before
                if after: record['after'] = after
            elif style == 'MilitaryQuote':
                record['quote'] = text
            elif style == 'NoteLine':
                record['note'] = text

out = Path(__file__).resolve().parents[1] / 'data/military'
out.mkdir(parents=True, exist_ok=True)
def dump(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))
index = {}
batch = {}
size = 0
part = 1
def save():
    (out / f'records-{part}.js').write_text('Object.assign(window.MILITARY_RECORDS,' + dump(batch) + ');\n')
for title, rows in titles.items():
    if not rows or any(not row.get('quote') for row in rows):
        raise ValueError(title)
    if size >= 350:
        save()
        part += 1
        size, batch = 0, {}
    index[title] = part
    batch[title] = rows
    size += len(rows)
save()
(out / 'index.js').write_text('window.MILITARY_INDEX=' + dump(index) + ';\nwindow.MILITARY_RECORDS={};\n')
print(len(index), sum(map(len, titles.values())))
