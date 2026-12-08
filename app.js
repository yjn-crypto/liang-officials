(function () {
  'use strict';

  const DATA = window.OFFICIALS_DATA;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const state = {
    activeTable: 'liangOfficials',
    query: '',
    type: '',
    matches: [],
    highlightTerms: new Set(),
    compact: false,
    suggestionIndex: -1,
    renderedTables: new Set()
  };

  const tableLabels = {
    liangOfficials: '梁官班',
    chenOfficials: '陳官品',
    tianjianGenerals: '天監七年將軍班',
    datongGenerals: '大通三年將軍班',
    chenGenerals: '陳將軍班'
  };

  const tableContainers = {
    liangOfficials: '#table-liang-officials',
    chenOfficials: '#table-chen-officials',
    liangGenerals: '#table-liang-generals',
    chenGenerals: '#table-chen-generals'
  };

  if (!DATA || !DATA.tables) {
    document.body.classList.add('data-error');
    document.addEventListener('DOMContentLoaded', () => {
      const panel = document.createElement('p');
      panel.className = 'fatal-notice';
      panel.textContent = '資料檔未能載入，請重新整理頁面。';
      document.querySelector('main')?.prepend(panel);
    });
    return;
  }

  const configuredNormalization = DATA.aliases?.normalization || {};
  const configuredVariants = configuredNormalization.characterVariants || configuredNormalization;
  const normalMap = Object.assign({
    '臺': '台', '裏': '里', '衞': '衛', '尉遲': '尉遲', '將': '将', '軍': '军',
    '長': '长', '東': '东', '陳': '陈', '後': '后', '國': '国', '門': '门',
    '騎': '骑', '車': '车', '僕': '仆', '禮': '礼', '儀': '仪', '監': '监',
    '總': '总', '領': '领', '護': '护', '開': '开', '寧': '宁', '鎮': '镇',
    '撫': '抚', '綏': '绥', '遠': '远', '邊': '边', '驍': '骁', '衛': '卫'
  }, configuredVariants);

  function normalize(value) {
    let text = String(value || '').normalize('NFKC').trim().replace(/[\s　·・,，。；;：:（）()【】\[\]“”‘’]/g, '');
    Object.entries(normalMap).sort((a, b) => b[0].length - a[0].length).forEach(([from, to]) => {
      if (typeof to === 'string') text = text.split(from).join(to);
    });
    return text.toLowerCase();
  }

  function rowById(tableId, rowId) {
    return DATA.tables[tableId]?.rows?.find((row) => String(row.id) === String(rowId));
  }

  function tableIdFromRowId(rowId) {
    const id = String(rowId || '');
    if (id.startsWith('liang-official-')) return 'liangOfficials';
    if (id.startsWith('chen-official-')) return 'chenOfficials';
    if (id.startsWith('tianjian-')) return 'tianjianGenerals';
    if (id.startsWith('datong-')) return 'datongGenerals';
    if (id.startsWith('chen-general-')) return 'chenGenerals';
    return '';
  }

  function allRowsForRecord(record) {
    return (record.rowIds || []).map((id) => {
      const tableId = record.tableId || tableIdFromRowId(id);
      return { tableId, row: rowById(tableId, id) };
    }).filter((item) => item.tableId && item.row);
  }

  function recordTerms(record) {
    return [record.term, record.canonicalName].filter(Boolean).map(normalize);
  }

  function uniqueRecords(records) {
    const seen = new Set();
    return records.filter((record) => {
      const key = [record.tableId || '', record.canonicalName, ...(record.rowIds || [])].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function directRecords(query, type) {
    const key = normalize(query);
    return uniqueRecords((DATA.searchRecords?.[type] || []).filter((record) => recordTerms(record).includes(key)));
  }

  function aliasValues(key) {
    const direct = DATA.aliases?.direct || {};
    const entry = direct[key] ?? direct[normalize(key)];
    if (Array.isArray(entry)) return entry;
    if (entry && typeof entry === 'object') return entry.targets || entry.values || entry.canonicalNames || [];
    return entry ? [entry] : [];
  }

  function aliasRecords(query, type) {
    const candidates = new Set(aliasValues(query));
    const nQuery = normalize(query);
    Object.entries(DATA.aliases?.direct || {}).forEach(([alias, value]) => {
      if (normalize(alias) !== nQuery) return;
      const values = Array.isArray(value) ? value : (typeof value === 'object' ? value.targets || value.values || [] : [value]);
      values.filter(Boolean).forEach((item) => candidates.add(item));
    });
    return uniqueRecords(Array.from(candidates).flatMap((candidate) => directRecords(candidate, type)));
  }

  function componentMapEntries() {
    return Object.entries(DATA.aliases?.components || {}).sort((a, b) => b[0].length - a[0].length);
  }

  function tokenizeComponents(input) {
    const tokens = [];
    let rest = input;
    const entries = componentMapEntries();
    while (rest) {
      const hit = entries.find(([key]) => rest.startsWith(key));
      if (!hit) {
        tokens.push(rest);
        break;
      }
      tokens.push(hit[0]);
      rest = rest.slice(hit[0].length);
    }
    return tokens;
  }

  function componentValues(token) {
    const map = DATA.aliases?.components || {};
    const value = map[token];
    if (!value) return [token];
    if (Array.isArray(value)) return value.flatMap((item) => String(item).split('、'));
    if (typeof value === 'object') return (value.targets || value.values || [token]).flatMap((item) => String(item).split('、'));
    return String(value).split('、');
  }

  function cartesian(groups, limit = 1800) {
    let output = [''];
    for (const group of groups) {
      const next = [];
      for (const prefix of output) {
        for (const value of group) {
          next.push(prefix + value);
          if (next.length >= limit) return next;
        }
      }
      output = next;
    }
    return output;
  }

  function componentRecords(query, type) {
    const variants = new Set([query, normalize(query)]);
    const honorifics = componentMapEntries().map(([key]) => key).filter((key) => /[王侯]$/.test(key));
    for (const honorific of honorifics) {
      const index = query.indexOf(honorific);
      if (index < 0) continue;
      const suffix = query.slice(index + honorific.length);
      variants.add(honorific + suffix);
      if (suffix.length > 2) variants.add(honorific + suffix.slice(2));
      if (suffix.length > 3) variants.add(honorific + suffix.slice(3));
    }
    const candidates = [];
    for (const variant of variants) {
      const tokens = tokenizeComponents(variant);
      if (!tokens.length) continue;
      const groups = tokens.map(componentValues);
      candidates.push(...cartesian(groups));
      if (groups.length > 1) candidates.push(...cartesian([groups[1], groups[0], ...groups.slice(2)]));
    }
    return uniqueRecords(candidates.flatMap((candidate) => directRecords(candidate, type).concat(aliasRecords(candidate, type))));
  }

  function findMatches(query) {
    const cleaned = query.trim();
    const isGrandGeneral = /(?:大將軍|大将军)$/u.test(cleaned);
    const generalBase = cleaned.replace(/(?:大)?(?:將軍|将军)$/u, '');
    const stages = [directRecords, aliasRecords, componentRecords];
    for (const stage of stages) {
      const officials = stage(cleaned, 'officials');
      const generals = stage(generalBase, 'generals')
        .concat(stage(cleaned, 'generals'));
      const combined = uniqueRecords(officials.concat(generals));
      if (combined.length) {
        const hasOfficial = officials.length > 0;
        const hasGeneral = generals.length > 0;
        return {
          matches: combined,
          type: hasOfficial && hasGeneral ? 'mixed' : (hasOfficial ? 'officials' : 'generals'),
          method: isGrandGeneral ? '大將軍班次換算' : (stage === directRecords ? '精確匹配' : stage === aliasRecords ? '別名換算' : '組件換算')
        };
      }
    }
    return { matches: [], type: '', method: '' };
  }

  function fuzzyCandidates(query, limit = 8) {
    const key = normalize(query);
    if (!key) return [];
    const records = [...(DATA.searchRecords?.officials || []), ...(DATA.searchRecords?.generals || [])];
    const scored = [];
    const seen = new Set();
    for (const record of records) {
      const term = record.term || record.canonicalName;
      const normalized = normalize(term);
      if (!normalized || seen.has(normalized)) continue;
      let score = -1;
      if (normalized.startsWith(key)) score = 100 - normalized.length;
      else if (normalized.includes(key)) score = 70 - normalized.indexOf(key);
      else if (key.includes(normalized)) score = 45 + normalized.length;
      if (score >= 0) {
        scored.push({ term, canonicalName: record.canonicalName, score });
        seen.add(normalized);
      }
    }
    return scored.sort((a, b) => b.score - a.score || a.term.localeCompare(b.term, 'zh')).slice(0, limit);
  }

  function sourceText(sourceRef) {
    if (!sourceRef) return '';
    if (typeof sourceRef === 'string') return sourceRef;
    const sourceNames = {
      'source_baiguan_shang.json': '《隋書·百官上》',
      'source_liyi_liu.json': '《隋書·禮儀六》',
      'source_liang_punctuated.json': '梁官班校訂標點稿',
      'source_general_raw.json': '梁將軍班原始資料',
      'source_general_paper.json': '《試論梁大通三年將軍班的結構》',
      'legacy_rd.json': '舊站梁官班資料',
      'legacy_gd.json': '舊站梁將軍班資料',
      '1、表一、十八班官班表.xlsx': '《十八班官班表》',
      '梁官班-将军班-陈官品.xlsx': '使用者表格版式'
    };
    const base = sourceRef.label || sourceRef.title || sourceRef.location || sourceNames[sourceRef.source] || sourceRef.source || [sourceRef.work, sourceRef.chapter, sourceRef.paragraph].filter(Boolean).join('·');
    let locator = sourceRef.locator || '';
    locator = locator
      .replace(/^baiguan_shang:(\d+)$/, '第$1段')
      .replace(/^liyi_liu:(\d+)$/, '第$1段')
      .replace(/^liang_punctuated:p(\d+)$/, '第$1段')
      .replace(/^general_raw:p(\d+)$/, '第$1段');
    return [base, locator, sourceRef.note].filter(Boolean).join('·');
  }

  function visibleNotes(notes) {
    return (notes || []).filter((note) => !/^該 name 是檢索單元|^该 name 是检索单元|^text 保留 EPUB|^檢索詞不改寫原文|^检索词不改写原文/.test(note));
  }

  function badge(text, className = '') {
    const span = document.createElement('span');
    span.className = `badge ${className}`.trim();
    span.textContent = text;
    return span;
  }

  function fidelityBadge(value) {
    const labels = {
      expanded_collective: '原文合稱展開',
      expanded_collective_with_one_supplied_member: '合稱展開（含校補）',
      explicit_with_variant: '原文明載·異文',
      inferred_in_user_source: '原表推定'
    };
    return labels[value] ? badge(labels[value], 'fidelity-badge') : null;
  }

  function card(title, content, options = {}) {
    const article = document.createElement('article');
    article.className = 'detail-card';
    const header = document.createElement('header');
    const h3 = document.createElement('h3');
    h3.textContent = title;
    header.append(h3);
    if (options.scope) header.append(badge(options.scope, 'scope-badge'));
    article.append(header);
    const body = document.createElement('div');
    body.className = 'detail-body';
    if (content instanceof Node) body.append(content);
    else {
      const p = document.createElement('p');
      p.textContent = content || '無';
      if (!content) p.className = 'empty-value';
      body.append(p);
    }
    article.append(body);
    if (options.table) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'locate-button';
      button.textContent = '在原文表中定位';
      button.addEventListener('click', () => locateInTable(options.table));
      article.append(button);
    }
    return article;
  }

  function rowsContent(items) {
    if (!items.length) return null;
    const wrap = document.createElement('div');
    wrap.className = 'rank-results';
    items.forEach(({ tableId, row }) => {
      const item = document.createElement('div');
      item.className = 'rank-result';
      const rank = document.createElement('strong');
      const adjusted = adjustedRank(tableId, row);
      rank.textContent = adjusted.label;
      item.append(rank);
      const name = document.createElement('span');
      name.textContent = row.fullName || row.name;
      item.append(name);
      if (row.position) item.append(badge(`第${row.position}位`, 'position-badge'));
      if (adjusted.note) item.append(badge(adjusted.note, 'note-badge'));
      const fidelity = fidelityBadge(row.fidelity);
      if (fidelity) item.append(fidelity);
      visibleNotes(row.notes).forEach((note) => item.append(badge(note, 'note-badge')));
      const sources = (row.sourceRefs || []).map(sourceText).filter(Boolean);
      if (sources.length) {
        const cite = document.createElement('small');
        cite.textContent = sources.join('；');
        item.append(cite);
      }
      item.dataset.tableId = tableId;
      wrap.append(item);
    });
    return wrap;
  }

  function matchedRowItems(tableId) {
    const seen = new Set();
    return state.matches.flatMap(allRowsForRecord).filter((item) => {
      if (item.tableId !== tableId) return false;
      const key = `${item.tableId}|${item.row.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function chineseNumber(number) {
    const digits = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (number < 10) return digits[number];
    if (number === 10) return '十';
    if (number < 20) return `十${digits[number - 10]}`;
    const tens = Math.floor(number / 10);
    return `${digits[tens]}十${digits[number % 10]}`;
  }

  function adjustedRank(tableId, row) {
    const fallback = row.rankLabel || '原文有載';
    if (!/(?:大將軍|大将军)$/u.test(state.query) || !row.regular || !['tianjianGenerals', 'datongGenerals'].includes(tableId)) {
      return { label: fallback, note: '' };
    }
    const maximum = tableId === 'tianjianGenerals' ? 24 : 28;
    const rank = Math.min(Number(row.rankNumber) + 1, maximum);
    if (!Number.isFinite(rank)) return { label: fallback, note: '' };
    return { label: `${chineseNumber(rank)}班`, note: rank === Number(row.rankNumber) ? '已居本制最高班' : '大將軍依例上進一班' };
  }

  // Source paragraphs are preserved in DATA. Only editorially attributed excerpts
  // are indexed here. A member of a collective row cannot inherit its siblings.
  const passageIndex = new Map();
  const sourceRules = new Map([...DATA.regaliaRules, ...DATA.institutionRules].map(rule => [rule.id, rule]));
  for (const passage of window.OFFICE_PASSAGES) {
    const source = sourceRules.get(passage.sourceId);
    const entry = { ...passage, sourceRefs: source.sourceRefs };
    for (const subject of passage.subjects) {
      const key = normalize(subject);
      if (!passageIndex.has(key)) passageIndex.set(key, []);
      passageIndex.get(key).push(entry);
    }
  }

  function matchingPassages() {
    const terms = new Set([normalize(state.query)]);
    for (const record of state.matches) {
      if (normalize(record.canonicalName) !== normalize(state.query)) {
        terms.add(normalize(record.term));
      }
      if (record.rowIds.some(id => /^(tianjian-|datong-|chen-general-)/.test(id))) {
        terms.add(normalize(record.canonicalName));
      }
      // Expand a collective only when the reader has selected its entire heading.
      for (const { row } of allRowsForRecord(record)) {
        if (row.name.includes('、') && normalize(row.name) === normalize(state.query)) {
          for (const term of row.searchTerms || []) terms.add(normalize(term));
        }
      }
    }
    const entries = new Set([...terms].flatMap(term => passageIndex.get(term) || []));
    return [...entries];
  }

  function rulesContent(rules) {
    if (!rules.length) return '現有引文未見可直接繫於此職的條文。';
    const wrap = document.createElement('div');
    wrap.className = 'rule-results';
    rules.forEach((rule) => {
      const item = document.createElement('section');
      item.className = 'rule-result';
      const meta = document.createElement('div');
      meta.className = 'rule-meta';
      if (rule.dynastyScope) meta.append(badge(Array.isArray(rule.dynastyScope) ? rule.dynastyScope.join('、') : rule.dynastyScope, 'scope-badge'));
      if (rule.kind) meta.append(badge(rule.kind));
      const fidelity = fidelityBadge(rule.fidelity);
      if (fidelity) meta.append(fidelity);
      if (meta.childNodes.length) item.append(meta);
      const p = document.createElement('p');
      p.textContent = rule.text;
      item.append(p);
      const sources = (rule.sourceRefs || []).map(sourceText).filter(Boolean);
      if (sources.length) {
        const cite = document.createElement('small');
        cite.textContent = sources.join('；');
        item.append(cite);
      }
      visibleNotes(rule.notes).forEach((note) => item.append(badge(note, 'note-badge')));
      wrap.append(item);
    });
    return wrap;
  }

  function renderResult(method) {
    const section = $('#resultSection');
    section.hidden = false;
    $('#resultTitle').textContent = state.query;
    const canonical = Array.from(new Set(state.matches.map((record) => record.canonicalName).filter(Boolean)));
    $('#resultSubtitle').textContent = canonical.length ? `對應標準名：${canonical.join('、')}` : '未找到直接對應項';
    const conversion = $('#conversionNote');
    conversion.hidden = method === '精確匹配';
    conversion.textContent = method === '精確匹配' ? '' : `${method}：${state.query} → ${canonical.join('／')}`;
    const details = $('#resultDetails');
    details.replaceChildren();

    if (!state.matches.length) {
      const noResult = document.createElement('article');
      noResult.className = 'no-result';
      const h3 = document.createElement('h3');
      h3.textContent = '未找到可核對的條目';
      const p = document.createElement('p');
      p.textContent = '請嘗試完整官名、去掉“將軍”二字，或從下方原文表中點選。';
      noResult.append(h3, p);
      details.append(noResult);
      $('#relatedResults').hidden = true;
      return;
    }

    const passages = matchingPassages();
    const regalia = passages.filter(passage => passage.sourceId.startsWith('regalia-'));
    const institutions = passages.filter(passage => passage.sourceId.startsWith('institution-'));
    const isGeneral = state.type === 'generals' || (state.type === 'mixed' && state.matches.some((r) => /Generals$/.test(r.tableId)));
    if (isGeneral) {
      details.append(
        card('天監七年將軍班', rowsContent(matchedRowItems('tianjianGenerals')), { table: 'liangGenerals' }),
        card('大通三年將軍班', rowsContent(matchedRowItems('datongGenerals')), { table: 'liangGenerals' }),
        card('陳將軍班', rowsContent(matchedRowItems('chenGenerals')), { table: 'chenGenerals' }),
        card('輿服', rulesContent(regalia)),
        card('其它制度', rulesContent(institutions))
      );
    } else {
      details.append(
        card('梁官班', rowsContent(matchedRowItems('liangOfficials')), { table: 'liangOfficials' }),
        card('陳官品', rowsContent(matchedRowItems('chenOfficials')), { table: 'chenOfficials' }),
        card('輿服', rulesContent(regalia)),
        card('其它制度', rulesContent(institutions))
      );
    }

    const related = $('#relatedResults');
    if (canonical.length > 1) {
      related.hidden = false;
      related.replaceChildren();
      const label = document.createElement('strong');
      label.textContent = '本次換算包含：';
      related.append(label);
      canonical.forEach((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.addEventListener('click', () => performSearch(name));
        related.append(button);
      });
    } else {
      related.hidden = true;
      related.replaceChildren();
    }
  }

  function cellButton(row) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'table-term';
    button.textContent = row.fullName || row.name;
    button.dataset.search = row.name || row.fullName;
    button.dataset.rowId = row.id;
    button.title = [row.rawText, ...(row.notes || [])].filter(Boolean).join('；');
    button.addEventListener('click', () => performSearch(button.dataset.search));
    if (isHighlighted(row)) {
      button.classList.add('is-hit');
      button.setAttribute('aria-current', 'true');
    }
    return button;
  }

  function isHighlighted(row) {
    const terms = [row.name, row.fullName, ...(row.searchTerms || [])].filter(Boolean).map(normalize);
    return terms.some((term) => state.highlightTerms.has(term));
  }

  function contiguousGroups(rows) {
    const groups = [];
    (rows || []).forEach((row) => {
      const scope = row.scope || '';
      const key = `${row.rankLabel || ''}|${scope}`;
      const last = groups[groups.length - 1];
      if (!last || last.key !== key) groups.push({ key, rankLabel: row.rankLabel || '—', scope, rows: [row] });
      else last.rows.push(row);
    });
    return groups;
  }

  function passageWithHighlights(text, rows) {
    const fragment = document.createDocumentFragment();
    const terms = rows.filter(isHighlighted)
      .flatMap((row) => [row.fullName, row.name, ...(row.searchTerms || [])])
      .filter((term) => term && text.includes(term))
      .sort((a, b) => b.length - a.length);
    if (!terms.length) {
      fragment.append(document.createTextNode(text));
      return fragment;
    }
    const escaped = Array.from(new Set(terms)).map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const matcher = new RegExp(`(${escaped.join('|')})`, 'g');
    text.split(matcher).filter(Boolean).forEach((part) => {
      if (terms.includes(part)) {
        const mark = document.createElement('mark');
        mark.className = 'is-hit'; mark.setAttribute('aria-current', 'true'); mark.textContent = part; fragment.append(mark);
      } else fragment.append(document.createTextNode(part));
    });
    return fragment;
  }

  function createChenOfficialTable() {
    const data = DATA.tables.chenOfficials;
    const table = document.createElement('table');
    table.className = 'source-table rank-table chen-source-table';
    const caption = document.createElement('caption'); caption.textContent = data?.label || '陳官品';
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['官品', '《百官上》原文'].forEach((text) => {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = text; headRow.append(th);
    });
    thead.append(headRow);
    const tbody = document.createElement('tbody');
    contiguousGroups(data?.rows).forEach((group) => {
      const tr = document.createElement('tr');
      if (group.rows.some(isHighlighted)) tr.classList.add('has-hit');
      const th = document.createElement('th'); th.scope = 'row'; th.textContent = group.rankLabel;
      const td = document.createElement('td');
      Array.from(new Set(group.rows.map((row) => row.rawText).filter(Boolean))).forEach((rawText) => {
        const passage = document.createElement('p'); passage.className = 'raw-passage';
        passage.append(passageWithHighlights(rawText, group.rows.filter((row) => row.rawText === rawText)));
        td.append(passage);
      });
      const details = document.createElement('details'); details.className = 'term-index';
      const summary = document.createElement('summary'); summary.textContent = `本品官名索引（${group.rows.length}）`;
      const list = document.createElement('div'); list.className = 'term-list';
      const seen = new Set();
      group.rows.forEach((row) => {
        const key = normalize(row.name);
        if (seen.has(key)) return;
        seen.add(key);
        const item = document.createElement('span'); item.className = 'term-item'; item.append(cellButton(row)); list.append(item);
      });
      details.append(summary, list); td.append(details);
      tr.append(th, td); tbody.append(tr);
    });
    table.append(caption, thead, tbody);
    return table;
  }

  function createRankTable(tableId) {
    const data = DATA.tables[tableId];
    const table = document.createElement('table');
    table.className = 'source-table rank-table';
    const caption = document.createElement('caption');
    caption.textContent = data?.label || tableLabels[tableId];
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['班品', '官職'].forEach((text) => {
      const th = document.createElement('th');
      th.scope = 'col'; th.textContent = text; headRow.append(th);
    });
    thead.append(headRow);
    const tbody = document.createElement('tbody');
    contiguousGroups(data?.rows).forEach((group) => {
      const tr = document.createElement('tr');
      if (group.rows.some(isHighlighted)) tr.classList.add('has-hit');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = group.rankLabel;
      if (group.scope && group.scope !== 'main') th.append(badge(scopeLabel(group.scope), 'scope-badge'));
      const td = document.createElement('td');
      const list = document.createElement('div');
      list.className = 'term-list';
      group.rows.forEach((row) => {
        const item = document.createElement('span');
        item.className = 'term-item';
        item.append(cellButton(row));
        if (row.position) item.append(badge(`第${row.position}位`, 'position-badge'));
        const fidelity = fidelityBadge(row.fidelity);
        if (fidelity) item.append(fidelity);
        list.append(item);
      });
      td.append(list); tr.append(th, td); tbody.append(tr);
    });
    table.append(caption, thead, tbody);
    return table;
  }

  function scopeLabel(scope) {
    return ({ main: '二品以上', below_second_rank: '位不登二品', foreign: '外國戎秩', outside_grades: '品外' })[scope] || scope;
  }

  function generalGroups(tableId, scope) {
    const groups = contiguousGroups((DATA.tables[tableId]?.rows || []).filter((row) => {
      if (scope === 'foreign') return row.scope === 'foreign';
      return row.scope !== 'foreign';
    }));
    if (scope !== 'foreign') return groups;
    const byRank = new Map(groups.map((group) => [Number(group.rows[0]?.rankNumber), group]));
    const maximum = tableId === 'tianjianGenerals' ? 24 : 28;
    const completed = [];
    for (let rank = maximum; rank >= 1; rank -= 1) {
      completed.push(byRank.get(rank) || {
        key: `foreign-missing-${rank}`,
        rankLabel: `${chineseNumber(rank)}班`,
        scope: 'foreign',
        rows: [],
        missing: true
      });
    }
    return completed;
  }

  function appendGeneralPair(tr, group) {
    const rank = document.createElement(group ? 'th' : 'td');
    if (group) {
      rank.scope = 'row'; rank.textContent = group.rankLabel;
      if (group.scope && group.scope !== 'main') rank.append(badge(scopeLabel(group.scope), 'scope-badge'));
    } else rank.textContent = '無';
    const names = document.createElement('td');
    if (!group) names.className = 'empty-cell';
    else if (!group.rows.length) {
      names.className = 'empty-cell';
      names.textContent = '原文未載';
    } else {
      const list = document.createElement('div'); list.className = 'term-list';
      group.rows.forEach((row) => {
        const item = document.createElement('span'); item.className = 'term-item'; item.append(cellButton(row));
        const fidelity = fidelityBadge(row.fidelity);
        if (fidelity) item.append(fidelity);
        list.append(item);
      });
      names.append(list);
      if (group.rows.some(isHighlighted)) tr.classList.add('has-hit');
    }
    tr.append(rank, names);
  }

  function createLiangGeneralsTable() {
    const columns = [
      { table: 'tianjianGenerals', scope: 'main', title: '天監七年將軍班' },
      { table: 'tianjianGenerals', scope: 'foreign', title: '天監七年外國戎秩' },
      { table: 'datongGenerals', scope: 'main', title: '大通三年將軍班' },
      { table: 'datongGenerals', scope: 'foreign', title: '大通三年外國戎秩' }
    ].map((column) => ({ ...column, groups: generalGroups(column.table, column.scope) }));
    const maxRows = Math.max(...columns.map((column) => column.groups.length));
    const table = document.createElement('table');
    table.className = 'source-table generals-comparison';
    const caption = document.createElement('caption'); caption.textContent = '梁將軍班對讀表';
    const thead = document.createElement('thead');
    const top = document.createElement('tr');
    columns.forEach((column) => {
      const th = document.createElement('th'); th.colSpan = 2; th.scope = 'colgroup'; th.textContent = column.title; top.append(th);
    });
    const bottom = document.createElement('tr');
    columns.forEach(() => ['班數', '將軍號'].forEach((text) => {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = text; bottom.append(th);
    }));
    thead.append(top, bottom);
    const tbody = document.createElement('tbody');
    for (let index = 0; index < maxRows; index += 1) {
      const tr = document.createElement('tr');
      columns.forEach((column) => appendGeneralPair(tr, column.groups[index]));
      tbody.append(tr);
    }
    table.append(caption, thead, tbody);
    return table;
  }

  function renderTable(tableName, force = false) {
    if (!force && state.renderedTables.has(tableName)) return;
    const container = $(tableContainers[tableName]);
    if (!container) return;
    if (tableName === 'liangOfficials') container.replaceChildren(createRankTable('liangOfficials'));
    if (tableName === 'chenOfficials') container.replaceChildren(createChenOfficialTable());
    if (tableName === 'liangGenerals') container.replaceChildren(createLiangGeneralsTable());
    if (tableName === 'chenGenerals') container.replaceChildren(createRankTable('chenGenerals'));
    state.renderedTables.add(tableName);
  }

  function refreshTableHighlights() {
    if (state.renderedTables.has('chenOfficials')) renderTable('chenOfficials', true);
    const hitIds = new Set(state.matches.flatMap(allRowsForRecord).map(({ row }) => String(row.id)));
    $$('.table-term[data-row-id]').forEach((button) => {
      const hit = hitIds.has(button.dataset.rowId);
      button.classList.toggle('is-hit', hit);
      if (hit) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    $$('.source-table tbody tr').forEach((row) => row.classList.toggle('has-hit', Boolean(row.querySelector('.table-term.is-hit, mark.is-hit'))));
  }

  function updateHighlightTerms() {
    state.highlightTerms = new Set([state.query, ...state.matches.flatMap((record) => [record.term, record.canonicalName])].filter(Boolean).map(normalize));
    state.matches.forEach((record) => allRowsForRecord(record).forEach(({ row }) => {
      [row.name, row.fullName, ...(row.searchTerms || [])].filter(Boolean).map(normalize).forEach((term) => state.highlightTerms.add(term));
    }));
  }

  function switchTable(tableName, focus = false) {
    renderTable(tableName);
    state.activeTable = tableName;
    $$('.table-tabs [role="tab"]').forEach((tab) => {
      const active = tab.dataset.table === tableName;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $$('.table-panel').forEach((panel) => { panel.hidden = panel.dataset.panel !== tableName; });
    if (focus) $(`.table-tabs [data-table="${tableName}"]`)?.focus();
  }

  function locateInTable(tableName) {
    switchTable(tableName);
    $('#tables')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => $('.table-panel:not([hidden]) .is-hit')?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }), 450);
  }

  function preferredTable() {
    const ids = state.matches.flatMap(allRowsForRecord).map((item) => item.tableId);
    if (ids.includes('liangOfficials')) return 'liangOfficials';
    if (ids.includes('chenOfficials')) return 'chenOfficials';
    if (ids.includes('tianjianGenerals') || ids.includes('datongGenerals')) return 'liangGenerals';
    if (ids.includes('chenGenerals')) return 'chenGenerals';
    return state.activeTable;
  }

  function updateUrl(query) {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
    history.replaceState({ q: query }, '', url);
  }

  function performSearch(rawQuery, options = {}) {
    const query = String(rawQuery || '').trim();
    $('#searchInput').value = query;
    $('#clearSearch').hidden = !query;
    hideSuggestions();
    if (!query) {
      state.query = ''; state.matches = []; state.type = '';
      $('#resultSection').hidden = true;
      updateUrl(''); updateHighlightTerms(); refreshTableHighlights();
      return;
    }
    const result = findMatches(query);
    state.query = query;
    state.matches = result.matches;
    state.type = result.type;
    updateHighlightTerms();
    renderResult(result.method);
    refreshTableHighlights();
    switchTable(preferredTable());
    updateUrl(query);
    if (!options.silentScroll) $('#resultSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function showSuggestions() {
    const box = $('#suggestions');
    const input = $('#searchInput');
    const items = fuzzyCandidates(input.value);
    box.replaceChildren(); state.suggestionIndex = -1;
    if (!items.length) { hideSuggestions(); return; }
    items.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button'; button.role = 'option'; button.dataset.index = String(index);
      const term = document.createElement('strong'); term.textContent = item.term;
      button.append(term);
      if (item.canonicalName && item.canonicalName !== item.term) {
        const canonical = document.createElement('small'); canonical.textContent = `標準名：${item.canonicalName}`; button.append(canonical);
      }
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => performSearch(item.term));
      box.append(button);
    });
    box.hidden = false; input.setAttribute('aria-expanded', 'true');
  }

  function hideSuggestions() {
    const box = $('#suggestions');
    if (box) box.hidden = true;
    $('#searchInput')?.setAttribute('aria-expanded', 'false');
    state.suggestionIndex = -1;
  }

  function moveSuggestion(direction) {
    const options = $$('#suggestions [role="option"]');
    if (!options.length) return;
    state.suggestionIndex = (state.suggestionIndex + direction + options.length) % options.length;
    options.forEach((option, index) => option.setAttribute('aria-selected', String(index === state.suggestionIndex)));
    options[state.suggestionIndex].scrollIntoView({ block: 'nearest' });
  }

  function toast(message) {
    const element = $('#toast'); element.textContent = message; element.hidden = false;
    window.clearTimeout(toast.timer); toast.timer = window.setTimeout(() => { element.hidden = true; }, 1800);
  }

  function bindEvents() {
    $('#searchForm').addEventListener('submit', (event) => { event.preventDefault(); performSearch($('#searchInput').value); });
    $('#searchInput').addEventListener('input', (event) => { $('#clearSearch').hidden = !event.target.value; showSuggestions(); });
    $('#searchInput').addEventListener('focus', () => { if ($('#searchInput').value) showSuggestions(); });
    $('#searchInput').addEventListener('blur', () => window.setTimeout(hideSuggestions, 100));
    $('#searchInput').addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); moveSuggestion(1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); moveSuggestion(-1); }
      else if (event.key === 'Escape') { hideSuggestions(); event.currentTarget.select(); }
      else if (event.key === 'Enter' && state.suggestionIndex >= 0) {
        const option = $$('#suggestions [role="option"]')[state.suggestionIndex];
        if (option) { event.preventDefault(); performSearch($('strong', option).textContent); }
      }
    });
    $('#clearSearch').addEventListener('click', () => { performSearch(''); $('#searchInput').focus(); });
    $$('.examples [data-query]').forEach((button) => button.addEventListener('click', () => performSearch(button.dataset.query)));
    $$('.table-tabs [role="tab"]').forEach((tab, index, tabs) => {
      tab.addEventListener('click', () => switchTable(tab.dataset.table));
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        switchTable(tabs[next].dataset.table, true);
      });
    });
    $('#densityToggle').addEventListener('click', (event) => {
      state.compact = !state.compact;
      document.body.classList.toggle('compact-tables', state.compact);
      event.currentTarget.setAttribute('aria-pressed', String(state.compact));
      event.currentTarget.textContent = state.compact ? '寬鬆顯示' : '緊湊顯示';
    });
    $('#copyLink').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(window.location.href); toast('本條連結已複製'); }
      catch { toast('請從地址欄複製本條連結'); }
    });
    window.addEventListener('popstate', () => {
      const query = new URLSearchParams(location.search).get('q') || '';
      performSearch(query, { silentScroll: true });
    });
    window.addEventListener('beforeprint', () => Object.keys(tableContainers).forEach((tableName) => renderTable(tableName)));
  }

  function init() {
    renderTable(state.activeTable);
    bindEvents();
    const query = new URLSearchParams(location.search).get('q');
    if (query) performSearch(query, { silentScroll: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
