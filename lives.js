// A person may have several accounts of the same appointment. The order, groups
// and citations below belong to the Word concordance, not to the office index.
function createLifeBrowser(normalize) {
  'use strict';
  const index = window.LIFE_INDEX || {};
  const variants = window.HOUSEHOLD_INDEX?.searchVariants || {};
  const key = text => normalize(text).replace(/./gu, c => variants[c] || c);
  const byName = new Map();
  const aliases = {
    '韦叡':'韦睿', '陈茜':'陈蒨', '竺留陀':'竺留〔末字待校〕',
    '昙（姓氏原文省略）':'昙（姓未载）', '臧\ue402夌':'臧棱', '虞\ue4be爵':'虞〔日旁爵，名待校〕'
  };
  const suggestions = [];
  const names = Object.keys(index);
  function register(term, name) {
    if (!term) return;
    const k = key(term);
    if (!byName.has(k)) byName.set(k, new Set());
    byName.get(k).add(name);
  }
  for (const name of names) {
    const alias = index[name][2];
    register(name,name);
    register(alias,name);
    if (name.startsWith('王琳（') || name.startsWith('王冲（')) register(name.slice(0,2),name);
    suggestions.push({term:name, canonicalName:alias || '人物任官履歷'});
    if (alias) suggestions.push({term:alias, canonicalName:name});
  }
  for (const [alias, name] of Object.entries(aliases)) register(alias,name);
  // Separate headings for the very same passage in Chen 30, paragraph 17.
  for (const n of ['顾〔烜〕（底本缺字）','顾野王之父（底本名字缺字）']) register('顾烜',n);

  function find(query) {
    return [...(byName.get(key(query)) || [])];
  }
  const files = new Map();
  async function load(name) {
    const part = index[name][0];
    if (!files.has(part)) {
      const request = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = 'data/lives/records-' + part + '.js';
        script.onload = () => { script.remove(); resolve(); };
        script.onerror = () => { script.remove(); reject(new Error(script.src)); };
        document.head.append(script);
      }).catch(e => { files.delete(part); throw e; });
      files.set(part,request);
    }
    await files.get(part);
    const groups = window.LIFE_RECORDS[name];
    if (!groups) { files.delete(part); throw new Error(name); }
    return groups;
  }
  function el(tag, text = '', cls = '') {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.textContent = text;
    return node;
  }
  function button(text, action) {
    const b = el('button',text,'quiet-button');
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function uri(name) {
    const url = new URL(location.href);
    url.searchParams.delete('row');
    url.searchParams.set('q',name);
    url.hash = 'resultSection';
    return url.href;
  }
  function label(name) {
    return [name,index[name][2]].filter(Boolean).join(' · ');
  }
  function field(text, input) {
    const wrapper = el('label','','career-field');
    wrapper.append(el('span',text),input);
    return wrapper;
  }
  function display(text) {
    return text.replace(/\ue407亘/g,'〔烜〕').replace(/\ue402夌/g,'〔棱〕')
      .replace(/\ue4be爵/g,'〔日旁爵〕').replace(/\ue40e/g,'〔陀〕')
      .replace(/[\ue000-\uf8ff]/g,'〔缺字〕');
  }
  function line([date,title,kind,ref,quote,note]) {
    const row = el('details','','life-row');
    const summary = el('summary');
    const badge = el('span',display(kind),'badge');
    if (/赠|未|辞|不就|拒|待考|拟授|旁证/.test(kind)) badge.classList.add('career-qualified');
    const [,book,volume,para] = ref.match(/^([梁陈])(\d+)·(\d+)$/) || ref.match(/^《([梁陈])书》卷(\d+)$/);
    const work = book === '梁' ? '梁書' : '陳書';
    const cite = el('a','《'+work+'》卷'+volume+(para?' · 底本第'+para+'段':'')+' ↗','career-cite');
    cite.href = 'https://zh.wikisource.org/wiki/'+work+'/卷'+(book === '梁' ? volume.padStart(2,'0') : volume);
    cite.target = '_blank';
    cite.rel = 'noopener noreferrer';
    cite.title = '另閱維基文庫同卷，段次依彙編電子底本';
    summary.append(el('span',date,'life-date'),el('strong',display(title)),badge,el('span',ref,'life-ref'));
    row.append(summary,el('blockquote',display(quote)),cite);
    if (note) row.append(el('p',display(note),'career-note'));
    return row;
  }
  function timeline(body, groups) {
    const filters = el('div','','career-filters');
    const input = el('input');
    input.type = 'search';
    input.placeholder = '如 侍中、尚書令';
    const book = el('select');
    book.append(new Option('兩書',''),new Option('梁書','梁'),new Option('陳書','陈'));
    const section = el('select');
    section.append(new Option('全部分組',''));
    for (const [title] of groups) section.append(new Option(title,title));
    const output = el('div','','life-list');
    const count = el('span','','career-count');
    const toggle = button('展開全部原文',() => {
      const open = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed',String(open));
      toggle.textContent = open ? '收起全部原文' : '展開全部原文';
      for (const item of output.querySelectorAll('details')) item.open = open;
    });
    filters.append(field('在履歷中查官銜',input),field('出處',book));
    if (groups.length > 1) filters.append(field('分組',section));
    filters.append(toggle,count);
    const hint = el('p','點選每條可閱原文與考語。紀傳重見各存其文，條數不等於任次。','career-note');
    body.replaceChildren(filters,hint,output);
    function update() {
      const term = key(input.value);
      let n = 0;
      output.replaceChildren();
      for (const [title,records] of groups) {
        if (section.value && title !== section.value) continue;
        const filtered = records.filter(([,office,,ref]) =>
          (!book.value || ref.includes(book.value)) && (!term || key(office).includes(term)));
        if (!filtered.length) continue;
        n += filtered.length;
        const group = el('section');
        group.append(el('h4',title+' · '+filtered.length+' 條'));
        for (const record of filtered) {
          const item = line(record);
          item.open = toggle.getAttribute('aria-pressed') === 'true';
          group.append(item);
        }
        output.append(group);
      }
      if (!n) output.append(el('p','本次篩選未見相符記載。','career-empty'));
      toggle.disabled = !n;
      count.textContent = '顯示 '+n+' 條';
      output.scrollTop = 0;
    }
    input.oninput = book.onchange = section.onchange = update;
    update();
  }
  function render(matches, onSelect) {
    const panel = el('article','','detail-card career-card life-card');
    const header = el('header');
    const title = el('h3');
    const count = el('span','','career-count');
    header.append(title,count);
    const body = el('div');
    panel.append(header);
    if (matches.length > 1) {
      const select = el('select');
      for (const name of matches) select.append(new Option(label(name)+'（'+index[name][1]+' 條）',name));
      select.onchange = () => {
        onSelect?.(select.value);
        show(select.value);
      };
      panel.append(field('分目查閱 · '+matches.length+' 個條目',select));
    }
    panel.append(body);
    let current;
    async function show(name) {
      current = name;
      title.textContent = label(name)+' · 任官履歷';
      count.textContent = '《梁書》《陳書》 · '+index[name][1]+' 條記載';
      body.replaceChildren(el('p','正在載入履歷…','career-note'));
      try {
        const groups = await load(name);
        if (current === name) timeline(body,groups);
      } catch {
        if (current === name) body.replaceChildren('此份履歷未能載入。',button('重新載入',() => show(name)));
      }
    }
    show(matches[0]);
    return panel;
  }

  // Preserve the office, its filters and scroll position while reading a life.
  function link(person, source = '') {
    const found = find(person);
    if (!found.length) return null;
    let name = found.includes(person) ? person : found.length === 1 ? found[0] : '';
    if (person === '王琳') {
      if (['L-A058','L-A143'].includes(source)) name = '王琳（字孝璋）';
      if (['梁6·3','梁6·10','陈34·54'].includes(source)) name = '王琳（梁末将领）';
    }
    const a = el('a','任官履歷','life-link');
    a.href = uri(name || person);
    a.setAttribute('aria-label','查看'+(name || person)+'的任官履歷');
    a.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !window.HTMLDialogElement) return;
      event.preventDefault();
      const dialog = el('dialog','','life-dialog');
      dialog.setAttribute('aria-label',person+'的任官履歷');
      const bar = el('div','','life-bar');
      const full = el('a','另頁開啟 ↗');
      full.href = a.href;
      full.target = '_blank';
      full.rel = 'noopener noreferrer';
      bar.append(full,button('關閉',() => dialog.close()));
      dialog.append(bar,render(name ? [name] : found, selected => { full.href = uri(selected); }));
      document.body.append(dialog);
      dialog.onclose = () => dialog.remove();
      dialog.showModal();
    };
    return a;
  }
  function directory(root, search) {
    if (!names.length) { root.hidden = true; return; }
    const ordered = names.slice().sort((a,b)=>a.localeCompare(b,'zh-Hans'));
    const summary = root.querySelector('summary');
    summary.textContent = '人物任官履歷 · 人名索引（'+names.length.toLocaleString('en-US')+' 目）';
    const body = el('div');
    const input = el('input');
    input.type = 'search';
    input.placeholder = '如 江總、梁元帝';
    const grid = el('div','','life-names');
    body.append(field('按姓名或帝號篩選',input),grid);
    root.append(body);
    function update() {
      const term = key(input.value);
      const hits = new Set(find(input.value));
      const fragment = document.createDocumentFragment();
      for (const name of ordered) {
        if (term && !key(name).includes(term) && !key(index[name][2]).includes(term) && !hits.has(name)) continue;
        const a = el('a',label(name));
        a.href = uri(name);
        a.onclick = event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          root.open = false;
          search(name);
        };
        fragment.append(a);
      }
      if (!fragment.childElementCount) fragment.append('未找到相符人名。');
      grid.replaceChildren(fragment);
      grid.scrollTop = 0;
    }
    input.oninput = update;
    root.ontoggle = () => { if (root.open && !grid.childNodes.length) update(); };
    if (location.hash === '#people') root.open = true;
  }
  return {suggestions, find, render, link, directory, key};
}
