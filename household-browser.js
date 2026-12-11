// Look up attested staff assignments by patron, post and institutional setting.
function createHouseholdBrowser(data, normalize, offices, lifeLink) {
  const records = data?.records || [];
  const evidenceFiles = new Map();
  const variants = data?.searchVariants || {};
  const compact = value => normalize(value).replace(/./gu, c => variants[c] || c).replace(/諮|咨/g, '谘').replace(/記/g, '记').replace(/録/g, '录').replace(/參/g, '参');
  const values = value => Array.isArray(value) ? value : value ? [value] : [];
  const officeKeys = new Map();
  const hostKeys = new Map();
  const dutyKeys = new Set();
  const labels = new Map();
  const tableRoles = new Map();
  for (const name of ['liangOfficials','chenOfficials']) {
    for (const row of offices.tables[name].rows) register(tableRoles, compact(row.name), row.id);
  }
  const linkedRows = new Map();

  function register(map, key, index) {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(index);
  }
  const items = records.map((record, index) => {
    const duties = [...new Set([record.duty, ...values(record.duties)].filter(Boolean).map(compact))];
    const office = compact(record.office);
    for (const name of [record.host, ...values(record.hostAliases)]) {
      const key = compact(name);
      if (!key || /待考|不明|未详|未定|未詳/.test(key)) continue;
      register(hostKeys, key, index);
      labels.set(key, name);
    }
    values(record.rankRowIds).forEach(id => register(linkedRows, id, index));
    register(officeKeys, office, index);
    duties.forEach(duty => dutyKeys.add(duty));
    return { record, duties, office, categories: values(record.rankCategories).map(compact) };
  });
  // An unrepresented but known princely title still gets a scoped empty result.
  for (const name of Object.keys(offices?.aliases?.components || {})) {
    if (/[王侯]$/.test(name) && !hostKeys.has(compact(name))) hostKeys.set(compact(name), new Set());
  }
  const hosts = [...hostKeys.keys()].sort((a, b) => b.length - a.length);
  const institutions = ['王府', '侯府', '将军府', '公府', '王国', '侯国', '州府'];
  const categoryKey = v => compact(v).replace(/(?:府|国)$/,'');
  const recognizedDuties = new Set([...dutyKeys, ...'长史 司马 从事中郎 主簿 参军 谘议参军 录事参军 中兵参军 记室参军 记事参军 中录事参军 中记室参军 中记事参军 中直兵参军 正参军 行参军 长兼参军 参军督护 侍郎 常侍 郎中令 文学 功曹史'.split(' ')]);

  function dutiesIn(value) {
    // Reconstruct shared endings in table entries such as 錄事記室中兵參軍.
    const key = compact(value).replace(/[、及等]/g,'');
    if (recognizedDuties.has(key)) return new Set([key]);
    let remaining = key;
    const result = new Set();
    const terms = [...recognizedDuties].sort((a, b) => b.length - a.length);
    for (const duty of terms) {
      if (remaining.includes(duty)) {
        result.add(duty);
        remaining = remaining.split(duty).join(' ');
      }
    }
    if (key.endsWith('参军')) {
      for (const duty of terms.filter(x => x.endsWith('参军') && x.length > 2)) {
        const stem = duty.slice(0, -2);
        if (remaining.includes(stem)) {
          result.add(duty);
          remaining = remaining.split(stem).join(' ');
        }
      }
    }
    // A partly recognized qualifier could be an entirely different post.
    return remaining.trim() ? new Set() : result;
  }
  function setting(key) {
    if (/^州|州佐|州属/.test(key)) return '州';
    if (/^(?:王|侯)?国/.test(key) || key.endsWith('国')) return '国';
    if (/府/.test(key)) return '府';
    return '';
  }
  function sameSetting(record, requested) {
    if (!requested) return true;
    const type = compact(record.agencyType);
    if (type === requested) return true;
    return !/待考|未明|不明|或|[、/]/.test(type) && setting(type) === requested;
  }
  const generals = new Set();
  for (const table of ['tianjianGenerals', 'datongGenerals', 'chenGenerals']) {
    for (const row of offices.tables[table].rows) {
      const name = compact(row.name).replace(/(?:大)?将军$/, '');
      if (/^[\p{Script=Han}]{2,6}$/u.test(name) && !/^四|等$/.test(name)) generals.add(name);
    }
  }
  const militaryTerms = [...generals].sort((a,b)=>b.length-a.length);
  const allMilitary = militaryTerms.join('|');
  const patronSuffix = /^(?:[\p{Script=Han}]{1,6}[王侯公])?府?(?:左|右)?(?:长史|司马|从事中郎|主簿|谘议|记室|记事|录事|中兵|仓曹|法曹|参军|行参军|功曹|掾|属|典签)/u;

  function armyOffice(record, general = '') {
    if (!sameSetting(record, '府')) return false;
    if (!general && compact(record.agencyKind) === '将军府') return true;
    const names = general || allMilitary;
    const identified = new RegExp('(?:' + names + ')(?:大?将军)?府');
    const prefix = new RegExp('^(?:板|兼|除|为)?(?:' + names + ')');
    if (identified.test(compact(record.agency))) return true;
    // Only inspect a staff title in its own clause. An officer's separate
    // military rank never identifies the patron's headquarters.
    return String(record.office || '').split(/[，,、；;。／]/).some(clause => {
      const title = compact(clause);
      if (identified.test(title)) return true;
      const matched = title.match(prefix);
      return matched && patronSuffix.test(title.slice(matched[0].length));
    });
  }
  function titledOffice(item, rank) {
    const r = item.record;
    const aliases = [r.host, ...values(r.hostAliases)].map(compact).filter(t => t.endsWith(rank));
    const description = compact(r.agency) + ' ' + compact(r.office);
    return aliases.some(title => description.includes(title)) ||
      description.includes(rank+'府') || description.includes(rank+'国') ||
      (rank === '王' && aliases.length && item.categories.some(c => /皇弟皇子府|嗣王府|蕃王府/.test(c)));
  }
  function selected(rows, label, scoped = true) { return { rows, label, scoped }; }
  function sameDuty(item, term) { return item.duties.includes(term) || item.office === term; }
  function byPatron(key, patron) {
    const members = [...hostKeys.get(patron)].map(i => items[i]);
    const suffix = key.slice(patron.length);
    if (!suffix) return {...selected(members, labels.get(patron) || patron), patron, duty:''};
    const explicit = suffix.match(/^(将军府|王府|侯府|王国|侯国|州府|府|国|州)/);
    const duty = explicit ? suffix.slice(explicit[0].length) : suffix;
    let agency = explicit ? setting(explicit[0]) : '';
    if (!agency && /^(?:(?:左|右)?长史|司马|从事中郎|.*参军|府主簿)$/.test(duty)) agency = '府';
    const rows = members.filter(item => sameSetting(item.record, agency) &&
      (!duty || sameDuty(item, duty) || item.office === key));
    return {...selected(rows, (labels.get(patron) || patron) + suffix), patron, duty};
  }
  function rankParts(key) {
    // The whole role clause must parse. Separate membership classes before
    // trying 皇弟皇子 so a son's 庶子 can never match his father's category.
    const match = key.match(/^((?:(?:皇弟皇子之庶子|皇弟皇子|嗣王|蕃王|庶姓持节|庶姓公|庶姓非公不持节)(?:公府|府|国)?[、及]*)+)(.*)$/);
    if (!match) return null;
    const classes = match[1].match(/皇弟皇子之庶子|皇弟皇子|嗣王|蕃王|庶姓持节|庶姓公|庶姓非公不持节/g);
    const duty = match[2];
    const agency = setting(match[1]) || (/^(?:国|州)/.test(duty) ? setting(duty) : '');
    return {classes, agency, duties: dutiesIn(duty), duty};
  }
  function resolve(query, rowId) {
    if (!data) return null;
    const key = compact(query);
    if (!key) return null;
    const tableDynasty = /^liang-official-/.test(rowId || '') ? '梁' : /^chen-official-/.test(rowId || '') ? '陈' : '';
    function eligible(item) { return !tableDynasty || compact(item.record.dynasty) === tableDynasty; }
    const positionIds = rowId ? [rowId] : [...(tableRoles.get(key) || [])];
    const indices = new Set(positionIds.flatMap(id => [...(linkedRows.get(id) || [])]));
    const rank = rankParts(key);
    if (rank) {
      const matches = items.filter((item, index) => {
        if (!eligible(item)) return false;
        if (positionIds.length && Array.isArray(item.record.rankRowIds)) return indices.has(index);
        if ((!rank.agency && rank.duty) || !sameSetting(item.record, rank.agency)) return false;
        return (!rank.duty || item.duties.some(d => rank.duties.has(d))) && item.categories.some(c => rank.classes.includes(categoryKey(c)));
      });
      return selected(matches, query);
    }
    if (indices.size && !dutyKeys.has(key)) return selected([...indices].map(index => items[index]), query);
    const common = institutions.find(word => key.startsWith(word));
    if (common) {
      const suffix = key.slice(common.length);
      return selected(items.filter(item => {
        if (!eligible(item) || !sameSetting(item.record, setting(common))) return false;
        if (common === '王府' || common === '侯府' || common === '王国' || common === '侯国' || common === '公府') {
          const rank = common[0];
          if (!titledOffice(item, rank)) return false;
        }
        if (common === '将军府' && !armyOffice(item.record)) return false;
        return !suffix || sameDuty(item, suffix);
      }), query);
    }
    const army = militaryTerms.find(name => key.startsWith(name + '府') || key.startsWith(name + '将军府') || key.startsWith(name + '大将军府'));
    if (army) {
      const suffix = key.slice(key.indexOf('府') + 1);
      return selected(items.filter(item => eligible(item) && armyOffice(item.record,army) && (!suffix || sameDuty(item,suffix))), query);
    }
    const host = hosts.find(name => key.startsWith(name));
    if (host) return byPatron(key, host);
    if (/^[梁陈]/.test(key)) {
      const patron = hosts.find(name => key.slice(1).startsWith(name));
      if (patron) {
        const match = byPatron(key.slice(1), patron);
        match.rows = match.rows.filter(item => compact(item.record.dynasty) === key[0]);
        return match;
      }
    }
    const exactOffices = officeKeys.get(key);
    if (dutyKeys.has(key) || exactOffices) {
      return selected(items.filter((item, i) => eligible(item) && (item.duties.includes(key) || exactOffices?.has(i))), query, false);
    }
    return null;
  }

  function el(tag, cls, value) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function load(record) {
    if (!record.file || window.HOUSEHOLD_EVIDENCE?.[record.key]) return Promise.resolve();
    if (!evidenceFiles.has(record.file)) {
      const request = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'data/households/' + record.file;
        script.onload = () => { script.remove(); resolve(); };
        script.onerror = () => { script.remove(); reject(new Error(record.file)); };
        document.head.append(script);
      }).catch(error => { evidenceFiles.delete(record.file); throw error; });
      evidenceFiles.set(record.file, request);
    }
    return evidenceFiles.get(record.file);
  }
  function evidence(record) {
    const line = el('details','household-record');
    const title = el('summary');
    title.append(el('strong','',record.person || '佚名'), el('span','',record.office || record.duty));
    line.append(title);
    const body = el('div', 'household-evidence');
    line.append(body);
    let loading = false;
    async function present() {
      if (!line.open || body.dataset.ready || loading) return;
      loading = true;
      body.textContent = '正在載入原文…';
      try {
        await load(record);
        if (record.file && !window.HOUSEHOLD_EVIDENCE?.[record.key]) throw new Error(record.file);
        const r = {...record, ...window.HOUSEHOLD_EVIDENCE?.[record.key]};
        const meta = el('dl','career-sequence');
        for (const [label,value] of [['府主',r.host],['稱號與身分',r.category || r.hostIdentity || '未詳'],['所屬',r.agency],['時期',r.period],['任職時間',r.time || '未詳'],['繫年依據',r.timeBasis || r.basis],['身分依據',r.identityBasis || r.rankBasis],['任官性質',r.status],['前見任官',r.before || '未詳'],['後見任官',r.after || '未詳']]) {
          if (value) meta.append(el('dt','',label),el('dd','',value));
        }
        body.replaceChildren(meta);
        const link = lifeLink?.(r.person, r.key);
        if (link) body.prepend(link);
        if (r.quote) body.append(el('blockquote','',r.quote));
        const citation = el('p','household-source',[r.source,r.originalId || r.recordId].filter(Boolean).join(' · '));
        const urls = [...new Set([...values(r.url), ...values(r.sourceUrl), ...values(r.link), ...values(r.links)].filter(u => typeof u === 'string' && /^https?:\/\//i.test(u)))];
        urls.forEach((url, index) => {
          const a = el('a','', urls.length > 1 ? ' 線上原文 ' + (index + 1) + ' ↗' : ' 線上原文 ↗');
          a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; citation.append(a);
        });
        body.append(citation);
        for (const [label, material] of [['同職異見',r.parallel],['前後任官及繫年旁證',r.contextSources]]) {
          if (!Array.isArray(material) || !material.length) continue;
          const group = el('details','household-witnesses');
          group.append(el('summary','',label + '（' + material.length + '）'));
          for (const witness of material) {
            if (witness.quote) group.append(el('blockquote','',witness.quote));
            group.append(el('p','household-source',[witness.role,witness.source].filter(Boolean).join(' · ')));
          }
          body.append(group);
        }
        if (r.note) body.append(el('p','career-note',r.note));
        body.dataset.ready = 'true';
      } catch {
        const retry = el('button','quiet-button','重新載入');
        retry.type = 'button';
        retry.addEventListener('click',present);
        body.replaceChildren(el('p','career-note','這一條的證文未能載入。'),retry);
      } finally { loading = false; }
    }
    line.addEventListener('toggle',present);
    return line;
  }
  function render(match) {
    const panel = el('article','detail-card household-card');
    const header = el('header'), count = el('span','household-count');
    header.append(el('h3','','分府屬官史料'),count); panel.append(header);
    if (!match.rows.length) {
      panel.append(el('p','career-empty','現有分府彙編未見可繫於「' + match.label + '」的條目。'));
      return panel;
    }
    const filters = el('div','career-filters');
    const controls = [];
    const records = match.rows.map(i=>i.record);
    for (const [label,key] of [['朝代','dynasty'],['府主','host'],['所屬','agencyType'],['身分','category'],['職名','duty'],['記載性質','status']]) {
      const fieldValues = r => key === 'duty' ? [...new Set([r.duty, ...values(r.duties)].filter(Boolean))] : [r[key] || '未詳'];
      const vals = [...new Set(records.flatMap(fieldValues))];
      if (vals.length < 2) continue;
      const select = el('select'), wrap = el('label','career-field');
      select.append(new Option('全部',''));
      for (const val of vals) select.append(new Option(val,val));
      wrap.append(el('span','',label),select); filters.append(wrap);
      controls.push({fieldValues,select}); select.addEventListener('change',refresh);
    }
    const search = el('input'); search.type='search'; search.placeholder='輸入姓名';
    if (new Set(records.map(r=>r.person)).size > 1) {
      const label=el('label','career-field');label.append(el('span','','查找屬官'),search);filters.append(label);
      search.addEventListener('input',refresh);
    }
    const list = el('div','household-list'), more=el('button','quiet-button','顯示更多');
    more.type='button';
    panel.append(filters,list,more);
    let filtered=[], loaded=0;
    function next() {
      for (const r of filtered.slice(loaded,loaded+15)) {
        const line=evidence(r);
        const meta=el('small','household-line-meta',[r.dynasty,r.host,r.agency || r.agencyType,r.status].filter(Boolean).join(' · '));
        line.firstChild.append(meta);
        list.append(line);
        if (!loaded) line.open = true;
        loaded++;
      }
      more.hidden = loaded >= filtered.length;
    }
    function refresh() {
      const name=compact(search.value);
      filtered=records.filter(r=>compact(r.person).includes(name) && controls.every(({fieldValues,select})=>!select.value || fieldValues(r).includes(select.value)));
      count.textContent=filtered.length+' 條記載';
      list.replaceChildren(); loaded=0;
      if (!filtered.length) list.append(el('p','career-empty','目前條件下未見條目。'));
      next();
    }
    more.addEventListener('click',next);refresh();return panel;
  }
  const suggestions = [...labels.values()].map(term=>({term}));
  return {resolve,render,suggestions};
}
