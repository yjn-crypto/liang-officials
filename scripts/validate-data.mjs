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

const livesDir = new URL('../data/lives/', import.meta.url);
const loadLives = file => vm.runInContext(fs.readFileSync(new URL(file, livesDir), 'utf8'), context);
loadLives('index.js');
const index = context.window.LIFE_INDEX;
const lives = new Map();
const lifeCounts = { people: Object.keys(index).length, records: 0, volumeOnly: 0 };
// Paragraph counts by volume in the two electronic editions used for the concordance.
const paragraphCounts = {
  梁: [108,70,61,19,40,22,40,36,29,57,39,40,48,47,16,27,25,36,22,31,88,64,21,18,43,42,35,40,38,31,14,26,57,38,33,28,21,50,38,45,62,17,19,28,34,26,40,84,41,84,92,23,48,125,28,126],
  陈: [53,15,27,14,48,24,30,52,45,30,28,35,28,30,11,30,29,31,41,22,54,19,21,35,16,48,44,89,32,33,39,29,67,75,37,21]
};
const lifeGroups = new Set(['本传所见官历', '任官次序', '可系年的纪传记载', '未能系于确年的记载', '未能系于确年的旁见', '追赠', '府主军号旁证']);
for (const part of new Set(Object.values(index).map(([part]) => part))) {
  assert(Number.isInteger(part) && part > 0, '履历分卷编号无效');
  context.window.LIFE_RECORDS = {};
  loadLives(`records-${part}.js`);
  for (const [name, groups] of Object.entries(context.window.LIFE_RECORDS)) {
    assert(name && index[name]?.[0] === part && !lives.has(name), `履历分卷不符：${name}`);
    const records = groups.flatMap(([group, entries]) => {
      assert(lifeGroups.has(group) && entries.length, `履历分组异常：${name} ${group}`);
      assert(entries.every(r => (r[2] === '府主旁证') === (group === '府主军号旁证') &&
        ['赠官', '追赠'].includes(r[2]) === (group === '追赠')), `旁证或追赠归组不合：${name}`);
      return entries;
    });
    assert(records.length > 0 && records.length === index[name][1], `履历条数不符：${name}`);
    for (const row of records) {
      assert([5, 6].includes(row.length) && row.every(s => typeof s === 'string' && s.trim()), `履历字段不全：${name}`);
      const ref = row[3];
      const cite = /^([梁陈])([1-9]\d*)·([1-9]\d*)$/.exec(ref);
      if (cite) assert(+cite[3] <= paragraphCounts[cite[1]][cite[2] - 1], `履历卷段越界：${name} ${ref}`);
      else {
        const vol = /^《陈书》卷([1-9]\d*)$/.exec(ref);
        assert(vol && +vol[1] <= paragraphCounts.陈.length, `履历出处异常：${name} ${ref}`);
        lifeCounts.volumeOnly++;
      }
    }
    lifeCounts.records += records.length;
    lives.set(name, records);
  }
}
assert(lives.size === lifeCounts.people && lives.size === 1413 && lifeCounts.records === 10632 && lifeCounts.volumeOnly === 34, '人物履历总数不合');
assert(lives.get('江总').some(r => r[3] === '陈27·6' && r[2] === '征授未行' && r[5]?.includes('遂不行')), '江总未行考语缺失');
assert(lives.get('沈约').some(r => r[3] === '梁2·46' && r[2] === '尚书令（除授）、太子少傅（兼领）'), '沈约连衔性质不合');
assert(index['陈顼'][2] === '陈宣帝' && lives.get('陈顼').some(r => r[3] === '陈18·22' && r[2] === '府主旁证'), '陈宣帝府主旁证缺失');
assert(lives.get('王琳（字孝璋）')?.some(r => r[3] === '梁21·42') && lives.get('王琳（梁末将领）')?.some(r => r[3] === '梁6·3'), '王琳同名异人未分目');

vm.runInContext(fs.readFileSync(new URL('../lives.js', import.meta.url), 'utf8'), context);
const browser = context.createLifeBrowser(text => text);
assert(browser.find('梁元帝')[0] === '萧绎' && browser.find('王琳').length === 2, '帝号或同名分目检索异常');
const officePeople = new Set(Object.values(evidence).flat().map(person => person.name));
for (const name of officePeople) assert(browser.find(name).length, '官职人物未关联履历：' + name);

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
  lives: lifeCounts,
  tianjianMainGroups,
  datongMainGroups,
  uniqueGeneralNames: { tianjian: tianjianUniqueNames, datong: datongUniqueNames }
};

console.log(JSON.stringify(summary, null, 2));
