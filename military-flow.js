// A link must be stated in the concordance and resolve to that person's own record.
function militaryTransitions(records) {
  const witnesses = new Map();
  const edges = new Map();
  const key = (...values) => JSON.stringify(values);
  const definite = title => !['将军', '将军（号未具）'].includes(title);
  for (const [title, rows] of Object.entries(records)) {
    if (!definite(title)) continue;
    for (const row of rows) {
      if (row.group !== '本人任授及见衔' || row.action === '相关军职') continue;
      const id = key(row.name, title, row.ref);
      if (!witnesses.has(id)) witnesses.set(id, []);
      witnesses.get(id).push(row);
    }
  }
  for (const [title, rows] of Object.entries(records)) {
    if (!definite(title)) continue;
    for (const row of rows) {
      if (row.group !== '本人任授及见衔') continue;
      for (const field of ['before', 'after']) {
        for (const match of (row[field] || '').matchAll(/([^、〔〕]+)〔([梁陈]\d+·\d+)〕/gu)) {
          const [, other, ref] = match;
          if (other === title) continue;
          const cited = witnesses.get(key(row.name, other, ref));
          if (!cited) continue;
          const prior = field === 'before';
          const from = prior ? other : title;
          const to = prior ? title : other;
          const id = key(from, to);
          if (!edges.has(id)) edges.set(id, {from, to, people: new Map()});
          const people = edges.get(id).people;
          if (!people.has(row.name)) people.set(row.name, [new Set(), new Set()]);
          const ends = people.get(row.name);
          ends[prior ? 1 : 0].add(row);
          for (const evidence of cited) ends[prior ? 0 : 1].add(evidence);
        }
      }
    }
  }
  return [...edges.values()].sort((a, b) => b.people.size - a.people.size || a.from.localeCompare(b.from, 'zh') || a.to.localeCompare(b.to, 'zh'));
}

