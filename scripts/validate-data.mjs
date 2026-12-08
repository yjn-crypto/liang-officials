import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../data/officials-data.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.createContext(context);
vm.runInContext(source, context, { filename: 'officials-data.js' });
const data = context.window.OFFICIALS_DATA;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(data && typeof data === 'object', 'OFFICIALS_DATA 未定义');
for (const id of ['liangOfficials', 'chenOfficials', 'tianjianGenerals', 'datongGenerals', 'chenGenerals']) {
  assert(Array.isArray(data.tables?.[id]?.rows), `缺少资料表 ${id}`);
  assert(data.tables[id].rows.length > 0, `${id} 没有资料行`);
  const ids = data.tables[id].rows.map((row) => row.id);
  assert(new Set(ids).size === ids.length, `${id} 存在重复 row.id`);
}

const knownRowIds = new Set(Object.values(data.tables).flatMap((table) => table.rows.map((row) => row.id)));
for (const record of [...(data.searchRecords?.officials || []), ...(data.searchRecords?.generals || [])]) {
  assert(Array.isArray(record.rowIds) && record.rowIds.length > 0, `检索记录没有 rowIds：${record.term}`);
  for (const rowId of record.rowIds) assert(knownRowIds.has(rowId), `检索记录引用不存在的行：${record.term} → ${rowId}`);
}

assert((data.searchRecords?.officials || []).length > 0, '缺少官职检索索引');
assert((data.searchRecords?.generals || []).length > 0, '缺少将军号检索索引');
assert((data.regaliaRules || []).length > 0, '缺少舆服资料');
assert((data.institutionRules || []).length > 0, '缺少其它制度资料');

const excerptSource = fs.readFileSync(new URL('../data/office-passages.js', import.meta.url), 'utf8');
vm.runInContext(excerptSource, context);
const passages = context.window.OFFICE_PASSAGES;
const paragraphs = new Map([...data.institutionRules, ...data.regaliaRules].map(rule => [rule.id, rule]));
for (const passage of passages) {
  assert(passage.text && paragraphs.get(passage.sourceId)?.text.includes(passage.text), `节引与底本不合：${passage.sourceId}`);
  assert(passage.dynastyScope && passage.subjects?.length, `节引缺朝代或官名：${passage.sourceId}`);
}
const taiZai = passages.filter(passage => passage.subjects.includes('太宰'));
assert(taiZai.some(p => p.dynastyScope === '陈' && p.text.includes('并以为赠官')), '太宰缺陈代赠官条');
assert(taiZai.some(p => p.text.includes('进贤三梁冠')), '太宰缺冠服');
assert(taiZai.every(p => !/亲王起家|中书舍人|太子太傅/.test(p.text)), '太宰混入别官制度');

const directSearchText = JSON.stringify(data.searchRecords);
for (const term of ['侍中', '征东']) {
  assert(directSearchText.includes(term), `检索索引缺少示例：${term}`);
}

const componentText = JSON.stringify(data.aliases?.components || {});
for (const term of ['安成王', '西昌侯', '长史']) {
  assert(componentText.includes(term), `组件换算缺少：${term}`);
}

assert(data.institutionRules.some((rule) => /門下省置侍中|门下省置侍中/.test(rule.text)), '侍中员额、职掌原文缺失');
assert(data.regaliaRules.some((rule) => /武冠|進賢冠|进贤冠/.test(rule.text)), '舆服规则未见冠服原文');

function rankGroupCount(tableId, scope) {
  const rows = data.tables[tableId].rows.filter((row) => scope === 'foreign' ? row.scope === scope : row.scope !== 'foreign');
  return new Set(rows.map((row) => `${row.rankLabel}|${row.scope || ''}`)).size;
}

const tianjianMainGroups = rankGroupCount('tianjianGenerals', 'main');
const datongMainGroups = rankGroupCount('datongGenerals', 'main');
assert(tianjianMainGroups >= 32, `天监七年应至少有 24+8 个班级分组，实得 ${tianjianMainGroups}`);
assert(datongMainGroups >= 34, `大通三年应至少有 28+6 个班级分组，实得 ${datongMainGroups}`);

const tianjianUniqueNames = new Set(data.tables.tianjianGenerals.rows.map((row) => row.name)).size;
const datongUniqueNames = new Set(data.tables.datongGenerals.rows.map((row) => row.name)).size;
assert(tianjianUniqueNames === 265, `天监七年唯一军号应为265，实得 ${tianjianUniqueNames}`);
assert(datongUniqueNames === 366, `大通三年唯一军号应为366，实得 ${datongUniqueNames}`);

