// Row indices increase downwards. Only historical rows are fixed anchors.
function placeRankTitles(fixed, edges) {
  const placed = new Map(fixed);
  const pending = new Set(edges.flatMap(e => [e.from,e.to]).filter(n => !fixed.has(n)));
  while (pending.size) {
    const batch = new Map();
    for (const {from,to,people} of edges) {
      const prior = placed.has(from);
      const name = prior ? to : from;
      const anchor = prior ? from : to;
      if (!pending.has(name) || !placed.has(anchor)) continue;
      const row = placed.get(anchor).row + (prior ? -1 : 1);
      if (!batch.has(name)) batch.set(name, new Map());
      const choices = batch.get(name);
      if (!choices.has(row)) choices.set(row, {row, score:0, reason:from+' → '+to});
      choices.get(row).score += people.size;
    }
    // Resolve one hop at a time, independent of the active display filters.
    if (!batch.size) throw new Error('流向未連接任何班表軍號');
    for (const [name, choices] of batch) {
      const best = [...choices.values()].sort((a,b)=>b.score-a.score)[0];
      placed.set(name,best);
      pending.delete(name);
    }
  }
  return placed;
}

// Each rank scheme provides its own positions for the same historical evidence.
function attachRankFlows(wrap, getGraph, search) {
  const source = wrap.querySelector('table');
  const table = document.createElement('table');
  table.className = 'rank-grid';
  table.setAttribute('aria-label','將軍班流向');
  const liang = source.classList.contains('generals-comparison');
  const toolbar = document.createElement('div');
  toolbar.className = 'rank-tools';
  const toggle = document.createElement('button');
  toggle.className = 'quiet-button';
  toggle.type = 'button';
  toggle.textContent = '表上顯示全部流向';
  toggle.setAttribute('aria-pressed', 'false');
  const options = document.createElement('div');
  options.hidden = true;
  const info = document.createElement('div');
  info.className = 'rank-info';
  info.hidden = true;
  toolbar.append(toggle, options);
  wrap.before(toolbar, info);

  function choice(label, items) {
    const field = document.createElement('label');
    const select = document.createElement('select');
    field.append(label + ' ', select);
    for (const [value, name] of items) select.append(new Option(name, value));
    options.append(field);
    return select;
  }
  const scheme = liang && choice('班表', [['tianjian','天監七年'], ['datong','大通三年']]);
  const minimum = choice('每線人數', [[1,'全部'],[2,'至少 2 人'],[3,'至少 3 人'],[5,'至少 5 人']]);
  const focus = choice('聚焦', [['','全部軍號']]);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('rank-lines');
  svg.setAttribute('aria-hidden', 'true');
  const arrow = wrap.id + '-arrow';
  svg.innerHTML = '<defs><marker id="'+arrow+'" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L9 4.5L0 9Z" fill="#842c23"/></marker></defs>';
  const curves = document.createElementNS(svg.namespaceURI,'g');
  svg.append(curves);
  let edges;
  let nodes;
  let frame;
  let visible = false;
  const description = document.createElement('span');
  const readout = document.createElement('output');
  info.append(description, readout);

  function arrange() {
    const offset = liang && scheme.value === 'datong' ? 4 : 0;
    const labels = new Map();
    const fixed = new Map();
    const others = new Map();
    const names = new Set(edges.flatMap(e=>[e.from,e.to]));
    for (const [row,tr] of [...source.tBodies[0].rows].entries()) {
      const heading = tr.cells[offset];
      if (heading.tagName !== 'TH') continue;
      labels.set(row,heading.firstChild.textContent);
      others.set(row,[]);
      for (const col of liang ? [1,3] : [1]) {
        for (const button of tr.cells[offset+col].querySelectorAll('.table-term')) {
          const name = button.textContent;
          const foreign = col === 3;
          if (names.has(name) && !fixed.has(name)) fixed.set(name,{row,button,foreign});
          else others.get(row).push({button,foreign});
        }
      }
    }
    const placed = placeRankTitles(fixed,edges);
    const positions = [...placed.values()].map(p=>p.row);
    nodes = new Map();
    const body = document.createElement('tbody');
    for (let row=Math.min(0,...positions);row<=Math.max(labels.size-1,...positions);row++) {
      const tr = body.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = labels.get(row) || '參照行';
      tr.append(th);
      const cell = tr.insertCell();
      const line = document.createElement('div');
      line.className = 'rank-strip';
      cell.append(line);
      for (const [name,pos] of placed) {
        if (pos.row !== row) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'table-term';
        button.dataset.title = name;
        button.textContent = names.has(name.replace(/将军$/,'')) || name.endsWith('大将军') || name.length <= 3 ? name : name.replace(/将军$/,'');
        button.title = name + (pos.reason ? ' · 本表未列，依 '+pos.reason+' 暫置' : pos.foreign ? ' · 外國戎秩' : '');
        button.setAttribute('aria-label',button.title);
        if (pos.reason) button.classList.add('rank-inferred');
        if (pos.foreign) button.classList.add('rank-foreign');
        button.onclick = () => {
          readout.textContent = button.title;
          search(name, {rowId:pos.button?.dataset.rowId, keepTable:true});
        };
        line.append(button);
        nodes.set(name,button);
      }
      if (line.childElementCount > 20) line.classList.add('dense');
      const rest = others.get(row);
      if (rest?.length) {
        const select = document.createElement('select');
        select.setAttribute('aria-label',th.textContent+'其餘軍號');
        select.append(new Option('另 '+rest.length+' 號',''));
        rest.forEach(({button,foreign},i)=>select.append(new Option(button.textContent+(foreign?'（外國戎秩）':''),i)));
        select.onchange = () => {
          const item = rest[select.value];
          select.selectedIndex = 0;
          if (item) search(item.button.textContent, {rowId:item.button.dataset.rowId, keepTable:true});
        };
        line.append(select);
      }
    }
    table.replaceChildren(body);
    curves.classList.remove('filtering');
    schedule();
  }
  function schedule() {
    cancelAnimationFrame(frame);
    if (visible && edges) frame = requestAnimationFrame(draw);
  }
  function draw() {
    if (!visible || !table.offsetWidth) return;
    const active = edges.filter(e => e.people.size >= Number(minimum.value) &&
      (!focus.value || focus.value === e.from || focus.value === e.to));
    const rect = table.getBoundingClientRect();
    svg.setAttribute('width', rect.width);
    svg.setAttribute('height', rect.height);
    const points = new Map();
    for (const [name, button] of nodes) {
      const box = button.getBoundingClientRect();
      points.set(name, {x: box.left - rect.left + box.width / 2, top: box.top - rect.top, bottom: box.bottom - rect.top});
      button.classList.toggle('rank-focus', name === focus.value);
    }
    description.textContent = active.length + ' 組流向 · 線越粗，見載人物越多。兩書合計，略去「將軍」二字。虛框為本表未列，依前號上一行或後號下一行暫置，不定班次。藍字為外國戎秩。';
    readout.textContent = '點軍號查全稱及史料，點線查看人物。';
    curves.replaceChildren();
    for (const edge of active.slice().reverse()) {
      const from = points.get(edge.from);
      const to = points.get(edge.to);
      const same = Math.abs(from.top - to.top) < 14;
      const up = same ? from.x < to.x : from.top > to.top;
      const y1 = up ? from.top : from.bottom;
      const y2 = same ? (up ? to.top : to.bottom) : (up ? to.bottom : to.top);
      const bend = same ? (up ? -1 : 1) * 13 : (y2 - y1) * 0.38;
      const shift = same ? 0 : (up ? 1 : -1) * Math.min(85, 8 + Math.abs(y2-y1)/6);
      const path = document.createElementNS(svg.namespaceURI, 'path');
      const start = from.x + (same ? 0 : up ? 7 : -7);
      const end = to.x + (same ? 0 : up ? 7 : -7);
      path.setAttribute('d', 'M'+start+' '+y1+' C'+(start+shift)+' '+(y1+bend)+' '+(end+shift)+' '+(same ? y2+bend : y2-bend)+' '+end+' '+y2);
      path.setAttribute('marker-end','url(#'+arrow+')');
      path.setAttribute('stroke-width', 1.15 + 1.65 * Math.log2(edge.people.size));
      path.dataset.from = edge.from;
      path.dataset.to = edge.to;
      const caption = edge.from+' → '+edge.to+' · '+edge.people.size+' 人 · '+[...edge.people.keys()].join('、');
      path.onpointerenter = () => { readout.textContent = caption; };
      path.onclick = () => {
        readout.textContent = caption;
        curves.querySelector('.pinned')?.classList.remove('pinned');
        path.classList.add('pinned');
        curves.append(path);
      };
      curves.append(path);
    }
  }

  function emphasize(event) {
    const term = event.target.closest('.table-term');
    if (!visible || !term) return;
    const highlight = event.type === 'pointerover' || event.type === 'focusin';
    if (highlight) readout.textContent = term.title;
    curves.classList.toggle('filtering', highlight);
    for (const path of curves.children) {
      path.classList.toggle('near', highlight && [path.dataset.from,path.dataset.to].includes(term.dataset.title));
    }
  }
  for (const type of ['pointerover','pointerout','focusin','focusout']) table.addEventListener(type, emphasize);
  const resize = new ResizeObserver(schedule);
  if (liang) scheme.onchange = arrange;
  minimum.onchange = focus.onchange = schedule;
  toggle.onclick = async () => {
    visible = !visible;
    toggle.setAttribute('aria-pressed', String(visible));
    toggle.textContent = visible ? '隱藏表上流向' : '表上顯示全部流向';
    options.hidden = info.hidden = !visible;
    wrap.classList.toggle('rank-active', visible);
    if (!visible) {
      resize.disconnect();
      svg.remove();
      table.remove();
      source.hidden = false;
      table.querySelector('.rank-focus')?.classList.remove('rank-focus');
      return;
    }
    if (!edges) {
      description.textContent = '正在載入流向…';
      toggle.disabled = true;
      try {
        edges = await getGraph();
        const names = new Set(edges.flatMap(e => [e.from, e.to]));
        for (const name of [...names].sort((a,b)=>a.localeCompare(b,'zh'))) focus.append(new Option(name,name));
      } catch {
        toggle.disabled = false;
        toggle.click();
        info.hidden = false;
        description.textContent = '載入失敗，請再點一次。';
        return;
      }
      toggle.disabled = false;
    }
    source.hidden = true;
    wrap.append(table,svg);
    arrange();
    resize.observe(table);
  };
}
