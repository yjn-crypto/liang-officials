// The concordance distinguishes a rank row, its individual offices, and shared
// staff titles. Only evidence in the selected unit is attributed to that office.
function createAppointmentBrowser(officials, normalize, lifeLink) {
  'use strict';
  const { rows, units } = window.APPOINTMENT_INDEX;
  const rowNames = new Map();
  const byTitle = new Map();
  const unitRow = new Map();
  const loads = new Map();

  function index(map, name, id) {
    const key = normalize(name);
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(id);
  }
  for (const row of officials.tables.liangOfficials.rows) {
    const position = rows[row.id];
    if (!position) continue;
    index(rowNames, row.name, row.id);
    for (const id of position.units) unitRow.set(id, row);
  }
  for (const [id, unit] of Object.entries(units)) {
    for (const term of [unit.title, ...(unit.aliases || [])]) index(byTitle, term, id);
  }

  function fallbackRecords(query) {
    const found = byTitle.get(normalize(query)) || [];
    const owners = new Set([...found].map(id => unitRow.get(id)).filter(Boolean));
    return [...owners].map(row => ({ term: query, canonicalName: row.name, rowIds: [row.id] }));
  }

  function resolve(query, matches) {
    const direct = new Set();
    const related = new Set();
    const key = normalize(query);
    const addUnit = id => (unitRow.has(id) ? direct : related).add(id);
    function addRow(id) {
      const position = rows[id];
      if (!position) return;
      position.units.forEach(addUnit);
      position.related.forEach(addUnit);
    }
    const positions = rowNames.get(key);
    const exact = byTitle.get(key);
    if (positions) {
      positions.forEach(addRow);
    } else if (exact) {
      exact.forEach(addUnit);
      // A short form of an unsplit row can also refer to its linked staff list.
      for (const id of direct) {
        const position = rows[unitRow.get(id).id];
        if (position.units.length === 1) position.related.forEach(addUnit);
      }
    } else {
      for (const match of matches) {
        const terms = byTitle.get(normalize(match.term));
        if (terms) {
          terms.forEach(addUnit);
        }
        for (const rowId of match.rowIds) {
          const position = rows[rowId];
          if (!position) continue;
          if (position.units.length === 1) addRow(rowId);
          else if (!terms && normalize(match.term) === normalize(match.canonicalName)) addRow(rowId);
        }
        // A general title is indexed under its own full name or its exact base.
        if (match.rowIds.some(id => /^(?:tianjian-|datong-|chen-general-)/.test(id))) {
          const name = normalize(match.canonicalName);
          for (const id of byTitle.get(name) || []) addUnit(id);
        }
      }
      // A lookup such as 安成王長史 can resolve to compound 長史、司馬 rank
      // rows. Offer only the named staff duty from their shared references.
      const duty = [...related].filter(id => key.endsWith(normalize(units[id].title)));
      if (duty.length) {
        related.clear();
        duty.forEach(addUnit);
        for (const id of direct) if (!units[id].count) direct.delete(id);
      }
    }
    return { direct: [...direct], related: [...related] };
  }

  function loadBundle(file) {
    if (!loads.has(file)) {
      const request = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'data/appointments/' + file;
        script.onload = () => { script.remove(); resolve(); };
        script.onerror = () => { script.remove(); reject(new Error(file)); };
        document.head.append(script);
      }).catch(error => { loads.delete(file); throw error; });
      loads.set(file, request);
    }
    return loads.get(file);
  }

  const indirectKinds = new Set(['赠官', '未就', '拟授', '辞让待考']);
  const visibleKind = {
    '赠官': '贈官', '未就': '未就', '拟授': '擬授', '辞让待考': '辭讓待考',
    '除授': '除授', '正授': '正授', '兼领': '兼領', '仍任': '仍任', '历任': '歷任',
    '旧衔': '舊銜', '在官题衔': '在官題銜', '官至': '官至', '赠诏存旧衔': '贈詔存舊銜', '兼列': '兼列'
  };

  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function addOption(select, value, caption) {
    const option = el('option', '', caption);
    option.value = value;
    select.append(option);
  }
  function field(label, control) {
    const wrap = el('label', 'career-field');
    wrap.append(el('span', '', label), control);
    return wrap;
  }

  function evidenceLine(record, title) {
    const item = el('li', 'career-evidence');
    const meta = el('div', 'career-evidence-meta');
    const kind = el('span', 'badge', visibleKind[record.kind] || record.kind);
    if (indirectKinds.has(record.kind)) kind.classList.add('career-qualified');
    meta.append(kind, el('strong', '', record.time));
    if (title) meta.append(el('span', 'career-office-name', title));
    const [book, volume, para] = record.cite.match(/^([梁陈])(\d+)·(\d+)$/).slice(1);
    const work = book === '梁' ? '梁書' : '陳書';
    const cite = el('a', 'career-cite', '《' + work + '》卷' + volume + ' · 底本第' + para + '段 ↗');
    cite.href = 'https://zh.wikisource.org/wiki/' + work + '/卷' + (book === '梁' ? volume.padStart(2, '0') : volume);
    cite.target = '_blank';
    cite.rel = 'noopener noreferrer';
    cite.title = '另開維基文庫同卷，段次依匯編所用電子本';
    const career = el('dl', 'career-sequence');
    for (const [label, value] of [['前見任官', record.before], ['後見任官', record.after]]) {
      career.append(el('dt', '', label), el('dd', '', value || '未詳'));
    }
    item.append(meta, career, el('blockquote', '', record.quote), cite);
    for (const note of record.notes || []) item.append(el('p', 'career-note', note));
    return item;
  }

  function render(selection) {
    const panel = el('article', 'detail-card career-card');
    const header = el('header');
    const total = el('span', 'career-count');
    header.append(el('h3', '', '《梁書》《陳書》任官史料'), total);
    panel.append(header);
    const { direct, related } = selection;
    if (!direct.length && !related.length) {
      panel.append(el('p', 'career-note', '本次匯編按蕭梁十八班整理，此職未單列。'));
      return panel;
    }

    const views = [];
    if (direct.length > 1) views.push({ label: '本班位各職合覽', ids: direct });
    for (const id of direct) views.push({ label: units[id].title, ids: [id] });
    for (const id of related) views.push({ label: '職名合檢 · ' + units[id].title, ids: [id], shared: true });
    const viewSelect = el('select');
    views.forEach((v, i) => addOption(viewSelect, String(i), v.label));
    const defaultView = views.findIndex(v => v.ids.some(id => units[id].count));
    viewSelect.value = String(Math.max(0, defaultView));
    if (views.length > 1) panel.append(field('查看職名', viewSelect));

    const context = el('p', 'career-context');
    const body = el('div', 'career-body');
    panel.append(context, body);
    let revision = 0;
    async function showView() {
      const current = ++revision;
      const view = views[Number(viewSelect.value)];
      const ids = view.ids.filter(id => units[id].count > 0);
      const scope = view.ids.length === 1 ? units[view.ids[0]].title : '';
      context.textContent = view.shared
        ? '按「' + scope + '」合檢。府主、州郡及所屬官署依各條原文辨認。'
        : '';
      context.hidden = !context.textContent;
      total.textContent = '';
      if (!ids.length) {
        body.replaceChildren(el('p', 'career-empty', '本次兩書匯編未檢得「' + (scope || view.label) + '」的具名任官記載。'));
        return;
      }
      body.replaceChildren(el('p', 'career-note', '正在載入任官史料…'));
      try {
        const missing = ids.filter(id => !window.APPOINTMENT_RECORDS[id]);
        await Promise.all([...new Set(missing.map(id => units[id].file))].map(loadBundle));
        if (current !== revision) return;
        const people = new Map();
        for (const id of ids) {
          const entries = window.APPOINTMENT_RECORDS[id];
          if (!entries) throw new Error(units[id].file);
          for (const entry of entries) {
            if (!people.has(entry.name)) people.set(entry.name, { name: entry.name, regime: entry.regime, evidence: [] });
            const person = people.get(entry.name);
            for (const record of entry.records) person.evidence.push({ record, office: units[id].title });
          }
        }
        showPeople(body, total, [...people.values()], view.ids.length > 1);
      } catch (error) {
        if (current !== revision) return;
        const retry = el('button', 'quiet-button', '重新載入');
        retry.type = 'button';
        retry.addEventListener('click', showView);
        body.replaceChildren(el('p', 'career-note', '這一組史料載入失敗。'), retry);
      }
    }
    viewSelect.addEventListener('change', showView);
    showView();
    return panel;
  }

  function showPeople(body, total, people, multipleOffices) {
    const nameInput = el('input');
    nameInput.type = 'search';
    nameInput.placeholder = '輸入姓名';
    const bookSelect = el('select');
    for (const [key, caption] of [['', '兩書'], ['梁', '梁書'], ['陈', '陳書']]) addOption(bookSelect, key, caption);
    const kindSelect = el('select');
    for (const [key, caption] of [['', '全部記載'], ['attested', '除授、兼領及題銜等'], ['other', '贈官、未就、擬授及辭讓']]) addOption(kindSelect, key, caption);
    const filters = el('div', 'career-filters');
    if (people.length > 1) filters.append(field('查找人物', nameInput));
    const allEvidence = people.flatMap(person => person.evidence);
    if (new Set(allEvidence.map(e => e.record.cite[0])).size > 1) filters.append(field('出處', bookSelect));
    if (allEvidence.some(e => indirectKinds.has(e.record.kind))) filters.append(field('記載性質', kindSelect));
    const layout = el('div', 'career-layout');
    const list = el('select', 'career-names');
    const names = field('具名人物', list);
    const detail = el('div', 'career-person');
    layout.append(names, detail);
    const legend = el('p', 'career-note career-legend', '時間依本條所記。前見、後見為同人前後可考的官職；紀傳重見各留出處。');
    body.replaceChildren(filters, layout, legend);
    let filtered = [];
    let selected = '';
    function showPerson() {
      const person = filtered[list.selectedIndex];
      detail.replaceChildren();
      if (!person) {
        detail.append(el('p', 'career-empty', '目前條件下沒有相符的人物記載。'));
        return;
      }
      selected = person.name;
      const heading = el('h4', '', person.name);
      if (person.regime) heading.append(el('small', '', '匯編分朝 · ' + person.regime));
      const link = lifeLink?.(person.name);
      if (link) heading.append(link);
      const evidence = el('ol', 'career-evidence-list');
      for (const line of person.evidence) evidence.append(evidenceLine(line.record, multipleOffices ? line.office : ''));
      detail.append(heading, evidence);
    }
    function filter() {
      const term = normalize(nameInput.value);
      filtered = [];
      let count = 0;
      for (const person of people) {
        if (term && !normalize(person.name).includes(term)) continue;
        const evidence = person.evidence.filter(({ record }) => {
          if (bookSelect.value && record.cite[0] !== bookSelect.value) return false;
          if (!kindSelect.value) return true;
          return (kindSelect.value === 'other') === indirectKinds.has(record.kind);
        });
        if (evidence.length) {
          filtered.push({ ...person, evidence });
          count += evidence.length;
        }
      }
      total.textContent = filtered.length + ' 人 · ' + count + ' 條記載';
      list.replaceChildren();
      for (const person of filtered) addOption(list, person.name, person.name + (person.regime ? ' · ' + person.regime : '') + '（' + person.evidence.length + '）');
      const index = filtered.findIndex(person => person.name === selected);
      list.selectedIndex = filtered.length ? Math.max(index, 0) : -1;
      list.size = Math.min(10, Math.max(2, filtered.length));
      names.hidden = filtered.length < 2;
      layout.classList.toggle('career-single', filtered.length < 2);
      showPerson();
    }
    nameInput.addEventListener('input', filter);
    bookSelect.addEventListener('change', filter);
    kindSelect.addEventListener('change', filter);
    list.addEventListener('change', showPerson);
    filter();
  }

  const suggestions = [...new Set(Object.values(units).map(unit => unit.title))]
    .map(term => ({ term, canonicalName: term }));
  return { resolve, render, fallbackRecords, suggestions };
}
