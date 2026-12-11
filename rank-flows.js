// Each rank scheme provides its own positions for the same historical evidence.
function attachRankFlows(wrap, getGraph, search) {
  const table = wrap.querySelector('table');
  const liang = table.classList.contains('generals-comparison');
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
  const extra = document.createElement('tr');
  extra.className = 'rank-extra';
  const th = document.createElement('th');
  th.scope = 'row';
  th.textContent = '本表未單列';
  const td = document.createElement('td');
  td.colSpan = liang ? 3 : 1;
  extra.append(th, td);
  let edges;
  let nodes;
  let frame;
  let visible = false;
  const description = document.createElement('span');
  const readout = document.createElement('output');
  info.append(description, readout);

  function arrange() {
    if (liang) wrap.dataset.scheme = scheme.value;
    nodes = new Map();
    extra.remove();
    for (const button of table.querySelectorAll('.table-term')) {
      if (liang && !button.dataset.rowId.startsWith(scheme.value + '-')) continue;
      if (!nodes.has(button.textContent)) nodes.set(button.textContent, button);
    }
    td.replaceChildren();
    for (const option of focus.options) {
      const name = option.value;
      if (!name || nodes.has(name)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.className = 'table-term';
      button.onclick = () => search(name);
      td.append(button);
      nodes.set(name, button);
    }
    table.tBodies[0].append(extra);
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
    description.textContent = active.length + ' 組流向 · 線越粗，見載人物越多。兩書合計，班表只作定位。';
    readout.textContent = '移至軍號可突出相連曲線，點線查看人物。';
    curves.replaceChildren();
    for (const edge of active.slice().reverse()) {
      const from = points.get(edge.from);
      const to = points.get(edge.to);
      const same = Math.abs(from.top - to.top) < 14;
      const up = same ? from.x < to.x : from.top > to.top;
      const y1 = up ? from.top : from.bottom;
      const y2 = same ? (up ? to.top : to.bottom) : (up ? to.bottom : to.top);
      const bend = same ? (up ? -1 : 1) * 30 : (y2 - y1) * 0.38;
      const shift = same ? 0 : (up ? 1 : -1) * Math.min(125, 24 + Math.abs(y2-y1)/6);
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
    curves.classList.toggle('filtering', highlight);
    for (const path of curves.children) {
      path.classList.toggle('near', highlight && [path.dataset.from,path.dataset.to].includes(term.textContent));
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
      extra.remove();
      delete wrap.dataset.scheme;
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
    wrap.append(svg);
    arrange();
    resize.observe(table);
  };
}
