/* 校訂依據見 README。只改檢索副本，原表的原文、條號與任官記載保持原狀。 */
(() => {
  'use strict';
  const data = window.OFFICIALS_DATA;
  const records = data.searchRecords.officials;
  const rows = data.tables.chenOfficials.rows;
  const row = i => rows.find(r => r.id === 'chen-official-' + String(i).padStart(3, '0'));
  // 段 103 末已結第四品。104、105 與 106 同以 106 末「品並第五」收束。
  for (const r of rows) {
    if (['baiguan_shang:104','baiguan_shang:105'].includes(r.sourceRefs[0].locator)) {
      r.rankLabel = '第5品';
      r.rankNumber = 5;
    }
  }
  const titles = {
    65:'南徐、東揚州刺史',66:'南徐州刺史',108:'荊、江、南兗、郢、湘、雍六州刺史',
    131:'豫、益、廣、衡四州刺史',132:'青州刺史（領冀州）',133:'北兗、北徐二州刺史',
    134:'梁州刺史（領南秦州）',135:'司、南梁、交、越、桂、霍、寧七州刺史',
    139:'吳郡、吳興二太守',140:'吳郡太守',141:'吳興太守',
    276:'丹陽郡丞',277:'會稽郡丞',278:'吳郡丞',279:'吳興及萬戶郡丞',
    342:'五千戶以上縣令、相',383:'不滿五千戶縣令、相',384:'不滿五千戶縣令'
  };
  // 舊短稱仍可查詢，但官品索引與結果改用完整職名。
  for (const [i,name] of Object.entries(titles)) {
    const r = row(i);
    r.name = name;
    r.searchTerms = [...new Set([...r.searchTerms,name])];
    for (const entry of records) {
      if (entry.rowIds.length === 1 && entry.rowIds[0] === r.id) entry.canonicalName = name;
    }
  }
  function index(term, ...ids) {
    const rowIds = ids.map(i => row(i).id);
    if (!records.some(r => r.term === term && r.rowIds.join() === rowIds.join())) {
      records.push({term,canonicalName:term,rowIds});
    }
  }
  const governors = [
    [58,'揚'],[66,'南徐'],[67,'東揚'],[108,'荊 江 南兗 郢 湘 雍'],[131,'豫 益 廣 衡'],
    [132,'青'],[133,'北兗 北徐'],[134,'梁'],[135,'司 南梁 交 越 桂 霍 寧']
  ];
  const states = [];
  for (const [i,names] of governors) for (const name of names.split(' ')) {
    const term = name+'州刺史';
    if (![58,66,67].includes(i)) index(term,i);
    states.push(term);
  }
  index('刺史',58,65,108,131,132,133,134,135);
  index('單車刺史',58,65,108,131,132,133,134,135);
  index('太守',138,139,181,271);
  index('郡太守',138,139,181,271);
  index('郡守',138,139,181,271);
  index('吳郡太守',140);
  index('吳郡丞',278);
  index('郡丞',275,340);
  index('吳興郡丞',279);
  index('縣令',280,342,383);
  index('縣相',342,383);
  index('五千戶以上縣令',342);
  index('五千戶以上縣相',342);
  index('不滿五千戶縣相',383);
  index('萬戶以上郡內史',181);
  index('不滿萬戶內史',271);
  // 升品條件、單列的州名與俸秩不作獨立官名。
  const skip = new Set([59,60,61,62,63,64,109,137,142,341,343].map(i=>row(i).id));
  data.searchRecords.officials = records.map(r=>({...r,rowIds:r.rowIds.filter(id=>!skip.has(id))})).filter(r=>r.rowIds.length);
  data.tables.chenOfficials.rows = rows.filter(r=>!skip.has(r.id));

  const notes = [];
  function add(subjects,dynastyScope,kind,text) { notes.push({subjects,dynastyScope,kind,text}); }
  const stateTitles = ['刺史','單車刺史',...states];
  const prefects = ['丹陽尹','會稽太守','吳郡太守','吳興太守','吳郡、吳興二太守'];
  const other = ['太守','郡太守','郡守','內史','郡相','王國內史','公相'];
  const county = ['縣令','縣相','縣長','建康令','五千戶以上縣令','五千戶以上縣相','不滿五千戶縣相','不滿五千戶縣令'];
  const a = '第一編第二章第一節';
  add(['都督','都督諸軍事','監諸軍事','督諸軍事','使持節','持節','假節','都督府','都督刺史'],'梁陳',a+' · 一',
    '都督、監、督是統軍職銜，使持節、持節、假節另表節權。考察一人所督州郡，須讀官銜中的具體地名。都督兼治所州刺史時，本州政務與所督各州軍務的範圍仍有別。');
  add([...stateTitles,'別駕','治中','州別駕','別駕中從事史','州主簿'],'梁',a+' · 二',
    '天監時按州佐班次可分六等。揚州居首，南徐次之，以下依次為荊、江、雍、郢、南兗五州，湘、豫、司、益、廣、青、衡七州，北徐、北兗、梁、交、南梁五州，越、桂、寧、霍四州。大同五年（539）另見五品州制，兩個時期應分讀。');
  add([...stateTitles,'都督刺史','加督','加都督'],'陳',a+' · 二',
    '單車刺史本品分三等。揚、南徐、東揚為三品。荊、江、南兗、郢、湘、雍為四品。豫、益、廣、衡、青（領冀）、北兗、北徐、梁（領南秦）、司、南梁、交、越、桂、霍、寧為五品。加督進一品，加都督進二品，持節或假節不另進品。其餘新置小州的班次未詳。');
  add(['刺史','別駕','治中','州主簿','州別駕','參軍','將軍府長史','將軍府司馬','都督府長史','都督府司馬','錄事參軍'],'梁陳',a+' · 一、二',
    '領兵刺史同時有州吏與軍府僚佐。別駕、治中等從事處理州政。軍府長史、司馬屬上佐，錄事等參軍屬外曹。州吏多由刺史辟用，軍府上佐及外曹原則上由朝廷除授，長官亦有薦舉及板授部分僚佐之權。');
  add([...prefects,...other],'梁陳',a+' · 三',
    '建康所在的丹陽郡置尹，王國置內史，公國置相，均掌郡級政務。梁郡守班次差距甚大，大郡可至十三、十四班，小郡如高涼、晉康低至三班。郡守兼將軍、加督或兼督他郡的情形，應分項考察。');
  add([...prefects,...other,'加督','加都督'],'陳',a+' · 三',
    '丹陽尹、會稽太守、吳郡太守、吳興太守本品均為五品，加督升至四品，加都督升至三品。其他郡守亦依本品進等。丹陽尹秩中二千石，會稽、吳郡、吳興太守二千石。品與秩分列。');
  add(county,'梁陳',a+' · 四',
    '梁縣宰按七個班等用人。陳建康令七品、千石。其餘五千戶以上的縣令與縣相八品、千石，不滿五千戶者九品、六百石。縣封為國，置相掌縣政。');
  add(['縣尉','建康尉','縣丞','建康令','縣令','縣主簿'],'梁陳',a+' · 四',
    '《通史》認為東晉、南朝不置縣丞，縣尉則仍置。次縣、小縣通常置一尉，大縣二尉，建康有六七尉。門下以主簿為長，令長可自辟內外兩系屬吏。');
  const b='第二編第五章第二節 · ';
  add(['會稽太守','東揚州刺史','會稽都督'],'梁陳',b+'會稽',
    '梁天監元至五年（502—506），蕭伯游任會稽太守，督會稽、東陽、新安、永嘉、臨海五郡。普通五年（524）置東揚州。大寶二年（551），陳霸先任東揚州刺史兼領會稽太守，仍以五郡列督銜。陳永定三年（559），沈恪所督已列九郡。');
  add(['南江州刺史','南江州都督'],'梁',b+'南江州',
    '大寶元年陳霸先屯南康時，以南江州刺史都督六郡。次年他自南康北上，《通史》據此繫六郡都督區之廢。');
  add(['安成廬陵都督','安成廬陵二郡都督'],'梁',b+'安成、廬陵',
    '大寶二年，杜僧明留屯西昌，督安成、廬陵二郡。《通史》將這一短期都督區的終點繫於杜僧明北上。');
  add(['高要太守','西江督護','高要都督'],'梁',b+'高要',
    '太清元年（547）陳霸先以高要太守、西江督護督七郡。太清三年轉交州刺史以後，這一都督區的存續已難考定。');
  add(['高唐太守','尋陽太守','尋陽都督'],'梁陳',b+'高唐、尋陽',
    '梁元帝時韋載以高唐太守督太原、高唐、新蔡三郡。陳天嘉三年，華皎以尋陽太守督尋陽、太原、高唐、南北新蔡五郡，兼監江州。');
  add(['南琅邪太守','彭城太守','南彭城太守','彭城琅邪二郡太守'],'陳',b+'南琅邪、彭城',
    '南琅邪、南彭城為雙頭郡，治白下。永定、天嘉間陳伯茂任彭城太守，督南琅邪及彭城。光大中陳伯固兼兩郡太守，督銜並列東海，共三郡。');
  add(['吳興太守','吳興都督'],'陳',b+'吳興',
    '太建元年（569）陳伯固以平東將軍、吳興太守都督吳興諸軍事。陳伯禮、陳伯謀、陳叔明亦有以吳興太守兼督本郡的記載。');
  add(['豫章內史','豫章都督'],'陳',b+'豫章',
    '太建六年，陳方泰任豫章內史，所督為豫章一郡。太建後期周羅睺亦任豫章內史，其督銜列十郡。同一內史職名下所督範圍有別。');
  const all = [...notes,...(window.TONGSHI_REGIONS || [])];
  window.tongshiNotes = (q,matches,normalize) => {
    const terms = new Set([q,...matches.map(r=>r.canonicalName)].map(normalize));
    const ids = new Set(matches.flatMap(r=>r.rowIds || []));
    if (governors.some(([i])=>ids.has(row(i).id))) terms.add(normalize('刺史'));
    if ([342,383,384].some(i=>ids.has(row(i).id))) terms.add(normalize('縣令'));
    if ([181,182,271,272].some(i=>ids.has(row(i).id))) terms.add(normalize('太守'));
    return all.filter(n=>n.subjects.some(s=>terms.has(normalize(s))));
  };
})();
