/* ══════════════════════════════════════════════════════════════════════
   드림통합 1~5 · 한 톤 · 별도 테스트 사본 (2026-12-31)
   · Firestore 연결 없음 — 읽기 전용 스냅샷(seed.js)을 localStorage에만 복사해 쓴다.
   · 저장 키는 전부 dream_unified_test_v1_* (실서비스 앱과 분리)
   · 1. 드림정산 ↔ 2. 아침포장 은 같은 고객·판매 저장소를 즉시 공유한다.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SEED = window.__DREAM_SEED__ || { sales: [], kv: {}, keep: [], items: [], cs: [], dkv: {}, daylog: [], meta: {} };
  var PFX = 'dream_unified_test_v1_';
  var OWNER_PIN = '3535';

  /* ── 0. 작은 도구 ─────────────────────────────────────────── */
  function $(s, el) { return (el || document).querySelector(s); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function money(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function won(n) { return money(n) + '원'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function WD() { return ['일', '월', '화', '수', '목', '금', '토']; }
  function parts(ds) { var p = String(ds || '').split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function wdOf(ds) { return new Date(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10)).getDay(); }
  function mdLabel(ds) { var p = parts(ds); return p.m + '/' + p.d + ' (' + WD()[wdOf(ds)] + ')'; }
  function mdShort(ds) { var p = parts(ds); return p.m + '/' + p.d; }
  function fullLabel(ds) { var p = parts(ds); return p.y + '/' + pad2(p.m) + '/' + pad2(p.d) + ' (' + WD()[wdOf(ds)] + ')'; }
  function shiftDate(ds, n) { var dt = new Date(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10) + n); return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
  function seoulToday() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { var n = new Date(); return iso(n.getFullYear(), n.getMonth() + 1, n.getDate()); }
  }
  function isoDateOf(v) { return String(v || '').slice(0, 10); }
  function nowIso() { return new Date().toISOString(); }

  /* ── 1. 저장소 ────────────────────────────────────────────── */
  function lsGetRaw(k) { try { var s = localStorage.getItem(PFX + k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function lsSetRaw(k, v) {
    try { localStorage.setItem(PFX + k, JSON.stringify(v)); return true; }
    catch (e) { toast('⚠️ 저장 공간이 부족해요'); return false; }
  }
  function seedToStorage() {
    var p30 = {};
    Object.keys(SEED.dkv || {}).forEach(function (k) { if (k.indexOf('fbcs_p30|') === 0) p30[k.slice(9)] = SEED.dkv[k]; });
    lsSetRaw('meta', { seededAt: Date.now(), snapshotAt: SEED.meta.fetchedAt || '', counts: SEED.meta.counts || {}, version: 1 });
    lsSetRaw('sales', SEED.sales || []);
    lsSetRaw('kv', SEED.kv || {});
    lsSetRaw('keep', SEED.keep || []);
    lsSetRaw('items', SEED.items || []);
    lsSetRaw('cs', SEED.cs || []);
    lsSetRaw('p30', p30);
    lsSetRaw('dkv', { csdone: {}, t3done: {}, daylog_index: (SEED.dkv && SEED.dkv['fbcs_daylog_index']) || [], cs_ids: (SEED.dkv && SEED.dkv['fbcs_cs_ids']) || [] });
    lsSetRaw('daylog', SEED.daylog || []);
  }
  var D = null;
  function loadDB() {
    if (!lsGetRaw('meta')) seedToStorage();
    D = {
      meta: lsGetRaw('meta') || {},
      sales: lsGetRaw('sales') || [],
      kv: lsGetRaw('kv') || {},
      keep: lsGetRaw('keep') || [],
      items: lsGetRaw('items') || [],
      cs: lsGetRaw('cs') || [],
      p30: lsGetRaw('p30') || {},
      dkv: lsGetRaw('dkv') || {},
      daylog: lsGetRaw('daylog') || []
    };
    D.dkv.csdone = D.dkv.csdone || {};
    D.dkv.t3done = D.dkv.t3done || {};
  }
  function save(key) { lsSetRaw(key, D[key]); }

  var SET = lsGetRaw('settings') || { owner: false, lang: 'ko' };
  function saveSettings() { lsSetRaw('settings', SET); }

  loadDB();

  /* ── 2. 오늘 날짜 (데이터가 없으면 스냅샷의 마지막 판매일) ── */
  var TODAY = seoulToday();
  (function () {
    var dates = D.sales.map(function (s) { return s.date; }).filter(Boolean).sort();
    if (dates.length) {
      var max = dates[dates.length - 1];
      if (max < TODAY && !D.sales.some(function (s) { return s.date === TODAY; })) TODAY = max;
    }
  })();

  /* ── 3. 상태 ──────────────────────────────────────────────── */
  var state = {
    view: 'hub',
    date: TODAY,
    sub1: 'summary',
    q: '',
    form: { no: '', tt: '', fb: '', amt: '', autoNo: true, seller: 's1' },
    edit: null,
    recLimit: 8,
    csFilter: 'all',
    csArch: false,
    calMonth: { y: parts(TODAY).y, m: parts(TODAY).m },
    sheetCal: { y: parts(TODAY).y, m: parts(TODAY).m },
    rangeA: null,
    rangeB: null,
    calSel: 'all',
    t3: { fb: '', text: '', cap: false },
    confirmDel: '',
    resetArmed: false,
    pinFor: '',
    infoKey: '',
    _rendered: ''
  };
  try { var sd = sessionStorage.getItem('dut_d'); if (sd && /^\d{4}-\d{2}-\d{2}$/.test(sd)) state.date = sd; } catch (e) {}
  function setDate(ds) {
    state.date = ds;
    state.rangeA = null; state.rangeB = null;
    try { sessionStorage.setItem('dut_d', ds); } catch (e) {}
  }

  /* ── 4. 문구 (한 · 태 · 영 — 주요 라벨만) ──────────────────── */
  var L = SET.lang || 'ko';
  var T = {
    hub1: ['드림정산', 'สรุปยอด DREAM', 'Dream Sales'],
    hub1s: ['บันทึกสด · วันนี้ {n} รายการ', 'บันทึกสด · วันนี้ {n} รายการ', 'Live entry · {n} items today'],
    hub2: ['아침포장', 'แพ็คเช้า', 'Morning Pack'],
    hub2s: ['แพ็คเช้า · วันนี้ {n} คน', 'แพ็คเช้า · วันนี้ {n} คน', 'Packing · {n} customers today'],
    hub3: ['택배입력', 'กรอกพัสดุ', 'Parcel Input'],
    hub3s: ['กรอกพัสดุ · วันนี้', 'กรอกพัสดุ · วันนี้', 'Parcel info · today'],
    hub4: ['CS 보드', 'ตรวจ CS', 'CS Board'],
    hub4s: ['ตรวจ CS · วันนี้ {n} รายการ', 'ตรวจ CS · วันนี้ {n} รายการ', 'CS check · {n} today'],
    hub5: ['매출·셀러', 'ยอดขาย · เซลเลอร์', 'Sales · Sellers'],
    hub5s: ['ยอดขาย · ปฏิทิน · เซลเลอร์', 'ยอดขาย · ปฏิทิน · เซลเลอร์', 'Sales · calendar · sellers'],
    owner: ['사장님', 'เจ้าของ', 'Owner'],
    staff: ['직원', 'พนักงาน', 'Staff'],
    sum: ['요약', 'สรุป', 'Summary'],
    cust: ['고객표', 'ตารางลูกค้า', 'Customers'],
    salesTab: ['매출·셀러', 'ยอดขาย·เซลเลอร์', 'Sales'],
    yesterday: ['어제', 'เมื่อวาน', 'Prev'],
    today: ['오늘', 'วันนี้', 'Today'],
    calw: ['달력', 'ปฏิทิน', 'Date'],
    kpiToday: ['오늘 매출', 'ยอดขายวันนี้', "Today's sales"],
    paidOk: ['입금완료', 'โอนแล้ว', 'Paid'],
    unpaid: ['미입금', 'ยังไม่โอน', 'Unpaid'],
    packed: ['포장', 'แพ็ค', 'Packed'],
    addSale: ['＋ 등록', '＋ ลงรายการ', '＋ Add'],
    members: ['손님', 'ลูกค้า', 'Customers'],
    itemsN: ['건', 'รายการ', 'items'],
    pplN: ['명', 'คน', 'people'],
    pack: ['아침포장', 'แพ็คเช้า', 'Morning Pack'],
    t3: ['택배입력', 'กรอกพัสดุ', 'Parcel Input'],
    cs: ['CS 보드', 'ตรวจ CS', 'CS Board'],
    a4: ['A4', 'A4', 'A4'],
    packlist: ['포장표', 'ใบแพ็ค', 'Pack list']
  };
  function t(k) { var a = T[k]; return a ? (a[L === 'th' ? 1 : L === 'en' ? 2 : 0] || a[0]) : k; }
  function tf(k, n) { return t(k).replace('{n}', n); }

  /* ── 5. 데이터 계산 ───────────────────────────────────────── */
  function amtOf(s) { if (!s || s.canceled) return 0; return Math.max(0, (Number(s.amount) || 0) - (Number(s.refundAmount) || 0)); }
  function salesOn(d) { return D.sales.filter(function (s) { return s.date === d && !s.canceled; }); }
  function gkey(s) {
    var fb = String(s.fb || '').trim();
    if (fb && fb !== '-') return 'fb:' + fb.toLowerCase();
    return 'tt:' + String(s.tt || '').trim().toLowerCase();
  }
  function groupsOn(d, list) {
    list = list || salesOn(d);
    var map = {}, order = [];
    list.forEach(function (s) {
      if (s.canceled) return;
      var k = gkey(s);
      if (!map[k]) { map[k] = { key: k, fb: '', tt: '', items: [], sum: 0 }; order.push(k); }
      var g = map[k];
      if (s.fb) g.fb = s.fb;
      if (s.tt) g.tt = s.tt;
      g.items.push(s); g.sum += amtOf(s);
    });
    return order.map(function (k) {
      var g = map[k];
      g.items.sort(function (a, b) { return (Number(a.no) || 0) - (Number(b.no) || 0); });
      g.shipFee = g.sum >= 100000 ? 0 : 5000;
      g.total = g.sum + g.shipFee;
      var p = D.p30[d + '|' + g.key] || {};
      g.paid = g.items.length > 0 && g.items.every(function (x) { return x.paid === 'paid'; });
      g.packed = g.items.length > 0 && g.items.every(function (x) { return x.packed === true; });
      g.ship = p.ship === 1; g.cs = p.cs === 1;
      g.minNo = Math.min.apply(null, g.items.map(function (x) { return Number(x.no) || 9999; }));
      return g;
    });
  }
  function dayStats(d) {
    var list = salesOn(d);
    var total = 0, paidN = 0, paidSum = 0, packedN = 0;
    list.forEach(function (s) { var a = amtOf(s); total += a; if (s.paid === 'paid') { paidN++; paidSum += a; } if (s.packed) packedN++; });
    var gs = groupsOn(d, list);
    return { d: d, list: list, total: total, n: list.length, cust: gs.length, paidN: paidN, paidSum: paidSum, unpaidSum: total - paidSum, packedN: packedN, groups: gs };
  }
  function findGroup(key) {
    var gs = groupsOn(state.date);
    for (var i = 0; i < gs.length; i++) if (gs[i].key === key) return gs[i];
    return null;
  }
  function p30Set(key, patch) {
    var k = state.date + '|' + key;
    var cur = D.p30[k] || { pay: 0, ship: 0, cs: 0, packed: 0 };
    D.p30[k] = Object.assign({}, cur, patch, { at: Date.now() });
    save('p30');
  }
  function setGroupPaid(g, paid) {
    g.items.forEach(function (s) { s.paid = paid ? 'paid' : 'unpaid'; });
    p30Set(g.key, { pay: paid ? 1 : 0 });
    save('sales');
  }
  function setGroupPacked(g, packed) {
    g.items.forEach(function (s) { s.packed = !!packed; });
    p30Set(g.key, { packed: packed ? 1 : 0 });
    save('sales');
  }
  function setGroupShip(g, ship) { p30Set(g.key, { ship: ship ? 1 : 0 }); }
  function nextSaleNo(d) {
    var mx = 0;
    salesOn(d).forEach(function (s) { var n = parseInt(String(s.no || '').replace(/\D/g, ''), 10); if (!isNaN(n) && n > mx) mx = n; });
    return mx + 1;
  }
  function sellerList() {
    var s = D.kv.sb_sellers || {};
    function dn(n, fb) { n = n || fb; return n === 'dream' ? '드림' : n; }
    var arr = [{ id: 's1', name: dn(s.s1Name, 'dream'), rate: s.s1Rate || 100 }, { id: 's2', name: dn(s.s2Name, 'mini'), rate: s.s2Rate || 100 }, { id: 's3', name: dn(s.s3Name, '셀러3'), rate: s.s3Rate || 100, del: s.s3Del }];
    return arr.filter(function (x) { return !x.del; });
  }
  function sellerName(id) { var a = sellerList(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i].name; return id || '드림'; }
  function man(n) { var v = Math.round((n / 10000) * 10) / 10; return (v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)) + '만'; }
  function parseAmt(v) {
    if (v === null || v === undefined) return null;
    var s = String(v).replace(/[,원\s]/g, '');
    if (!s) return null;
    if (!/^\d+$/.test(s)) return null;
    return parseInt(s, 10);
  }

  /* ── 6. 복사 · 토스트 ─────────────────────────────────────── */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('on'); }, 1900);
  }
  function copyText(txt) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      try { ta.setSelectionRange(0, txt.length); } catch (e0) {}
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (!ok && navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(txt); ok = true; } catch (e2) {}
    }
    return ok;
  }
  function fbSettleMsg(g) {
    var lines = [];
    lines.push('📢 สรุปยอด DREAM STUDIO');
    lines.push('TikTok: ' + ((g.tt && g.tt !== '-') ? g.tt : '-'));
    lines.push('Facebook: ' + ((g.fb && g.fb !== '-') ? g.fb : '-'));
    lines.push('');
    g.items.forEach(function (x) { lines.push('(' + (x.no || '-') + ') ' + money(amtOf(x)) + ' วอน'); });
    lines.push('');
    lines.push('ค่าจัดส่ง: ' + money(g.shipFee) + ' วอน');
    lines.push('ยอดรวม: ' + money(g.total) + ' วอน (' + g.items.length + ' รายการ)');
    var note = D.kv.sb_notice_tpl || '';
    if (note) { lines.push(''); lines.push(note); }
    return lines.join('\n');
  }

  /* ── 7. 공통 조각 ─────────────────────────────────────────── */
  function logoSVG() {
    return '<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">'
      + '<rect x="5.5" y="13.5" width="25" height="16.5" rx="4.2" fill="#9FE5D8"/>'
      + '<rect x="5.5" y="13.5" width="25" height="5.4" rx="2.6" fill="#14B8A6"/>'
      + '<rect x="15.6" y="13.5" width="4.8" height="16.5" fill="#F0FFFB" opacity=".92"/>'
      + '<circle cx="12.2" cy="23.4" r="1.5" fill="#0B7A66" opacity=".55"/>'
      + '<circle cx="23.8" cy="23.4" r="1.5" fill="#0B7A66" opacity=".55"/>'
      + '<path d="M15.1 24.7c1.7 1.9 4.1 1.9 5.8 0" stroke="#0B7A66" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".7"/>'
      + '<path d="M27.5 5.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#22B8A2"/></svg>';
  }
  function headerHTML() {
    return '<header class="topbar">'
      + '<div class="applogo">' + logoSVG() + '</div>'
      + '<div class="ttl"><h1 class="brand">드림택배</h1><div class="sub"><span class="staff' + (SET.owner ? ' own' : '') + '">' + t(SET.owner ? 'owner' : 'staff') + '</span><span class="hdate">' + t('today') + ' ' + mdLabel(TODAY) + '</span></div></div>'
      + '<div class="hsp"></div>'
      + '<div class="lang" role="group" aria-label="언어">'
      + ['ko', 'th', 'en'].map(function (l) { return '<button class="' + (l === 'th' ? 'th ' : '') + (L === l ? 'on' : '') + '" data-act="lang" data-l="' + l + '">' + (l === 'ko' ? '한국어' : l === 'th' ? 'ไทย' : 'EN') + '</button>'; }).join('')
      + '</div>'
      + '<button class="icbtn" data-act="settings" aria-label="설정">⚙️</button>'
      + '<button class="icbtn" data-act="lockbtn" aria-label="잠금">' + (SET.owner ? '🔓' : '🔒') + '</button>'
      + '</header>';
  }
  function calbarHTML() {
    return '<div class="calbar">'
      + '<button class="calbox" data-act="cal" aria-label="날짜 선택"><span class="cal-ic">📅</span><span class="dalk">' + t('calw') + '</span><b class="caldate">' + fullLabel(state.date) + '</b><span class="caret">▾</span></button>'
      + '<button class="ybtn" data-act="yday">' + t('yesterday') + '</button>'
      + '<button class="tbtn" data-act="today">' + t('today') + '</button></div>';
  }
  function maskName(s) {
    s = String(s || '');
    if (s.length < 3) return s;
    return s.slice(0, 2) + s.slice(2).replace(/[A-Za-z0-9]/g, '•');
  }

  /* ── 8. 화면: 메인 허브 (≡ 메뉴) ──────────────────────────── */
  var ICONS = { 1: '<svg viewBox="0 0 24 24" width="21" height="21"><rect x="3" y="12" width="4" height="9" rx="1.4" fill="#14B8A6"/><rect x="10" y="7" width="4" height="14" rx="1.4" fill="#22B8A2"/><rect x="17" y="3" width="4" height="18" rx="1.4" fill="#0F9D8A"/></svg>', 2: '📦', 3: '✍️', 4: '💬', 5: '📈' };
  function viewHub() {
    var d = state.date, st = dayStats(d);
    var csN = csOnDay(d).filter(function (c) { return !csDone(c); }).length;
    var sumTotal = st.groups.reduce(function (a, g) { return a + g.total; }, 0);
    var html = headerHTML() + calbarHTML();
    html += '<nav class="menu" aria-label="1~5 메뉴">';
    html += hubCard(1, ICONS[1], t('hub1'), tf('hub1s', st.n), st.n + t('itemsN'));
    html += hubCard(2, ICONS[2], t('hub2'), tf('hub2s', st.cust), st.cust + t('pplN'));
    html += hubCard(3, ICONS[3], t('hub3'), t('hub3s'), '');
    html += hubCard(4, ICONS[4], t('hub4'), tf('hub4s', csN), csN + t('itemsN'));
    html += '<button class="mcard" data-act="go" data-v="tab5"><span class="mnum">5</span><span class="mtx"><span class="mt1"><span class="em">' + ICONS[5] + '</span><b>' + t('hub5') + '</b></span><span class="mt2">' + t('hub5s') + '</span></span>' + (SET.owner ? '<span class="mlock open">🔓 ' + t('owner') + '</span>' : '<span class="mlock">🔒 ' + t('owner') + '</span>') + '<span class="mgo">›</span></button>';
    html += '</nav>';
    html += '<div class="pills">'
      + '<button class="pill" data-act="hubpill" data-p="keep"><span>🔖</span>킵 <span style="font-family:var(--thai);font-weight:800">ฝากเก็บ</span></button>'
      + '<button class="pill" data-act="hubpill" data-p="ship"><span>🚚</span>발송요청 <span style="font-family:var(--thai);font-weight:800">ขอส่ง</span></button>'
      + '<button class="pill" data-act="hubpill" data-p="box"><span>📁</span>보관함 <span style="font-family:var(--thai);font-weight:800">คลัง</span></button>'
      + '</div>';
    html += '<div class="sumcard"><div class="s1">' + t('today') + ' ' + mdLabel(d) + ' · 이 날짜 것만</div>'
      + '<div class="s2">포장 <span class="g">' + st.cust + '명</span> · 상품 ' + st.n + '개 · 총 <span class="g">' + won(sumTotal) + '</span></div></div>';
    return html;
  }
  function hubCard(n, icon, title, sub, cnt) {
    return '<button class="mcard" data-act="go" data-v="tab' + n + '"><span class="mnum">' + n + '</span>'
      + '<span class="mtx"><span class="mt1"><span class="em">' + icon + '</span><b>' + esc(title) + '</b></span><span class="mt2">' + esc(sub) + '</span></span>'
      + (cnt ? '<span class="mcnt">' + esc(cnt) + '</span>' : '') + '<span class="mgo">›</span></button>';
  }

  /* ── 9. 화면: 1. 드림정산 ─────────────────────────────────── */
  function viewTab1() {
    var d = state.date, st = dayStats(d);
    var html = '<div class="slimbar"><span class="sd">' + mdLabel(d) + ' 매출</span><b class="sv">' + money(st.total) + '<small>원</small></b><span class="sc">· ' + st.n + '건 · ' + st.cust + '명</span><button class="menub" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += headerHTML();
    html += '<div class="titlebar" style="min-height:24px"><span class="staff' + (SET.owner ? ' own' : '') + '">' + t(SET.owner ? 'owner' : 'staff') + '</span><span class="muted" style="font-size:11.5px;font-weight:900">1. 드림정산 / 고객분류표</span><span class="testchip" style="margin-left:auto">🧪 테스트 사본</span></div>';
    if (SET.owner) {
      html += '<div class="modebar"><div class="mtxt">🔓 <b>사장님 모드</b> — 매출 · 셀러 실적까지 보여요</div><button class="obtn" data-act="lockbtn">🔒 잠금</button></div>';
    } else {
      html += '<div class="modebar"><div class="mtxt">🔒 <b>직원 모드</b> — 고객표 · 최근 내역 · 실시간 매출을 볼 수 있어요<small>셀러 정산 · 매출 탭은 사장님만</small></div><button class="obtn" data-act="pin" data-for="owner">🔑 사장님</button></div>';
    }
    html += '<div class="seg"><button class="segb' + (state.sub1 === 'summary' ? ' on' : '') + '" data-act="sub1" data-s="summary">📊 ' + esc(t('sum')) + '</button><button class="segb' + (state.sub1 === 'cust' ? ' on' : '') + '" data-act="sub1" data-s="cust">📋 ' + esc(t('cust')) + '</button>' + (SET.owner ? '<button class="segb" data-act="go" data-v="tab5">📈 ' + esc(t('salesTab')) + '</button>' : '') + '</div>';
    html += calbarHTML();
    html += state.sub1 === 'summary' ? tab1Summary(st) : tab1Cust(st);
    html += '<div style="height:64px"></div><div class="botbar"><button class="bb-ghost" data-act="a4">🖨 ' + t('a4') + '</button><button class="bb-main" data-act="packtable">📋 ' + esc(t('packlist')) + '</button></div>';
    return html;
  }
  function tab1Summary(st) {
    var pct = st.n ? Math.round((st.packedN / st.n) * 100) : 0, left = st.n - st.packedN;
    var avg = st.n ? Math.round(st.total / st.n) : 0;
    var html = '<section class="v2card"><div class="kpi"><div class="kpi-l">' + t('kpiToday') + ' ' + mdLabel(st.d) + '</div><div class="kpi-v">' + money(st.total) + '<small>원</small></div><div class="kpi-s"><b>' + st.n + '건</b> · 손님 <b>' + st.cust + '명</b> · 평균 <b>' + money(avg) + '원</b></div></div>';
    html += '<div class="split"><div class="sp"><i>✔ ' + t('paidOk') + '</i><b class="g">' + st.paidN + '</b></div><div class="sp"><i>⏳ ' + t('unpaid') + '</i><b class="r">' + money(st.unpaidSum) + '</b></div><div class="sp"><i>📦 ' + t('packed') + '</i><b>' + st.packedN + ' / ' + st.n + '</b></div></div>';
    html += '<div class="pbar"><i style="width:' + pct + '%"></i></div><div class="pbar-l"><span>포장 ' + pct + '%</span><span>남은 ' + left + '건</span></div></section>';
    html += quickCard();
    html += recentCard(st);
    return html;
  }
  function quickCard() {
    var f = state.form, sl = sellerList();
    if (!sl.some(function (x) { return x.id === f.seller; })) f.seller = sl[0].id;
    var nextNo = nextSaleNo(state.date);
    var noVal = f.no !== '' ? f.no : (f.autoNo ? String(nextNo) : '');
    var html = '<section class="v2card" id="v2Quick"><div class="ch"><span>🛒 판매 입력</span><span class="x">방송 중 바로</span>'
      + '<span class="q-sellers"><span class="lb">셀러</span>'
      + sl.map(function (x) { return '<button class="q-sl' + (f.seller === x.id ? ' on' : '') + '" data-act="seller" data-sid="' + x.id + '">' + esc(x.name) + '</button>'; }).join('')
      + '<button class="q-plus" data-act="sellerplus" aria-label="셀러 추가 · 삭제">＋</button></span></div>';
    html += '<div class="qf">'
      + '<div class="qf-f f-no"><label>상품번호</label><input id="v2No" inputmode="numeric" autocomplete="off" value="' + esc(noVal) + '" placeholder="' + nextNo + '"></div>'
      + '<div class="qf-f"><label>틱톡</label><input id="v2Tt" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(f.tt) + '" placeholder="틱톡ID"></div>'
      + '<div class="qf-f"><label>페북</label><input id="v2Fb" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(f.fb) + '" placeholder="페북ID"></div>'
      + '<div class="qf-f f-am"><label>가격</label><input id="v2Amt" inputmode="numeric" autocomplete="off" value="' + esc(f.amt) + '" placeholder="8=8,000"></div>'
      + '</div>';
    html += '<button class="addbtn" data-act="addsale">' + esc(t('addSale')) + '</button>';
    html += '<div class="q-mini"><label><input type="checkbox" id="v2AutoNo"' + (f.autoNo ? ' checked' : '') + '> 번호 자동(+1)</label><span>입력일</span><button class="chipbtn" data-act="cal">📅 ' + mdShort(state.date) + '</button><button class="chipbtn" data-act="excelday" style="margin-left:auto">📄 오늘 엑셀 저장</button></div>';
    html += '</section>';
    return html;
  }
  function recentCard(st) {
    var list = st.list.slice().sort(function (a, b) { return (Number(b.no) || 0) - (Number(a.no) || 0); });
    var show = list.slice(0, state.recLimit);
    var html = '<section class="v2card"><div class="ch"><span>🧾 최근 내역</span><span class="r" style="margin-left:auto">' + list.length + '건</span></div>';
    html += '<div class="rec-hint">✏️ 칸을 누르면 바로 고쳐져요 · ✕ 두 번 누르면 삭제</div>';
    if (!list.length) { html += '<div class="rec-empty">이 날짜에는 판매가 없어요</div></section>'; return html; }
    html += '<div class="rec"><div class="rec-head"><span style="text-align:center">번호</span><span>틱톡</span><span>페북</span><span style="text-align:center">셀러</span><span style="text-align:right">가격</span><span></span></div>';
    show.forEach(function (s) {
      var ed = state.edit && state.edit.id === s.id ? state.edit.f : '';
      function cell(f, cls, txt) {
        if (ed === f) return '<span class="rc ' + cls + '"><input id="editInput" data-edit="1" data-id="' + esc(s.id) + '" data-f="' + f + '" value="' + esc(f === 'amt' ? amtOf(s) : (f === 'no' ? s.no : f === 'tt' ? s.tt : s.fb)) + '" inputmode="' + (f === 'amt' || f === 'no' ? 'numeric' : 'text') + '"></span>';
        return '<button class="rc ' + cls + '" data-act="edit" data-id="' + esc(s.id) + '" data-f="' + f + '">' + esc(txt || '-') + '</button>';
      }
      html += '<div class="rec-row' + (s.canceled ? ' canceled' : '') + '">'
        + cell('no', 'c-no', s.no)
        + cell('tt', '', s.tt)
        + cell('fb', '', s.fb)
        + '<button class="rc c-sl" data-act="sellerswap" data-id="' + esc(s.id) + '">' + esc(sellerName(s.seller)) + '</button>'
        + cell('amt', 'c-am', money(amtOf(s)))
        + '<button class="rec-x" data-act="delsale" data-id="' + esc(s.id) + '" aria-label="삭제">' + (state.confirmDel === s.id ? '!' : '✕') + '</button>'
        + '</div>';
    });
    html += '</div>';
    if (list.length > show.length) html += '<button class="morebtn" data-act="reclimit">더 보기 (' + (list.length - show.length) + '건)</button>';
    html += '</section>';
    return html;
  }
  function tab1Cust(st) {
    var gs = st.groups.slice().sort(function (a, b) {
      return (a.packed ? 1 : 0) - (b.packed ? 1 : 0) || (a.paid ? 1 : 0) - (b.paid ? 1 : 0) || a.minNo - b.minNo;
    });
    var total = gs.reduce(function (a, g) { return a + g.total; }, 0);
    var html = '<div class="psum"><b>' + t('members') + ' ' + gs.length + '명</b><span class="dot">·</span><span>총 ' + won(total) + '</span><span class="dt">📅 ' + mdLabel(st.d) + '</span></div>';
    if (!gs.length) return html + '<div class="rec-empty">이 날짜에는 판매가 없어요</div>';
    gs.forEach(function (g) { html += custCard(g, { tab1: true }); });
    return html;
  }
  function custCard(g, opts) {
    opts = opts || {};
    var k = esc(g.key);
    var html = '<article class="cc' + (g.packed ? ' packed' : '') + '" data-k="' + k + '"><div class="cc-top">';
    if (opts.pack) html += '<div class="pkcol"><span>포장완료</span><button class="pkring' + (g.packed ? ' on' : '') + '" data-act="pk" data-k="' + k + '" aria-label="포장완료 전환">✓</button></div>';
    html += '<div class="cc-name"><span class="ttc">틱톡</span><b>' + esc(g.tt || '-') + '</b></div><b class="cc-amt">' + won(g.total) + '</b></div>';
    html += '<div class="chips"><span class="chip n">총 ' + g.items.length + '개</span><span class="chip fb"><span class="fbc">페이스북</span> ' + esc(g.fb || '-') + '</span>' + (g.ship ? '<span class="chip ship">🚚 발송요청</span>' : '');
    if (opts.tab1) html += '<button class="badge ' + (g.paid ? 'ok' : 'warn') + '" data-act="pay" data-k="' + k + '">' + (g.paid ? '✅ 입금완료' : '⚠️ 입금확인필요') + '</button>';
    html += '</div>';
    html += '<div class="cc-tools">';
    html += '<button class="tbtn2 icon" data-act="cinfo" data-k="' + k + '" aria-label="고객 정보">🔍</button>';
    html += '<button class="tbtn2 icon" data-act="cpfb" data-k="' + k + '" aria-label="페북 아이디 복사">📋</button>';
    if (opts.tab1) {
      html += '<button class="tbtn2" data-act="cpsettle" data-k="' + k + '">💬 정산서</button>';
      html += '<button class="tbtn2' + (g.ship ? ' on' : '') + '" data-act="ship" data-k="' + k + '">🚚 ' + (g.ship ? '요청됨' : '발송요청') + '</button>';
      html += '<button class="tbtn2' + (g.packed ? ' on' : '') + '" data-act="pk" data-k="' + k + '">📦 ' + (g.packed ? '포장완료' : '포장') + '</button>';
    } else {
      html += '<button class="badge ' + (g.paid ? 'ok' : 'warn') + '" data-act="pay" data-k="' + k + '">' + (g.paid ? '✅ 입금완료' : '⚠️ 입금확인필요') + '</button>';
    }
    html += '</div>';
    html += '<div class="citems">';
    g.items.forEach(function (s, i) {
      html += '<div class="ci"><div class="ci-top"><span class="ci-no">#' + esc(s.no || '-') + '</span><span class="ci-am">' + won(amtOf(s)) + '</span></div>';
      if (i === 0) html += '<div class="ci-sub">상품 <b>' + money(g.sum) + '원</b> + 택배비 <b>' + (g.shipFee ? money(g.shipFee) + '원' : '무료') + '</b></div>';
      html += '</div>';
    });
    html += '</div></article>';
    return html;
  }

  /* ── 10. 화면: 2. 아침포장 ────────────────────────────────── */
  function sortPack(gs) { return gs.slice().sort(function (a, b) { return a.minNo - b.minNo || b.sum - a.sum; }); }
  function filterQ(gs) {
    var q = String(state.q || '').trim().toLowerCase();
    if (!q) return gs;
    return gs.filter(function (g) { return (String(g.fb || '') + ' ' + String(g.tt || '')).toLowerCase().indexOf(q) >= 0; });
  }
  function packListHTML(gs) {
    if (!gs.length) return '<div class="rec-empty">' + (state.q ? '검색 결과가 없어요' : '이 날짜에는 포장할 손님이 없어요') + '</div>';
    return sortPack(gs).map(function (g) { return custCard(g, { pack: true }); }).join('');
  }
  function viewTab2() {
    var d = state.date, st = dayStats(d);
    var gs = filterQ(st.groups);
    var total = st.groups.reduce(function (a, g) { return a + g.total; }, 0);
    var html = headerHTML() + calbarHTML();
    html += '<div class="packtop"><span class="pt">📦 ' + esc(t('pack')) + '</span><div class="psearch"><span>🔍</span><input id="packQ" placeholder="고객 검색" value="' + esc(state.q) + '" autocomplete="off"></div><button class="menub" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += '<div class="psum"><b>포장 ' + st.groups.length + '명</b><span class="dot">·</span><b>상품 ' + st.n + '개</b><span class="dot">·</span><b>총 ' + won(total) + '</b><span class="dt">📅 ' + mdLabel(d) + '</span></div>';
    html += '<div id="packList" style="display:flex;flex-direction:column;gap:8px">' + packListHTML(gs) + '</div>';
    html += '<div style="height:8px"></div>';
    return html;
  }

  /* ── 11. 화면: 3. 택배입력 ────────────────────────────────── */
  function itemsSorted() {
    return D.items.slice().sort(function (a, b) { return String(b.addedAt || '').localeCompare(String(a.addedAt || '')); });
  }
  function viewTab3() {
    var html = headerHTML() + calbarHTML();
    html += '<div class="titlebar"><h2>✍️ ' + esc(t('t3')) + '</h2><button class="menub big" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += '<section class="v2card t3-card"><div class="ch"><span>✍️ 택배 정보 붙이기</span><span class="r">한 명씩</span></div>';
    html += '<div class="fld"><label>페이스북 아이디</label><div class="inbox"><span>👤</span><input id="t3fb" value="' + esc(state.t3.fb) + '" placeholder="페이스북 아이디" autocomplete="off"></div></div>';
    html += '<div class="pastebox"><div style="font-size:22px">📷</div><div class="pt1">주소 사진 · 글 붙여넣기</div><div class="pt2">눌러서 사진 고르기 · 길게 눌러 붙여넣기</div><textarea id="t3text" placeholder="고객이 준 주소 글을 여기에 붙여넣기 (이름 · 전화 · 주소)">' + esc(state.t3.text) + '</textarea></div>';
    html += '<button class="capbtn' + (state.t3.cap ? ' on' : '') + '" data-act="cap">' + (state.t3.cap ? '✓ 입금 캡처 추가됨' : '+ 입금 캡처 (선택)') + '</button>';
    html += '<button class="bigbtn" data-act="addparcel">보드에 추가</button></section>';
    // board
    var its = itemsSorted();
    var todayAdds = its.filter(function (x) { return isoDateOf(x.addedAt) === state.date; }).length;
    html += '<section class="v2card"><div class="ch"><span>📋 택배 보드</span><span class="r" style="margin-left:auto">오늘 추가 ' + todayAdds + '명 · 전체 ' + its.length + '명</span></div>';
    if (!its.length) html += '<div class="rec-empty">주소가 아직 없어요</div>';
    its.slice(0, 20).forEach(function (it) {
      var isNew = isoDateOf(it.addedAt) === state.date;
      html += '<div class="bitem' + (isNew ? ' new' : '') + '"><div class="b1"><span class="fbc">페이스북</span><b>' + esc(it.fb || it.name || '-') + '</b><span class="dt">' + (isNew ? '오늘' : (it.addedAt ? mdShort(isoDateOf(it.addedAt)) : '—')) + '</span></div>'
        + '<div class="b2">' + esc([it.name, it.phone].filter(Boolean).join(' · ') || '이름·전화 없음') + '<br>' + esc(it.address || '주소 없음') + (it.zip ? ' (' + esc(it.zip) + ')' : '') + '</div></div>';
    });
    html += '</section>';
    var done = !!(D.dkv.t3done || {})[state.date];
    html += '<div style="height:64px"></div><div class="botbar"><button class="bb-main bb-dark" data-act="shipdone">' + (done ? '✓ 오늘 송장 등록 완료됨' : '✅ 오늘 송장 등록 완료') + '</button><button class="bb-ghost" data-act="excel">🤖 AI 엑셀 만들기</button></div>';
    return html;
  }
  function addParcel() {
    var fb = String(state.t3.fb || '').trim(), txt = String(state.t3.text || '').trim();
    if (!fb && !txt) { toast('페이스북 아이디나 주소 글을 넣어 주세요'); return; }
    var lines = txt.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var rePhone = /0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/;
    var phone = '', name = '', addr = [];
    lines.forEach(function (l) {
      if (!phone) {
        var m = l.match(rePhone);
        if (m) {
          phone = m[0].replace(/[^\d\-]/g, '');
          var rest = l.replace(m[0], '').replace(/^[Tt\-:\s]+/, '').trim().replace(/[-:]+$/, '').trim();
          if (rest && !name) name = rest;
          return;
        }
      }
      if (!name && addr.length === 0 && lines.length >= 2 && !/\d/.test(l)) { name = l; return; }
      addr.push(l);
    });
    if (!name && !phone && addr.length >= 1 && lines.length === 1) addr = [lines[0]];
    var it = {
      id: 'm_' + Date.now(), kind: 'manual', fb: fb || name || '(아이디 없음)', tt: '', name: name || '', phone: phone,
      zip: '', address: addr.join(' '), msg: '', raw: '', amount: null, paid: null, approved: false, hold: false,
      csNeed: false, cs: 'todo', note: '', photos: state.t3.cap ? 1 : 0, addrImgs: 0, addrThumbs: 0, boxCount: 1,
      addedAt: nowIso(), roadSrc: 'manual'
    };
    D.items.push(it); save('items');
    state.t3 = { fb: '', text: '', cap: false };
    toast('보드에 추가됨 · ' + it.fb);
    render();
  }

  /* ── 12. 화면: 4. CS 보드 ─────────────────────────────────── */
  function csDone(c) { return !!(c.csDoneAt || (D.dkv.csdone || {})[c.id]); }
  function csOnDay(d) { return D.cs.filter(function (c) { return isoDateOf(c.csAt) === d; }); }
  function csType(c) {
    var s = String((c.issue || '') + ' ' + (c.raw || ''));
    if (/환불|refund|คืนเงิน/.test(s)) return 'refund';
    if (/오배송|ผิด|mistake|ส่งผิด/.test(s)) return 'mistake';
    if (/교환|exchange|เปลี่ยน/.test(s)) return 'exchange';
    return 'contact';
  }
  var CS_TYPES = [['all', '전체', ''], ['mistake', '오배송', '#D9534F'], ['refund', '환불', '#C9952B'], ['contact', '배송 연락', '#14B8A6'], ['exchange', '교환', '#0F9D8A']];
  function csItemHTML(c) {
    var done = csDone(c);
    return '<div class="csitem' + (done ? ' done' : '') + '"><div class="h"><b>' + esc(c.fb || c.name || '-') + '</b><span class="dt">' + esc((c.csAt || '').slice(5, 16).replace('T', ' ')) + '</span></div>'
      + '<div class="msg">' + esc(c.issue || '') + '</div>'
      + '<div class="ft"><span class="chip soft">' + esc((CS_TYPES.find(function (x) { return x[0] === csType(c); }) || ['', 'CS'])[1]) + '</span>'
      + (c.amount ? '<span class="chip soft">' + won(c.amount) + '</span>' : '')
      + '<button class="tbtn2' + (done ? ' on' : '') + '" style="margin-left:auto" data-act="csdone" data-id="' + esc(c.id) + '">' + (done ? '✓ 완료됨' : '완료') + '</button></div></div>';
  }
  function viewTab4() {
    var d = state.date;
    var html = headerHTML() + calbarHTML();
    html += '<div class="titlebar"><h2>💬 ' + esc(t('cs')) + '</h2><button class="menub big" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    var todayCs = csOnDay(d);
    var carry = D.cs.filter(function (c) { return isoDateOf(c.csAt) < d && !csDone(c) && c.important === true; });
    var open = todayCs.filter(function (c) { return !csDone(c); });
    html += '<div class="cs-top"><b>오늘 ' + mdLabel(d) + ' · 중요 CS <em>' + open.length + '건</em></b><span class="cw">이월 ' + carry.length + '</span></div>';
    var counts = { all: open.length, mistake: 0, refund: 0, contact: 0, exchange: 0 };
    open.forEach(function (c) { counts[csType(c)]++; });
    html += '<div class="cs-chips">' + CS_TYPES.map(function (x) {
      return '<button class="cs-chip' + (state.csFilter === x[0] ? ' on' : '') + '" data-act="csf" data-t="' + x[0] + '">' + (x[2] ? '<span class="d" style="background:' + (state.csFilter === x[0] ? '#fff' : x[2]) + '"></span>' : '') + x[1] + ' ' + counts[x[0]] + '</button>';
    }).join('') + '</div>';
    var shown = open.filter(function (c) { return state.csFilter === 'all' || csType(c) === state.csFilter; });
    if (!shown.length) html += '<div class="cs-empty">중요 CS가 없어요</div>';
    else shown.forEach(function (c) { html += csItemHTML(c); });
    html += '<div class="noticebox">🌅 놓친 중요 CS는 아침 8시 보고에서 따로 알려드려요<small>일반 CS · 지난 건은 화면에 안 띄우고 보관함에만 저장돼요</small></div>';
    // archive
    var arch = D.cs.filter(function (c) { return isoDateOf(c.csAt) < d || csDone(c); }).sort(function (a, b) { return String(b.csAt || '').localeCompare(String(a.csAt || '')); });
    html += '<div style="height:64px"></div><div class="botbar"><button class="bb-ghost" style="flex:1" data-act="csarch">📁 지난 CS 보관함 (' + arch.length + ')</button><button class="bb-main" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    return html;
  }

  /* ── 13. 화면: 5. 매출·셀러 (사장님 전용) ─────────────────── */
  function viewTab5() {
    if (!SET.owner) return viewTab5Locked();
    var d = state.date, st = dayStats(d);
    var sel = state.calSel || 'all';
    var list = st.list.filter(function (s) { return sel === 'all' ? true : sel === 'paid' ? s.paid === 'paid' : s.paid !== 'paid'; });
    var total = list.reduce(function (a, s) { return a + amtOf(s); }, 0);
    var cust = groupsOn(d, list).length;
    var html = '<div class="slimbar"><span class="sd">' + mdLabel(d) + ' 매출</span><b class="sv">' + money(st.total) + '<small>원</small></b><span class="sc">· ' + st.n + '건 · ' + st.cust + '명</span><button class="menub" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += headerHTML();
    html += '<div class="modebar"><div class="mtxt">🔓 <b>사장님 모드</b> — 매출 · 셀러 실적까지 보여요</div><button class="obtn" data-act="lockbtn">🔒 잠금</button></div>';
    html += '<div class="seg"><button class="segb" data-act="sub1go" data-s="summary">📊 ' + esc(t('sum')) + '</button><button class="segb" data-act="sub1go" data-s="cust">📋 ' + esc(t('cust')) + '</button><button class="segb on" data-act="tab5stay">📈 ' + esc(t('salesTab')) + '</button></div>';
    html += '<section class="v2card"><div class="kpi-top"><div class="kpi-h"><div class="kpi-l">오늘 매출 ' + mdLabel(d) + '</div><div class="kpi-v">' + money(total) + '<small>원</small></div><div class="kpi-s">총 <b>' + list.length + '건</b> · 손님 <b>' + cust + '명</b></div></div>'
      + '<select class="sel" id="calSel" aria-label="매출 기준"><option value="all"' + (sel === 'all' ? ' selected' : '') + '>전체 매출</option><option value="paid"' + (sel === 'paid' ? ' selected' : '') + '>입금완료</option><option value="unpaid"' + (sel === 'unpaid' ? ' selected' : '') + '>미입금</option></select></div>';
    html += calendarHTML();
    html += '</section>';
    html += rangeLine();
    // month total
    var ym = pad2(state.calMonth.y) + '-' + pad2(state.calMonth.m);
    var mSales = D.sales.filter(function (s) { return !s.canceled && String(s.date || '').slice(0, 7) === ym; });
    var mTotal = mSales.reduce(function (a, s) { return a + amtOf(s); }, 0);
    var mCust = {}; mSales.forEach(function (s) { mCust[gkey(s)] = 1; });
    var mDays = {}; mSales.forEach(function (s) { mDays[s.date] = 1; });
    html += '<section class="v2card"><div class="mtotal"><div class="l">' + state.calMonth.m + '월 매출 <span class="tag">전체</span></div><div class="v">' + money(mTotal) + '원</div><div class="s">총 ' + mSales.length + '건 · 손님 ' + Object.keys(mCust).length + '명 · 판매일 ' + Object.keys(mDays).length + '일</div></div>';
    var bySeller = {};
    mSales.forEach(function (s) { var id = s.seller || 's1'; bySeller[id] = (bySeller[id] || 0) + amtOf(s); });
    html += '<div class="split">' + sellerList().map(function (sl) { return '<div class="sp"><i>👤 ' + esc(sl.name) + '</i><b class="g">' + money(bySeller[sl.id] || 0) + '원</b></div>'; }).join('') + '</div></section>';
    html += '<div style="height:70px"></div><button class="fab" data-act="sellerboard">📋 셀러 정산 보드</button>';
    return html;
  }
  function viewTab5Locked() {
    var html = headerHTML() + calbarHTML();
    html += '<div class="titlebar"><h2>📈 ' + esc(t('salesTab')) + '</h2><button class="menub big" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += '<div class="lockpanel"><div class="lk">🔒</div><b>사장님 전용 화면이에요</b><p>매출 · 셀러 정산은 사장님 모드에서만 열려요.<br>사장님 비밀번호(4자리)를 입력하면 열려요.</p>'
      + '<button class="obtn" data-act="pin" data-for="owner">🔑 사장님 모드로 열기</button></div>';
    html += '<div class="noticebox">🔒 직원 모드에서는 고객표 · 최근 내역 · 실시간 매출까지만 보여요<small>5번 매출·셀러는 사장님만 · 테스트 사본이라 실제 데이터에는 영향 없음</small></div>';
    return html;
  }
  function calendarHTML() {
    var y = state.calMonth.y, m = state.calMonth.m;
    var first = new Date(y, m - 1, 1);
    var startWd = (first.getDay() + 6) % 7; // 월요일 시작
    var days = new Date(y, m, 0).getDate();
    var dmap = {};
    D.sales.forEach(function (s) { if (!s.canceled) dmap[s.date] = (dmap[s.date] || 0) + amtOf(s); });
    var cells = [];
    for (var i = 0; i < startWd; i++) cells.push('<span></span>');
    for (var dd = 1; dd <= days; dd++) {
      var ds = iso(y, m, dd); var amt = dmap[ds];
      var cls = 'cd' + (amt ? ' has' : '') + (ds === TODAY ? ' today' : '') + (ds === state.date ? ' sel' : '');
      if (state.rangeA && state.rangeB && ds >= state.rangeA && ds <= state.rangeB && ds !== state.date) cls += ' inrange';
      cells.push('<button class="' + cls + '" data-act="calpick" data-d="' + ds + '"><span class="dn">' + dd + '</span>' + (amt ? '<span class="am">' + man(amt) + '</span>' : '') + '</button>');
    }
    return '<div class="calw"><div class="calh"><button class="calnav" data-act="calprev" aria-label="이전 달">◀</button><b>' + y + '년 ' + m + '월</b><button class="calnav" data-act="calnext" aria-label="다음 달">▶</button></div>'
      + '<div class="calgrid">' + ['월', '화', '수', '목', '금', '토', '일'].map(function (w, i) { return '<span class="wd' + (i === 5 ? ' sat' : i === 6 ? ' sun' : '') + '">' + w + '</span>'; }).join('') + cells.join('') + '</div>'
      + '<div class="calhint">날짜를 누르면 정산표 · 서로 다른 두 날짜를 누르면 기간 매출</div></div>';
  }
  function rangeLine() {
    if (state.rangeA && state.rangeB) {
      var a = state.rangeA, b = state.rangeB;
      var list = D.sales.filter(function (s) { return !s.canceled && s.date >= a && s.date <= b; });
      var total = list.reduce(function (x, s) { return x + amtOf(s); }, 0);
      var gs = {},
        order = [];
      list.forEach(function (s) { var k = gkey(s); if (!gs[k]) { gs[k] = { sum: 0, fb: s.fb, tt: s.tt }; order.push(k); } gs[k].sum += amtOf(s); });
      var ship = order.reduce(function (x, k) { return x + (gs[k].sum >= 100000 ? 0 : 5000); }, 0);
      return '<div class="dayline">📆 <b>' + mdShort(a) + ' ~ ' + mdShort(b) + ' 기간 매출</b> · ' + list.length + '건 · 손님 ' + order.length + '명<br>상품 <b>' + won(total) + '</b> + 택배비 ' + won(ship) + ' = <b>' + won(total + ship) + '</b></div>';
    }
    var st = dayStats(state.date);
    return '<div class="dayline">📆 <b>' + mdLabel(state.date) + '</b> · ' + st.n + '건 · 손님 ' + st.cust + '명 · 입금완료 ' + st.paidN + '건 · 총 <b>' + won(st.total) + '</b></div>';
  }

  /* ── 14. 시트(모달) ───────────────────────────────────────── */
  function openSheet(title, body, cls) {
    $('#modalRoot').innerHTML = '<div class="ov" data-act="ovclose"><div class="sheet ' + (cls || '') + '" role="dialog" aria-modal="true"><div class="sh-h"><b>' + title + '</b><button class="sh-x" data-act="closemodal" aria-label="닫기">✕</button></div><div class="sh-b">' + body + '</div></div></div>';
  }
  function closeModal() { $('#modalRoot').innerHTML = ''; state.pinFor = ''; state.resetArmed = false; state.infoKey = ''; }

  function openDateSheet() {
    state.sheetCal = { y: parts(state.date).y, m: parts(state.date).m };
    openSheet('📅 날짜 선택', dateSheetBody());
  }
  function dateSheetBody() {
    var y = state.sheetCal.y, m = state.sheetCal.m;
    var first = new Date(y, m - 1, 1); var startWd = (first.getDay() + 6) % 7; var days = new Date(y, m, 0).getDate();
    var dmap = {}; D.sales.forEach(function (s) { if (!s.canceled) dmap[s.date] = (dmap[s.date] || 0) + amtOf(s); });
    var cells = []; for (var i = 0; i < startWd; i++) cells.push('<span></span>');
    for (var dd = 1; dd <= days; dd++) {
      var ds = iso(y, m, dd); var amt = dmap[ds];
      var cls = 'cd' + (amt ? ' has' : '') + (ds === TODAY ? ' today' : '') + (ds === state.date ? ' sel' : '');
      cells.push('<button class="' + cls + '" data-act="pickdate" data-d="' + ds + '"><span class="dn">' + dd + '</span>' + (amt ? '<span class="am">' + man(amt) + '</span>' : '') + '</button>');
    }
    return '<div class="calh"><button class="calnav" data-act="shprev">◀</button><b>' + y + '년 ' + m + '월</b><button class="calnav" data-act="shnext">▶</button></div>'
      + '<div class="calgrid">' + ['월', '화', '수', '목', '금', '토', '일'].map(function (w, i) { return '<span class="wd' + (i === 5 ? ' sat' : i === 6 ? ' sun' : '') + '">' + w + '</span>'; }).join('') + cells.join('') + '</div>'
      + '<button class="tbtn2" style="height:40px" data-act="pickdate" data-d="' + TODAY + '">오늘 (' + mdLabel(TODAY) + ')로</button>';
  }

  function openPin(forWhat) {
    state.pinFor = forWhat;
    openSheet('🔑 사장님 비밀번호', '<div class="pinbox"><p>사장님 비밀번호 4자리를 입력해 주세요<br><span style="font-size:11px">테스트 사본 · 기본 3535</span></p><input id="pinIn" type="password" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="사장님 비밀번호"><div class="err" id="pinErr"></div><button class="go" data-act="pinauth">확인</button></div>');
    setTimeout(function () { var el = $('#pinIn'); if (el) { try { el.focus(); } catch (e) {} } }, 60);
  }
  function pinAuth() {
    var el = $('#pinIn'); var v = el ? String(el.value || '').trim() : '';
    if (v === OWNER_PIN) {
      SET.owner = true; saveSettings(); closeModal();
      toast('🔓 사장님 모드로 열었어요');
      render();
    } else {
      var err = $('#pinErr'); if (err) err.textContent = v ? '비밀번호가 맞지 않아요' : '4자리를 입력해 주세요';
      if (el) { el.value = ''; try { el.focus(); } catch (e) {} }
    }
  }
  function openSettings() {
    var meta = D.meta || {};
    var snap = meta.snapshotAt ? String(meta.snapshotAt).replace('T', ' ').slice(0, 16) : '—';
    var body = '<div class="kv"><span>🧪 테스트 사본 스냅샷</span><b>' + esc(snap) + '</b></div>'
      + '<div class="kv"><span>판매</span><b>' + D.sales.length + '건</b></div>'
      + '<div class="kv"><span>킵</span><b>' + D.keep.length + '명</b></div>'
      + '<div class="kv"><span>택배 주소</span><b>' + D.items.length + '명</b></div>'
      + '<div class="kv"><span>CS</span><b>' + D.cs.length + '건</b></div>'
      + '<div class="kv"><span>실서버(Firestore) 연결</span><b>없음 · 쓰기 0</b></div>'
      + '<div class="kv"><span>저장 위치</span><b>이 브라우저 · dream_unified_test_v1_*</b></div>'
      + '<div class="infobox">이 앱은 별도 <b>테스트 사본</b>이에요. 실제 dream-sales · dream-delivery 앱과 Firestore에는 아무것도 쓰지 않아요. 여기서 바꾼 내용은 이 브라우저에만 저장돼요.</div>'
      + '<button class="warnbtn" data-act="resetseed">' + (state.resetArmed ? '⚠️ 한 번 더 누르면 사본을 초기화해요' : '🧪 사본 초기화 (스냅샷 상태로 되돌리기)') + '</button>';
    openSheet('⚙️ 설정 · 🧪 테스트 사본', body);
  }
  function resetSeed() {
    seedToStorage(); loadDB();
    state.date = TODAY; state.sub1 = 'summary'; state.rangeA = null; state.rangeB = null; state.edit = null; state.confirmDel = '';
    state.calMonth = { y: parts(TODAY).y, m: parts(TODAY).m };
    state.form = { no: '', tt: '', fb: '', amt: '', autoNo: true, seller: 's1' };
    state.t3 = { fb: '', text: '', cap: false };
    closeModal(); render(); toast('🧪 사본을 스냅샷 상태로 초기화했어요');
  }
  function openInfoSheet(key) {
    var g = findGroup(key); if (!g) return;
    state.infoKey = key;
    var it = D.items.find(function (x) { return String(x.fb || '').toLowerCase() === String(g.fb || '').toLowerCase() && g.fb; });
    var body = '<div class="kv"><span>틱톡</span><b>' + esc(g.tt || '-') + '</b></div><div class="kv"><span>페이스북</span><b>' + esc(g.fb || '-') + '</b></div>'
      + '<div class="kv"><span>합계</span><b>' + won(g.sum) + ' + 택배비 ' + (g.shipFee ? won(g.shipFee) : '무료') + ' = ' + won(g.total) + '</b></div>'
      + '<div class="kv"><span>상태</span><b>' + (g.paid ? '✅ 입금완료' : '⚠️ 입금확인필요') + ' · ' + (g.packed ? '📦 포장완료' : '미포장') + (g.ship ? ' · 🚚 발송요청' : '') + '</b></div>';
    if (it) body += '<div class="infobox">📍 택배 주소 · ' + esc(it.name || '') + ' ' + esc(it.phone || '') + '<br>' + esc(it.address || '') + '</div>';
    else body += '<div class="infobox">📍 저장된 택배 주소가 아직 없어요 (3번 택배입력에서 추가)</div>';
    body += '<div class="split">' + g.items.map(function (s) { return '<div class="sp"><i>#' + esc(s.no || '-') + '</i><b>' + won(amtOf(s)) + '</b></div>'; }).join('') + '</div>';
    body += '<button class="bigbtn" data-act="cpsettle" data-k="' + esc(key) + '">💬 정산서 복사 (태국어)</button>';
    openSheet('🔍 ' + esc(g.tt || g.fb || '고객'), body);
  }
  function openHubPill(p) {
    if (p === 'keep') {
      var items = [];
      D.keep.forEach(function (k) { (k.items || []).forEach(function (it) { if (it.date === state.date && !it.canceled) items.push({ fb: k.fb || it.fb, tt: k.tt || it.tt, no: it.no, amount: it.amount }); }); });
      var body = items.length ? items.map(function (x) { return '<div class="row"><span>🔖</span><b>' + esc(x.tt || x.fb || '-') + '</b><span class="r">#' + esc(x.no || '-') + ' · ' + won(x.amount) + '</span></div>'; }).join('')
        : '<div class="rec-empty">' + mdLabel(state.date) + ' 킵 내역이 없어요</div>';
      openSheet('🔖 킵 · ฝากเก็บ (' + items.length + ')', body, 'pillsheet');
    } else if (p === 'ship') {
      var gs = groupsOn(state.date).filter(function (g) { return g.ship; });
      var body2 = gs.length ? gs.map(function (g) { return '<div class="row"><span>🚚</span><b>' + esc(g.tt || g.fb || '-') + '</b><span class="r">' + won(g.total) + ' · ' + (g.packed ? '포장완료' : '미포장') + '</span></div>'; }).join('')
        : '<div class="rec-empty">발송요청 표시된 고객이 없어요</div><div class="infobox">1번 고객표 카드에서 <b>🚚 발송요청</b>을 누르면 여기 모여요.</div>';
      openSheet('🚚 발송요청 · ขอส่ง (' + gs.length + ')', body2, 'pillsheet');
    } else {
      var arch = D.cs.filter(function (c) { return isoDateOf(c.csAt) < state.date || csDone(c); }).length;
      var body3 = '<div class="row"><span>💬</span><b>지난 CS 보관함</b><span class="r">' + arch + '건</span></div>'
        + '<div class="row"><span>🔖</span><b>킵 저장</b><span class="r">' + D.keep.length + '명</span></div>'
        + '<div class="row"><span>📦</span><b>택배 주소 보관</b><span class="r">' + D.items.length + '명</span></div>'
        + (D.daylog || []).slice().reverse().map(function (x) { return '<div class="row"><span>📁</span><b>' + esc(x.date || '-') + ' 송장 마감</b><span class="r">' + (x.count || 0) + '건</span></div>'; }).join('')
        + '<button class="bigbtn" data-act="go" data-v="tab4">💬 CS 보드로 가기</button>';
      openSheet('📁 보관함 · คลัง', body3, 'pillsheet');
    }
  }
  function openA4() {
    var st = dayStats(state.date);
    var rows = st.list.slice().sort(function (a, b) { return (Number(a.no) || 0) - (Number(b.no) || 0); });
    var tsv = ['번호\t틱톡\t페북\t셀러\t금액'].concat(rows.map(function (s) { return [s.no, s.tt, s.fb, sellerName(s.seller), amtOf(s)].join('\t'); })).join('\n');
    var body = '<div class="infobox">🖨 ' + fullLabel(state.date) + ' 정산서 · ' + st.n + '건 · 총 <b>' + won(st.total) + '</b></div>'
      + '<div style="overflow:auto;max-height:46vh"><table class="excelbox"><tr><th>번호</th><th>틱톡</th><th>페북</th><th>금액</th></tr>'
      + rows.map(function (s) { return '<tr><td>' + esc(s.no) + '</td><td>' + esc(s.tt) + '</td><td>' + esc(s.fb) + '</td><td>' + money(amtOf(s)) + '</td></tr>'; }).join('')
      + '</table></div><button class="bigbtn" data-act="copytsv" data-kind="a4">📋 표 복사</button>';
    openSheet('🖨 A4 · ' + mdLabel(state.date), body);
    state._a4tsv = tsv;
  }
  function openPackTable() {
    var st = dayStats(state.date);
    var gs = sortPack(st.groups);
    var lines = ['📋 ' + mdLabel(state.date) + ' 포장표 (' + gs.length + '명 · ' + st.n + '개)'];
    var body = '<div class="infobox">📋 ' + fullLabel(state.date) + ' · 포장 ' + gs.length + '명 · 상품 ' + st.n + '개</div>';
    gs.forEach(function (g) {
      lines.push((g.packed ? '[✓] ' : '[ ] ') + (g.tt || '-') + ' / ' + (g.fb || '-') + ' · ' + g.items.length + '개 · ' + won(g.total));
      body += '<div class="row"><span>' + (g.packed ? '✅' : '⬜') + '</span><b>' + esc(g.tt || g.fb || '-') + '</b><span class="r">' + g.items.length + '개 · ' + won(g.total) + '</span></div>';
    });
    state._packtsv = lines.join('\n');
    body += '<button class="bigbtn" data-act="copytsv" data-kind="pack">📋 포장표 복사</button>';
    openSheet('📋 포장표 · ' + mdLabel(state.date), body, 'pillsheet');
  }
  function openExcelDay() {
    var st = dayStats(state.date);
    var rows = st.list.slice().sort(function (a, b) { return (Number(a.no) || 0) - (Number(b.no) || 0); });
    var tsv = ['번호\t틱톡\t페북\t셀러\t금액\t입금'].concat(rows.map(function (s) { return [s.no, s.tt, s.fb, sellerName(s.seller), amtOf(s), s.paid === 'paid' ? '입금완료' : '미입금'].join('\t'); })).join('\n');
    state._a4tsv = tsv;
    var body = '<div class="infobox">📄 ' + fullLabel(state.date) + ' · ' + st.n + '건 · 총 ' + won(st.total) + '</div><div style="overflow:auto;max-height:46vh"><table class="excelbox"><tr><th>번호</th><th>틱톡</th><th>페북</th><th>금액</th><th>입금</th></tr>'
      + rows.map(function (s) { return '<tr><td>' + esc(s.no) + '</td><td>' + esc(s.tt) + '</td><td>' + esc(s.fb) + '</td><td>' + money(amtOf(s)) + '</td><td>' + (s.paid === 'paid' ? '완료' : '미입금') + '</td></tr>'; }).join('') + '</table></div><button class="bigbtn" data-act="copytsv" data-kind="a4">📋 엑셀 표 복사</button>';
    openSheet('📄 오늘 엑셀 · ' + mdLabel(state.date), body);
  }
  function openExcelT3() {
    var its = D.items.filter(function (x) { return isoDateOf(x.addedAt) === state.date; }).sort(function (a, b) { return String(a.addedAt || '').localeCompare(String(b.addedAt || '')); });
    if (!its.length) { openSheet('🤖 AI 엑셀 만들기', '<div class="rec-empty">' + mdLabel(state.date) + ' 보드에 추가된 주소가 없어요</div><div class="infobox">3번 택배입력에서 주소를 추가하면 오늘 송장 엑셀을 만들 수 있어요.</div>'); return; }
    var tsv = ['번호\t받는사람\t전화\t주소\t페이스북'].concat(its.map(function (x, i) { return [i + 1, x.name || '', x.phone || '', x.address || '', x.fb || ''].join('\t'); })).join('\n');
    state._a4tsv = tsv;
    var body = '<div class="infobox">🤖 테스트 사본 미리보기 · 오늘 추가 ' + its.length + '명 (실서비스 CJ 32열 엑셀 대신 표만 보여줘요)</div><div style="overflow:auto;max-height:46vh"><table class="excelbox"><tr><th>#</th><th>받는사람</th><th>전화</th><th>주소</th><th>페이스북</th></tr>'
      + its.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc(x.name || '-') + '</td><td>' + esc(x.phone || '-') + '</td><td>' + esc(x.address || '-') + '</td><td>' + esc(x.fb || '-') + '</td></tr>'; }).join('') + '</table></div><button class="bigbtn" data-act="copytsv" data-kind="a4">📋 엑셀 표 복사</button>';
    openSheet('🤖 AI 엑셀 만들기', body);
  }
  function openSellerBoard() {
    var ym = pad2(state.calMonth.y) + '-' + pad2(state.calMonth.m);
    var mSales = D.sales.filter(function (s) { return !s.canceled && String(s.date || '').slice(0, 7) === ym; });
    var sl = sellerList();
    var agg = {}; sl.forEach(function (x) { agg[x.id] = { n: 0, sum: 0 }; });
    mSales.forEach(function (s) { var id = s.seller || 's1'; if (!agg[id]) agg[id] = { n: 0, sum: 0 }; agg[id].n++; agg[id].sum += amtOf(s); });
    var mTotal = mSales.reduce(function (a, s) { return a + amtOf(s); }, 0);
    var body = '<div class="infobox">📋 ' + state.calMonth.y + '년 ' + state.calMonth.m + '월 셀러 정산 (테스트 사본) · 전체 ' + won(mTotal) + '</div>';
    Object.keys(agg).forEach(function (id) {
      var a = agg[id]; var r = (sl.find(function (x) { return x.id === id; }) || {}).rate || 100;
      body += '<div class="kv"><span>👤 ' + esc(sellerName(id)) + ' (' + a.n + '건 · ' + (mTotal ? Math.round(a.sum / mTotal * 1000) / 10 : 0) + '%)</span><b>' + won(a.sum) + ' · 정산 ' + won(Math.round(a.sum * r / 100)) + '</b></div>';
    });
    body += '<div class="infobox">수수료율은 판매 입력의 셀러 설정(기본 100%)을 그대로 써요.</div>';
    openSheet('📋 셀러 정산 보드', body);
  }
  function openSellerPlus() {
    var s = D.kv.sb_sellers || {};
    var body = '<div class="infobox">셀러 이름을 바꾸거나 새 셀러를 추가해요 (테스트 사본에만 저장)</div>';
    sellerList().forEach(function (x) {
      body += '<div class="fld"><label>' + x.id + ' 이름</label><div class="inbox"><span>👤</span><input data-seller-name="' + x.id + '" value="' + esc(x.name) + '"></div></div>';
    });
    body += '<div class="fld"><label>새 셀러 추가</label><div class="inbox"><span>＋</span><input id="newSeller" placeholder="새 셀러 이름"></div></div>';
    body += '<button class="bigbtn" data-act="sellersave">저장</button>';
    openSheet('셀러 추가 · 삭제', body);
  }
  function saveSellers() {
    var s = D.kv.sb_sellers || {};
    sellerList().forEach(function (x) {
      var inp = document.querySelector('[data-seller-name="' + x.id + '"]');
      if (inp) { var v = String(inp.value || '').trim(); if (v) s[x.id + 'Name'] = v; }
    });
    var ns = $('#newSeller'); var nv = ns ? String(ns.value || '').trim() : '';
    if (nv) {
      if (!s.s3Del && s.s3Name && s.s3Name !== '셀러3') { s.s4Name = nv; s.s4Rate = 100; } else { s.s3Name = nv; s.s3Del = false; s.s3Rate = s.s3Rate || 100; }
    }
    D.kv.sb_sellers = s; save('kv');
    closeModal(); toast('셀러 저장됨'); render();
  }

  /* ── 15. 렌더 ─────────────────────────────────────────────── */
  function render() {
    var prevView = state._rendered;
    var sy = window.scrollY;
    var activeId = document.activeElement && document.activeElement.id ? document.activeElement.id : '';
    var html = '';
    switch (state.view) {
      case 'hub': html = viewHub(); break;
      case 'tab1': html = viewTab1(); break;
      case 'tab2': html = viewTab2(); break;
      case 'tab3': html = viewTab3(); break;
      case 'tab4': html = viewTab4(); break;
      case 'tab5': html = viewTab5(); break;
      default: state.view = 'hub'; html = viewHub();
    }
    var screen = $('#screen');
    screen.innerHTML = '<div class="wrap' + (state.view === 'hub' ? ' hub' : '') + '">' + html + '</div>';
    state._rendered = state.view;
    if (prevView === state.view) window.scrollTo(0, sy); else window.scrollTo(0, 0);
    if (activeId) { var el = document.getElementById(activeId); if (el && el.focus) { try { el.focus(); } catch (e) {} } }
  }
  function go(v) { if (v === state.view) { render(); return; } location.hash = v; }
  function syncFromHash() {
    var h = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    var ok = ['hub', 'tab1', 'tab2', 'tab3', 'tab4', 'tab5'];
    state.view = ok.indexOf(h) >= 0 ? h : 'hub';
  }
  window.addEventListener('hashchange', function () { syncFromHash(); render(); });

  /* ── 16. 동작 ─────────────────────────────────────────────── */
  function onAct(act, el) {
    switch (act) {
      case 'go': closeModal(); go(el.getAttribute('data-v')); break;
      case 'sub1': state.sub1 = el.getAttribute('data-s'); render(); break;
      case 'sub1go': closeModal(); state.sub1 = el.getAttribute('data-s'); go('tab1'); break;
      case 'tab5stay': break;
      case 'lang': SET.lang = el.getAttribute('data-l'); L = SET.lang; saveSettings(); render(); break;
      case 'yday': setDate(shiftDate(state.date, -1)); render(); break;
      case 'today': setDate(TODAY); render(); break;
      case 'cal': openDateSheet(); break;
      case 'pickdate': setDate(el.getAttribute('data-d')); closeModal(); render(); break;
      case 'shprev': state.sheetCal.m--; if (state.sheetCal.m < 1) { state.sheetCal.m = 12; state.sheetCal.y--; } openSheet('📅 날짜 선택', dateSheetBody()); break;
      case 'shnext': state.sheetCal.m++; if (state.sheetCal.m > 12) { state.sheetCal.m = 1; state.sheetCal.y++; } openSheet('📅 날짜 선택', dateSheetBody()); break;
      case 'settings': openSettings(); break;
      case 'closemodal': closeModal(); break;
      case 'ovclose': break;
      case 'lockbtn':
        if (SET.owner) { SET.owner = false; saveSettings(); toast('🔒 직원 모드로 잠갔어요'); render(); }
        else openPin('owner');
        break;
      case 'pin': openPin(el.getAttribute('data-for') || 'owner'); break;
      case 'pinauth': pinAuth(); break;
      case 'resetseed':
        if (!state.resetArmed) { state.resetArmed = true; openSettings(); }
        else resetSeed();
        break;
      case 'seller': state.form.seller = el.getAttribute('data-sid'); render(); break;
      case 'sellerplus': openSellerPlus(); break;
      case 'sellersave': saveSellers(); break;
      case 'addsale': addSale(); break;
      case 'edit': state.edit = { id: el.getAttribute('data-id'), f: el.getAttribute('data-f') }; state.confirmDel = ''; render(); setTimeout(function () { var i = $('#editInput'); if (i) { try { i.focus(); i.select(); } catch (e) {} } }, 20); break;
      case 'sellerswap': {
        var sw = D.sales.find(function (x) { return x.id === el.getAttribute('data-id'); });
        if (sw) { var ls = sellerList(); var ix = ls.findIndex(function (x) { return x.id === sw.seller; }); sw.seller = ls[(ix + 1) % ls.length].id; save('sales'); render(); }
        break;
      }
      case 'delsale': {
        var id = el.getAttribute('data-id');
        if (state.confirmDel !== id) { state.confirmDel = id; render(); toast('한 번 더 누르면 삭제돼요'); break; }
        var ix2 = D.sales.findIndex(function (x) { return x.id === id; });
        if (ix2 >= 0) { D.sales.splice(ix2, 1); save('sales'); }
        state.confirmDel = ''; toast('삭제됨 (테스트 사본)'); render(); break;
      }
      case 'reclimit': state.recLimit += 10; render(); break;
      case 'a4': openA4(); break;
      case 'packtable': openPackTable(); break;
      case 'excelday': openExcelDay(); break;
      case 'copytsv': if (copyText(state._a4tsv || state._packtsv || '')) toast('📋 복사됐어요'); else toast('복사가 안 됐어요 — 길게 눌러 복사해 주세요'); closeModal(); break;
      case 'pk': { var g = findGroup(el.getAttribute('data-k')); if (g) { setGroupPacked(g, !g.packed); toast(!g.packed ? '📦 포장완료' : '포장 해제'); render(); } break; }
      case 'pay': { var g2 = findGroup(el.getAttribute('data-k')); if (g2) { setGroupPaid(g2, !g2.paid); toast(!g2.paid ? '✅ 입금완료' : '⚠️ 입금확인필요로 되돌림'); render(); } break; }
      case 'ship': { var g3 = findGroup(el.getAttribute('data-k')); if (g3) { setGroupShip(g3, !g3.ship); toast(!g3.ship ? '🚚 발송요청' : '발송요청 해제'); render(); } break; }
      case 'cpfb': { var g4 = findGroup(el.getAttribute('data-k')); if (g4) { if (copyText(g4.fb || '')) toast('📋 페이스북 아이디 복사됨'); else toast('복사가 안 됐어요'); } break; }
      case 'cpsettle': { var g5 = findGroup(el.getAttribute('data-k')); if (g5) { if (copyText(fbSettleMsg(g5))) toast('💬 정산서 복사됨 (태국어)'); else toast('복사가 안 됐어요'); } break; }
      case 'cinfo': openInfoSheet(el.getAttribute('data-k')); break;
      case 'cap': state.t3.cap = !state.t3.cap; render(); break;
      case 'addparcel': addParcel(); break;
      case 'shipdone': { var n = D.items.filter(function (x) { return isoDateOf(x.addedAt) === state.date; }).length; D.dkv.t3done[state.date] = Date.now(); save('dkv'); toast('✅ 오늘 송장 ' + n + '건 등록 완료로 표시했어요 (테스트 사본)'); render(); break; }
      case 'excel': openExcelT3(); break;
      case 'csf': state.csFilter = el.getAttribute('data-t'); render(); break;
      case 'csdone': { var cid = el.getAttribute('data-id'); var c = D.cs.find(function (x) { return x.id === cid; }); if (c) { var cur = csDone(c); D.dkv.csdone[cid] = cur ? 0 : Date.now(); save('dkv'); var inSheet = !!$('#modalRoot').innerHTML; render(); if (inSheet) openCsArchive(); } break; }
      case 'csarch': openCsArchive(); break;
      case 'hubpill': openHubPill(el.getAttribute('data-p')); break;
      case 'calprev': state.calMonth.m--; if (state.calMonth.m < 1) { state.calMonth.m = 12; state.calMonth.y--; } render(); break;
      case 'calnext': state.calMonth.m++; if (state.calMonth.m > 12) { state.calMonth.m = 1; state.calMonth.y++; } render(); break;
      case 'calpick': calPick(el.getAttribute('data-d')); break;
      case 'sellerboard': openSellerBoard(); break;
    }
  }
  function calPick(ds) {
    if (state.rangeA && !state.rangeB && ds !== state.rangeA) {
      state.rangeB = ds;
      if (state.rangeB < state.rangeA) { var t0 = state.rangeA; state.rangeA = state.rangeB; state.rangeB = t0; }
    } else {
      state.rangeA = ds; state.rangeB = null; setDate(ds); state.rangeA = ds;
    }
    render();
  }
  function openCsArchive() {
    var arch = D.cs.filter(function (c) { return isoDateOf(c.csAt) < state.date || csDone(c); }).sort(function (a, b) { return String(b.csAt || '').localeCompare(String(a.csAt || '')); });
    var body = arch.length ? arch.map(csItemHTML).join('') : '<div class="rec-empty">지난 CS가 없어요</div>';
    openSheet('📁 지난 CS 보관함 (' + arch.length + ')', body);
  }
  function addSale() {
    var f = state.form;
    var no = String(f.no || '').trim(); var tt = String(f.tt || '').trim(); var fb = String(f.fb || '').trim(); var rawAmt = String(f.amt || '').trim();
    var m = rawAmt.match(/^(\d+)\s*=\s*(.+)$/);
    if (m) { if (!no) no = m[1]; rawAmt = m[2]; }
    var amt = parseAmt(rawAmt);
    if (amt === null) { toast('가격을 숫자로 입력해 주세요 (예: 8=8,000)'); return; }
    if (!tt && !fb) { toast('틱톡이나 페이스북 아이디를 넣어 주세요'); return; }
    if (!no) no = String(nextSaleNo(state.date));
    var s = { id: 's_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), seller: f.seller || 's1', paid: 'unpaid', no: no, tt: tt, fb: fb, amount: amt, date: state.date, refundAmount: 0, editedAt: '' };
    D.sales.push(s); save('sales');
    state.form.tt = ''; state.form.fb = ''; state.form.amt = ''; state.form.no = '';
    toast('＋ 등록 · #' + no + ' ' + (tt || fb) + ' ' + won(amt));
    render();
  }
  function commitEdit(inp) {
    var id = inp.getAttribute('data-id'), f = inp.getAttribute('data-f'), v = inp.value;
    var s = D.sales.find(function (x) { return x.id === id; });
    if (!s) { state.edit = null; return; }
    if (f === 'no') s.no = String(v).trim();
    else if (f === 'tt') s.tt = String(v).trim();
    else if (f === 'fb') s.fb = String(v).trim();
    else if (f === 'amt') { var a = parseAmt(v); if (a === null) { toast('가격을 숫자로 입력해 주세요'); render(); return; } s.amount = a; }
    s.editedAt = nowIso();
    save('sales'); state.edit = null; render();
  }
  function applyLang() { L = SET.lang || 'ko'; }

  /* ── 17. 이벤트 ───────────────────────────────────────────── */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    if (el.classList.contains('ov')) { if (e.target === el) closeModal(); return; }
    if (e.target.closest('.sheet') && !e.target.closest('button')) return;
    e.preventDefault();
    onAct(el.getAttribute('data-act'), el);
  });
  document.addEventListener('input', function (e) {
    var el = e.target; if (!el || !el.id) return;
    var id = el.id;
    if (id === 'v2No') state.form.no = el.value;
    else if (id === 'v2Tt') state.form.tt = el.value;
    else if (id === 'v2Fb') state.form.fb = el.value;
    else if (id === 'v2Amt') state.form.amt = el.value;
    else if (id === 't3fb') state.t3.fb = el.value;
    else if (id === 't3text') state.t3.text = el.value;
    else if (id === 'packQ') {
      state.q = el.value;
      var d = state.date, gs = filterQ(dayStats(d).groups);
      var list = $('#packList'); if (list) list.innerHTML = packListHTML(gs);
    }
  });
  document.addEventListener('change', function (e) {
    var el = e.target; if (!el) return;
    if (el.id === 'v2AutoNo') { state.form.autoNo = !!el.checked; if (el.checked) state.form.no = ''; render(); return; }
    if (el.id === 'calSel') { state.calSel = el.value; render(); return; }
    if (el.getAttribute && el.getAttribute('data-edit') === '1') { commitEdit(el); return; }
  });
  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (el && el.id === 'editInput' && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); el.blur(); }
    if (el && el.id === 'pinIn' && e.key === 'Enter') { e.preventDefault(); pinAuth(); }
    if (el && el.id === 't3text' && e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); addParcel(); }
  });
  document.addEventListener('focusout', function (e) {
    var el = e.target;
    if (el && el.getAttribute && el.getAttribute('data-edit') === '1' && state.edit) commitEdit(el);
  });

  /* ── 18. 시작 ─────────────────────────────────────────────── */
  applyLang();
  syncFromHash();
  render();
  window.__DUT_READY__ = true;
})();