function createMilitaryFlow(loadAll) {
  const ns = 'http://www.w3.org/2000/svg';
  let graph;
  let serial = 0;
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function svg(tag, attrs, text) {
    const node = document.createElementNS(ns, tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  }
  function draw(body, all, initial) {
    const id = 'mil-arrow-' + (++serial);
    const picker = el('select');
    picker.append(new Option('全部軍號', ''));
    const names = new Set(all.flatMap(edge => [edge.from, edge.to]));
    if (initial) names.add(initial);
    for (const name of [...names].sort((a,b) => a.localeCompare(b,'zh'))) picker.append(new Option(name, name));
    picker.value = initial;
    const label = el('label', '查看軍號　');
    label.append(picker);
    const content = el('div');
    body.replaceChildren(label, content);
    function display() {
      const title = picker.value;
      const edges = all.filter(e => !title || e.from === title || e.to === title);
      content.replaceChildren();
      if (!edges.length) {
        content.append(el('p','本編尚無可連接此前後軍號的具名記載。'));
        return;
      }
      content.append(el('p', edges.length + ' 組流向。箭頭由前見指向後見，線寬按有據人物數計。兼領及加號依原文；相鄰記載之間可能有缺載。','career-note'));
      const select = el('select');
      select.append(new Option('選擇流向查閱史料', ''));
      edges.forEach((e,i) => select.append(new Option(e.from + ' → ' + e.to + '（' + e.people.size + '人）', i)));
      const edgeLabel = el('label','查閱連線　');
      edgeLabel.append(select);
      const evidence = el('div', '', 'flow-evidence');
      const scroller = el('div','','flow-scroll');
      content.append(edgeLabel, evidence, scroller);
      const left = [...new Set(edges.filter(e => !title || e.to === title).map(e => e.from))];
      const right = [...new Set(edges.filter(e => !title || e.from === title).map(e => e.to))];
      if (!title) {left.sort((a,b)=>a.localeCompare(b,'zh'));right.sort((a,b)=>a.localeCompare(b,'zh'));}
      const height = 54 + 31 * Math.max(left.length, right.length, 2);
      const chart = svg('svg',{viewBox:'0 0 820 '+height, 'aria-label':title ? title+'的前後軍號' : '全部軍號流向', role:'img'});
      scroller.append(chart);
      const defs = svg('defs',{});
      const marker = svg('marker',{id,markerWidth:7,markerHeight:7,refX:6,refY:3.5,orient:'auto',markerUnits:'userSpaceOnUse'});
      marker.append(svg('path',{d:'M0 0 L7 3.5 L0 7 Z',fill:'currentColor'})); defs.append(marker);chart.append(defs);
      function labelAt(x,y,caption,anchor) {
        chart.append(svg('text',{x,y,'text-anchor':anchor,'dominant-baseline':'middle'},caption));
      }
      labelAt(150,18,'前見軍號','end');labelAt(670,18,'後見軍號','start');
      const y = i => 52+31*i;
      const middle = Math.min((height+25)/2, 180);
      left.forEach((n,i)=>labelAt(150,y(i),n,'end'));right.forEach((n,i)=>labelAt(670,y(i),n,'start'));
      if(title) labelAt(410,middle,title,'middle');
      const paths = [];
      function inspect(i) {
        select.value = i < 0 ? '' : String(i);
        paths.forEach((path,j)=>path.classList.toggle('selected',j===i));
        evidence.replaceChildren();
        if(i<0)return;
        const e=edges[i];
        evidence.append(el('h4',e.from+' → '+e.to+'　'+e.people.size+'人'));
        for (const [name,ends] of e.people) {
          const details=el('details');
          details.open=e.people.size===1;
          details.append(el('summary',name));
          ends.forEach((rows,j)=>{
            details.append(el('strong',j ? e.to : e.from));
            for(const row of rows) {
              const line=el('p',row.date+'　'+row.action+'　'+row.ref);
              line.append(el('blockquote',row.quote));
              details.append(line);
            }
          });
          evidence.append(details);
        }
      }
      select.onchange=()=>inspect(select.value === '' ? -1 : Number(select.value));
      edges.forEach((e,i)=>{
        const a=title && e.from===title ? [489,middle] : [159,y(left.indexOf(e.from))];
        const b=title && e.to===title ? [331,middle] : [661,y(right.indexOf(e.to))];
        const mid=(a[0]+b[0])/2;
        const d='M'+a.join(' ')+' C'+mid+' '+a[1]+' '+mid+' '+b[1]+' '+b.join(' ');
        const line=svg('path',{d,fill:'none','stroke-width':1.5+Math.log2(e.people.size),'marker-end':'url(#'+id+')',class:'flow-line'});
        const hit=svg('path',{d,fill:'none',stroke:'transparent','stroke-width':10,class:'flow-hit'});
        hit.append(svg('title',{},e.from+' → '+e.to+' · '+e.people.size+'人'));
        hit.onpointerenter=()=>line.classList.add('hovered');
        hit.onpointerleave=()=>line.classList.remove('hovered');
        hit.onclick=()=>inspect(i);
        chart.append(line,hit); paths.push(line);
      });
    }
    picker.onchange=display; display();
  }
  function getGraph() {
    if (!graph) {
      graph = loadAll().then(() => militaryTransitions(window.MILITARY_RECORDS)).catch(error => {
        graph = null;
        throw error;
      });
    }
    return graph;
  }
  function render(title='') {
    const panel=el('article','','detail-card career-card flow-panel');
    panel.append(el('h3',title ? title+' · 軍號流向' : '全部將軍號流向'));
    const body=el('div','正在載入軍號流向…');panel.append(body);
    async function show(){
      try {
        draw(body,await getGraph(),title);
      } catch {
        const retry=el('button','重新載入');retry.onclick=show;
        body.replaceChildren('軍號流向載入失敗。',retry);
      }
    }
    show();return panel;
  }
  return {render, getGraph};
}
