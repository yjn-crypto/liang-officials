function createMilitaryBrowser(normalize, lifeLink) {
  const index = window.MILITARY_INDEX;
  const titles = Object.keys(index);
  const byName = new Map(titles.map(title => [normalize(title), title]));
  const loads = new Map();

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function load(part) {
    if (!loads.has(part)) {
      const request = new Promise((resolve, reject) => {
        const script = el('script');
        script.src = 'data/military/records-' + part + '.js';
        script.onload = () => { script.remove(); resolve(); };
        script.onerror = () => { script.remove(); reject(new Error(script.src)); };
        document.head.append(script);
      }).catch(error => { loads.delete(part); throw error; });
      loads.set(part, request);
    }
    return loads.get(part);
  }

  function evidence(row) {
    const item = el('li', '', 'career-evidence');
    const meta = el('div', '', 'career-evidence-meta');
    meta.append(el('strong', row.name), el('span', row.date), el('span', row.action, 'badge'));
    item.append(meta);
    const link = lifeLink?.(row.name, row.ref);
    if (link) meta.append(link);
    const seq = el('dl', '', 'career-sequence');
    for (const [label, value] of [['前見軍號', row.before], ['後見軍號', row.after]]) {
      if (value) seq.append(el('dt', label), el('dd', value));
    }
    if (seq.children.length) item.append(seq);
    const [, book, vol, para] = row.ref.match(/^([梁陈])(\d+)·(\d+)$/);
    const work = book === '梁' ? '梁書' : '陳書';
    const cite = el('a', '《' + work + '》卷' + vol + ' · 底本第' + para + '段 ↗', 'career-cite');
    cite.href = 'https://zh.wikisource.org/wiki/' + work + '/卷' + (book === '梁' ? vol.padStart(2, '0') : vol);
    cite.target = '_blank';
    cite.rel = 'noopener noreferrer';
    item.append(el('blockquote', row.quote), cite);
    if (row.note) item.append(el('p', row.note, 'career-note'));
    return item;
  }

  function render(title, search) {
    const panel = el('article', '', 'detail-card career-card military-card');
    const header = el('header');
    header.append(el('h3', title + ' · 歷任人物與軍號遷轉'));
    panel.append(header);
    const stem = title.replace(/大?将军$|将$/, '');
    const related = titles.filter(name => name !== title && stem.length >= 2 && name.replace(/大?将军$|将$/, '') === stem);
    if (related.length) {
      const nav = el('p', '相關稱謂　', 'career-note');
      for (const name of related) {
        const a = el('a', name);
        const url = new URL(location.href);
        url.searchParams.set('q', name);
        url.searchParams.delete('row');
        a.href = url.href;
        a.onclick = event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          search(name);
        };
        nav.append(a, '　');
      }
      panel.append(nav);
    }
    const body = el('div', '正在載入軍號史料…');
    panel.append(body);
    async function show() {
      try {
        await load(index[title]);
        const rows = window.MILITARY_RECORDS[title];
        const filter = el('select');
        filter.append(new Option('全部人物', ''));
        for (const name of new Set(rows.map(row => row.name))) filter.append(new Option(name, name));
        const label = el('label', '', 'career-field');
        label.append(el('span', '按人物篩選'), filter);
        const filters = el('div', '', 'career-filters');
        filters.append(label);
        const entries = el('div');
        body.replaceChildren(filters, entries);
        function update() {
          entries.replaceChildren();
          const visible = rows.filter(row => !filter.value || row.name === filter.value);
          for (const group of new Set(visible.map(row => row.group))) {
            const items = visible.filter(row => row.group === group);
            entries.append(el('h4', group + ' · ' + items.length + ' 條'));
            const list = el('ol', '', 'career-evidence-list');
            list.append(...items.map(evidence));
            entries.append(list);
          }
        }
        filter.onchange = update;
        update();
      } catch {
        const retry = el('button', '重新載入', 'quiet-button');
        retry.onclick = show;
        body.replaceChildren('軍號史料載入失敗。', retry);
      }
    }
    show();
    return panel;
  }
  function resolve(query, isGeneral) {
    const key = normalize(query);
    return byName.get(key) || (isGeneral && (byName.get(key + '将军') || byName.get(key + '将')));
  }
  const flow = createMilitaryFlow(() => Promise.all([...new Set(Object.values(index))].map(load)));
  return { flow, render, resolve, suggestions: titles.map(term => ({ term, canonicalName: term })) };
}