const shiZhong = data.searchRecords.officials.find((record) => record.term === '侍中');
assert(shiZhong?.rowIds.some((id) => id.startsWith('liang-official-')), '侍中缺少梁官班行引用');
assert(shiZhong?.rowIds.some((id) => id.startsWith('chen-official-')), '侍中缺少陈官品行引用');
const zhengDong = data.searchRecords.generals.find((record) => record.term === '征东');
for (const prefix of ['tianjian-', 'datong-', 'chen-general-']) {
  assert(zhengDong?.rowIds.some((id) => id.startsWith(prefix)), `征东缺少 ${prefix} 行引用`);
}
const yaMen = data.searchRecords.generals.find((record) => record.term === '牙门');
assert(yaMen?.rowIds.some((id) => id.startsWith('chen-general-')), '牙门缺少陈九品以下行引用');
const chenYaMen = data.tables.chenGenerals.rows.find((row) => row.name === '牙门');
assert(chenYaMen?.scope === 'outside_grades' && chenYaMen.rankNumber === null, '陈牙门应标为九品以下、具体品次不明');

const appointmentsDir = new URL('../data/appointments/', import.meta.url);
const loadAppointmentsFile = file => vm.runInContext(fs.readFileSync(new URL(file, appointmentsDir), 'utf8'), context);
loadAppointmentsFile('index.js');
const appointments = context.window.APPOINTMENT_INDEX;
const files = new Set(Object.values(appointments.units).map(unit => unit.file).filter(Boolean));
for (const file of files) loadAppointmentsFile(file);
const evidence = context.window.APPOINTMENT_RECORDS;
const bookCounts = { 梁: 0, 陈: 0 };
for (const [id, unit] of Object.entries(appointments.units)) {
  const people = evidence[id] || [];
  const records = people.flatMap(person => {
    assert(person.name && person.records.length, `缺任官人名或引文：${id}`);
    return person.records;
  });
  assert(records.length === unit.count, `任官记录数不符：${id}`);
  for (const record of records) {
    assert(record.kind && record.time && record.quote && /^[梁陈]\d+·\d+$/.test(record.cite), `任官引据不全：${id}`);
    bookCounts[record.cite[0]]++;
  }
}
for (const book of Object.keys(bookCounts)) assert(bookCounts[book] === appointments.bookCounts[book], `${book}书条数不合`);
const liangPositions = data.tables.liangOfficials.rows.filter(row => /^liang-official-/.test(row.id) && Number(row.id.slice(-3)) <= 205);
for (const row of liangPositions) {
  const position = appointments.rows[row.id];
  assert(position?.units.length && [...position.units, ...position.related].every(id => appointments.units[id]), `任官职目或合检链接缺失：${row.name}`);
}
// Check the same office resolver used by the page, including attested negative results.
vm.runInContext(fs.readFileSync(new URL('../appointments.js', import.meta.url), 'utf8'), context);
const careers = context.createAppointmentBrowser(data, text => text);
const byOffice = term => careers.resolve(term, []).direct.flatMap(id => evidence[id] || []);
assert(careers.resolve('太乐令', []).direct.length === 1 && !byOffice('太乐令').length, '太乐令混入同班材料');
assert(byOffice('大市令').some(p => p.name === '章华' && p.records.some(r => r.kind === '辞让待考')), '太市令异写或辞授标记缺失');
assert(byOffice('尚书令').some(p => p.name === '江总' && p.records.some(r => r.cite === '陈6·13' && r.before && r.after)), '江总本纪任官及前后官缺失');
assert(careers.resolve('皇弟皇子府长史', []).related.some(id => appointments.units[id].title === '长史'), '长史合检缺失');

const serialized = JSON.stringify(data);
assert(!serialized.includes('####'), '资料包含损坏占位符 ####');
assert(!serialized.includes('TODO'), '资料包含未完成 TODO');

const summary = {
  schemaVersion: data.schemaVersion,
  tables: Object.fromEntries(Object.entries(data.tables).map(([id, table]) => [id, table.rows.length])),
  searchRecords: {
    officials: data.searchRecords.officials.length,
    generals: data.searchRecords.generals.length
  },
  rules: {
    regalia: data.regaliaRules.length,
    institutions: data.institutionRules.length,
    attributedExcerpts: passages.length
  },
  appointments: bookCounts,
  tianjianMainGroups,
  datongMainGroups,
  uniqueGeneralNames: { tianjian: tianjianUniqueNames, datong: datongUniqueNames }
};

console.log(JSON.stringify(summary, null, 2));
