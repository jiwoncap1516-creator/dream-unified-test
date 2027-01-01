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
    lsSetRaw('aiq', seedAiq());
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
    D.aiq = lsGetRaw('aiq');
    if (!D.aiq) { D.aiq = seedAiq(); lsSetRaw('aiq', D.aiq); }
  }
  function save(key) { lsSetRaw(key, D[key]); PKC = null; }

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
    c1q: '',
    aiFilter: 'all',
    v45Open: false,
    sel: {},
    editCust: '',
    form: { no: '', tt: '', fb: '', amt: '', autoNo: true, seller: 's1' },
    edit: null,
    csFilter: 'all',
    csArch: false,
    csQ: '',
    calMonth: { y: parts(TODAY).y, m: parts(TODAY).m },
    sheetCal: { y: parts(TODAY).y, m: parts(TODAY).m },
    rangeA: null,
    rangeB: null,
    calSel: 'all',
    t3: { fb: '', text: '', cap: false },
    t3q: '',
    pkDay: {},
    zoom: null,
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
    state.aiFilter = 'all'; state.v45Open = false; state.sel = {};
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
    cust: ['정산서', 'ใบสรุปยอด', 'Settlement'],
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
    packlist: ['정산서', 'ใบสรุปยอด', 'Statement'],
    /* ── 1번 고객표 = 발송 화면 (실제 dream-sales 발송 화면과 같은 문구) ── */
    snd_selall: ['모두선택', 'เลือกทั้งหมด', 'Select all'],
    snd_bulkpre: ['🤖 선택 ', '🤖 เลือก ', '🤖 Send '],
    snd_bulkunit: ['명', ' คน', ''],
    snd_bulkpost: [' 일괄 AI 대행발송', ' ส่งด้วย AI ทั้งหมด', ' selected via AI'],
    snd_search: ['이름 · 틱톡 · 페이스북 · 번호 검색', 'ค้นหาชื่อ · TikTok · Facebook · รหัสสินค้า', 'Name · TikTok · Facebook · item no.'],
    snd_chip_all: ['전체', 'ทั้งหมด', 'All'],
    snd_chip_sent: ['✅ 발송완료', '✅ ส่งแล้ว', '✅ Sent'],
    snd_chip_failed: ['⚠ 발송실패', '⚠ ส่งไม่สำเร็จ', '⚠ Failed'],
    snd_chip_queued: ['⏳ 발송대기', '⏳ รอส่ง', '⏳ Queued'],
    snd_sum_aria: ['AI 발송 결과 요약', 'สรุปผลการส่งด้วย AI', 'AI send result summary'],
    snd_unsent_n: ['⚠️ 미전송 {n}명', '⚠️ ยังไม่ส่ง {n} คน', '⚠️ Not sent {n}'],
    snd_unsent_sub: ['맨 위에 모아 둠', 'รวมไว้ด้านบน', 'Moved to top'],
    snd_sent_n: ['✅ 발송 완료 {n}명', '✅ ส่งแล้ว {n} คน', '✅ Sent {n}'],
    snd_sent_sub: ['접어 둠', 'พับเก็บไว้', 'Collapsed'],
    snd_sentbar: ['✅ 발송 완료 ({n}명)', '✅ ส่งแล้ว ({n} คน)', '✅ Sent ({n})'],
    snd_open: ['펼치기 ▾', 'กางออก ▾', 'Expand ▾'],
    snd_close: ['접기 ▴', 'พับเก็บ ▴', 'Collapse ▴'],
    snd_badge_fail: ['발송 실패', 'ส่งไม่สำเร็จ', 'Send failed'],
    snd_badge_cand: ['후보 선택 필요', 'ต้องเลือกห้องแชท', 'Pick a chat'],
    snd_r_noroom: ['방 못 찾음', 'ไม่พบห้องแชท', 'Chat not found'],
    snd_r_noroom_desc: ['페북 채널에서 방을 찾지 못했어요', 'ไม่พบห้องแชทในช่อง Facebook', 'Could not find the chat in Facebook'],
    snd_r_limit: ['24시간 제한', 'จำกัด 24 ชั่วโมง', '24h limit'],
    snd_r_limit_desc: ['페북 메시지 제한에 걸려 있어요', 'ติดข้อจำกัดการส่งข้อความของ Facebook', 'Facebook message limit is active'],
    snd_r_left: ['방 나감', 'ออกจากห้องแล้ว', 'Left the chat'],
    snd_r_left_desc: ['손님이 채팅방을 나갔어요', 'ลูกค้าออกจากห้องแชทแล้ว', 'The customer left the chat'],
    snd_r_cand_n: ['동명이인 {n}명', 'ชื่อซ้ำ {n} คน', 'Same name {n}'],
    snd_r_cand_desc: ['같은 이름 방 {n}개 중에서 골라 주세요', 'เลือกจากห้องที่ชื่อเหมือนกัน {n} ห้อง', 'Pick one of the {n} same-name chats'],
    snd_r_fail: ['발송 실패', 'ส่งไม่สำเร็จ', 'Send failed'],
    snd_r_fail_desc: ['AI가 정산서를 보내지 못했어요', 'AI ส่งใบสรุปไม่สำเร็จ', 'AI could not send the summary'],
    snd_resend: ['🔄 다시 보내기', '🔄 ส่งอีกครั้ง', '🔄 Send again'],
    snd_pick: ['후보 선택', 'เลือกห้อง', 'Pick chat'],
    snd_copy: ['📋 페북복사', '📋 คัดลอกส่ง FB', '📋 Copy FB'],
    snd_copy_done: ['📋 페북 복사 완료 — 메신저에 붙여넣기 하세요', '📋 คัดลอกสำหรับ Facebook แล้ว — วางใน Messenger ได้เลย', '📋 Copied for Facebook — paste in Messenger'],
    snd_hint: ['위 {u}명만 먼저 처리하면 나머지 {s}명은 이미 발송 완료예요', 'จัดการ {u} คนด้านบนก่อน อีก {s} คนส่งแล้ว', 'Handle the top {u} first — the other {s} are already sent'],
    snd_hint_only: ['위 {u}명만 먼저 처리하면 돼요', 'จัดการ {u} คนด้านบนก่อนก็พอ', 'Just handle the top {u} first'],
    snd_tt: ['틱톡', 'ติ๊กต็อก', 'TikTok'],
    snd_fb: ['페이스북', 'เฟซบุ๊ก', 'Facebook'],
    snd_cnt_pre: ['총', 'ทั้งหมด ', ''],
    snd_cnt_unit: ['개', ' ชิ้น', ' items'],
    snd_edit: ['수정', 'แก้ไข', 'Edit'],
    snd_ship: ['택배비', 'ค่าจัดส่ง', 'Shipping'],
    snd_zero: ['⚠️ 가격 확인', '⚠️ ตรวจราคา', '⚠️ Check price'],
    snd_sel_aria: ['선택', 'เลือก', 'Select'],
    snd_foot: ['{n}명 보임', 'แสดง {n} คน', '{n} shown'],
    snd_empty: ['이 날짜에는 판매가 없어요', 'ไม่มีรายการขายในวันนี้', 'No sales this date'],
    snd_shown0: ['조건에 맞는 손님이 없어요', 'ไม่มีลูกค้าที่ตรงกัน', 'No matching customers'],
    snd_no_sel: ['선택된 고객이 없어요', 'ยังไม่ได้เลือก', 'No customer selected'],
    snd_q_toast: ['⏳ AI 대행발송 대기열에 넣었어요 (테스트 사본)', '⏳ ใส่คิวส่งด้วย AI แล้ว (ฉบับทดสอบ)', '⏳ Added to the AI send queue (test copy)'],
    snd_bulk_toast: ['⏳ {n}명 AI 대행발송 대기열에 넣었어요 (테스트 사본)', '⏳ ใส่คิวส่งด้วย AI {n} คนแล้ว (ฉบับทดสอบ)', '⏳ Added {n} to the AI send queue (test copy)'],
    snd_pick_ttl: ['어느 방으로 보낼까요?', 'จะส่งเข้าห้องไหน?', 'Which chat should we send to?'],
    snd_pick_sub: ['{name} · 같은 이름 방 {n}개', '{name} · ห้องชื่อซ้ำ {n} ห้อง', '{name} · {n} same-name chats']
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
  function sellerList() { return rvSellerList(); }
  function sellerName(id) {
    var s = rvSellersObj();
    var n = s[(id || 's1') + 'Name'];
    if (n) return rvShortName(n);
    return (id === 's2') ? 'mini' : '드림';
  }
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
    /* 2026-12-31: 아래 3개 알약(킵·발송요청·보관함)과 중복 합계 카드 제거 — 날짜 헤더 + 1~5 카드만 */
    var d = state.date, st = dayStats(d);
    var csN = csOnDay(d).filter(function (c) { return !csDone(c); }).length;
    var html = headerHTML() + calbarHTML();
    html += '<nav class="menu" aria-label="1~5 메뉴">';
    html += hubCard(1, ICONS[1], t('hub1'), tf('hub1s', st.n), st.n + t('itemsN'));
    html += hubCard(2, ICONS[2], t('hub2'), tf('hub2s', st.cust), st.cust + t('pplN'));
    html += hubCard(3, ICONS[3], t('hub3'), t('hub3s'), '');
    html += hubCard(4, ICONS[4], t('hub4'), tf('hub4s', csN), csN + t('itemsN'));
    html += '<button class="mcard" data-act="go" data-v="tab5"><span class="mnum">5</span><span class="mtx"><span class="mt1"><span class="em">' + ICONS[5] + '</span><b>' + t('hub5') + '</b></span><span class="mt2">' + t('hub5s') + '</span></span>' + (SET.owner ? '<span class="mlock open">🔓 ' + t('owner') + '</span>' : '<span class="mlock">🔒 ' + t('owner') + '</span>') + '<span class="mgo">›</span></button>';
    html += '</nav>';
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
    html += '<div class="titlebar" style="min-height:24px"><span class="staff' + (SET.owner ? ' own' : '') + '">' + t(SET.owner ? 'owner' : 'staff') + '</span><span class="muted" style="font-size:11.5px;font-weight:900">1. 드림정산</span><span class="testchip" style="margin-left:auto">🧪 테스트 사본</span></div>';
    if (SET.owner) {
      html += '<div class="modebar"><div class="mtxt">🔓 <b>사장님 모드</b> — 매출 · 셀러 실적까지 보여요</div><button class="obtn" data-act="lockbtn">🔒 잠금</button></div>';
    } else {
      html += '<div class="modebar"><div class="mtxt">🔒 <b>직원 모드</b> — 정산서 · 최근 내역 · 실시간 매출을 볼 수 있어요<small>셀러 정산 · 매출 탭은 사장님만</small></div><button class="obtn" data-act="pin" data-for="owner">🔑 사장님</button></div>';
    }
    html += '<div class="seg"><button class="segb' + (state.sub1 === 'summary' ? ' on' : '') + '" data-act="sub1" data-s="summary">📊 ' + esc(t('sum')) + '</button><button class="segb' + (state.sub1 === 'cust' ? ' on' : '') + '" data-act="sub1" data-s="cust">📋 ' + esc(t('cust')) + '</button></div>';
    html += calbarHTML();
    html += state.sub1 === 'summary' ? tab1Summary(st) : tab1Cust(st);
    html += '<div style="height:68px"></div><div class="botbar has-fix"><button class="bb-main" data-act="a4">🖨 ' + t('a4') + '</button></div>';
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
    var html = '<section class="v2card"><div class="ch"><span>🧾 최근 내역</span><span class="r" style="margin-left:auto">' + list.length + '건</span></div>';
    html += '<div class="rec-hint">✏️ 칸을 누르면 바로 고쳐져요 · ✕ 두 번 누르면 삭제</div>';
    if (!list.length) { html += '<div class="rec-empty">이 날짜에는 판매가 없어요</div></section>'; return html; }
    /* 2027-01-01 지원님 지시: 더보기 없이 그날 판매 전부를 스크롤 상자에 담는다 (원본 dream-sales 엑셀형 그대로) */
    html += '<div class="rec-scroll" id="recScroll"><div class="rec"><div class="rec-head"><span style="text-align:center">번호</span><span>틱톡</span><span>페북</span><span style="text-align:center">셀러</span><span style="text-align:right">가격</span><span></span></div>';
    list.forEach(function (s) {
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
    html += '</div></div>';
    html += '</section>';
    return html;
  }
  /* ── 9b. 1번 고객표 = 발송 화면 (2026-12-31 지원님 지시)
     · 실제 dream-sales 고객 분류표의 발송 화면 구조 그대로 (민트-화이트 톤)
     · 상단 툴바(모두선택 · 선택 N명 일괄 AI 대행발송 · 검색) → 발송 상태 칩
     · 미전송(발송실패) 카드 맨 위 → ✅ 발송 완료 접힘 바 → 나머지 카드
     · 분류 칩(분류 전·미입금·보류·킵)과 카드의 미입금/보류·킵 배지는 두지 않는다 */
  function squash(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s\-_.·,:;'"!?()[\]\/]+/g, ''); }
  function normKey(k) { return String(k || '').trim().toLowerCase(); }
  function seedAiq() {
    var m = {};
    (SEED.aiSend || []).forEach(function (e) { if (e && e.key) m[normKey(e.key)] = e; });
    return m;
  }
  function groupSig(g) { return g.items.map(function (x) { return String(x.id || '') + ':' + String(x.no || '') + ':' + amtOf(x); }).join('|'); }
  function aiNormStatus(st) { return st === 'sent' ? 'sent' : (st === 'failed' ? 'failed' : 'queued'); }
  function aiEntryOf(g) {
    if (!g) return null;
    if (g.aiq) return g.aiq;
    var e = (D.aiq || {})[normKey(g.key)];
    if (!e) return null;
    if (e.sig && e.sig !== groupSig(g)) return null;   /* 정산 내용이 바뀌면 지난 발송 상태는 숨김 */
    return e;
  }
  function aiStatusOf(g) { var e = aiEntryOf(g); return e ? aiNormStatus(e.status) : ''; }

  /* 장부에 없는 AI 대행발송 기록(발송실패·발송대기)은 그 기록으로 카드를 만든다 (실제 앱의 취소 손님 카드와 같은 자리) */
  function aiPhantomGroups(gs) {
    var have = {};
    gs.forEach(function (g) { have[normKey(g.key)] = 1; });
    var out = [];
    Object.keys(D.aiq || {}).forEach(function (k) {
      var e = D.aiq[k];
      if (!e || String(e.date || '') !== state.date) return;
      if (have[k]) return;
      if (aiNormStatus(e.status) === 'sent') return;
      var its = (e.items || []).map(function (x, i) {
        return { id: x.id || ('ai_' + i), no: x.no || '', amount: Number(x.amount || 0), refundAmount: Number(x.refundAmount || 0), tt: e.tt || '', fb: e.fb || '' };
      });
      var sum = its.reduce(function (a, x) { return a + amtOf(x); }, 0);
      if (!its.length) sum = Number(e.subtotal || 0);
      var ship = (e.shipFee != null) ? Number(e.shipFee) : (sum >= 100000 ? 0 : 5000);
      out.push({ key: e.key, fb: e.fb || '-', tt: e.tt || '-', items: its, sum: sum, shipFee: ship, total: (e.total != null ? Number(e.total) : sum + ship), phantom: true, aiq: e, minNo: 9000 });
    });
    return out;
  }
  function sndCandsOf(e) {
    var out = [];
    function add(c) {
      if (c == null) return;
      if (typeof c === 'object') c = c.name || c.room || c.title || c.id || '';
      c = String(c).trim(); if (c && out.indexOf(c) === -1) out.push(c);
    }
    if (e) {
      if (Object.prototype.toString.call(e.cand) === '[object Array]') e.cand.forEach(add);
      if (!out.length && Object.prototype.toString.call(e.candidates) === '[object Array]') e.candidates.forEach(add);
    }
    return out;
  }
  function sndReasonOf(e, kind, cand) {
    if (kind === 'cand') { var n = String(cand.length); return { chip: t('snd_r_cand_n').replace('{n}', n), desc: t('snd_r_cand_desc').replace('{n}', n) }; }
    var fr = String((e && e.failReason) || '').trim();
    if (/24\s*시간|24\s*h|24\s*hour|limit|제한|차단|blocked|rate/i.test(fr)) return { chip: t('snd_r_limit'), desc: t('snd_r_limit_desc') };
    if (/나감|나갔|left/i.test(fr)) return { chip: t('snd_r_left'), desc: t('snd_r_left_desc') };
    if (/방|대화방|채널|room|chat/i.test(fr) && /없|못|찾|not|no\s/i.test(fr)) return { chip: t('snd_r_noroom'), desc: t('snd_r_noroom_desc') };
    if (fr) return { chip: fr.length > 14 ? fr.slice(0, 13) + '…' : fr, desc: fr };
    return { chip: t('snd_r_fail'), desc: t('snd_r_fail_desc') };
  }
  function sndHay(g) {
    var parts = [g.fb, g.tt];
    g.items.forEach(function (x) { if (x.no != null && x.no !== '') parts.push(String(x.no)); });
    return squash(parts.join(' '));
  }
  function sndState() {
    var sq = squash(state.c1q || '');
    var base = groupsOn(state.date).slice().sort(function (a, b) { return a.minNo - b.minNo; });
    base = base.concat(aiPhantomGroups(base));
    var cnt = { all: base.length, sent: 0, failed: 0, queued: 0 };
    base.forEach(function (g) { var s = aiStatusOf(g); if (s) cnt[s]++; });
    var qf = sq ? base.filter(function (g) { return sndHay(g).indexOf(sq) >= 0; }) : base;
    var shown = qf.filter(function (g) { return state.aiFilter === 'all' || aiStatusOf(g) === state.aiFilter; });
    var unsent = [], sent = [], rest = [];
    shown.forEach(function (g) { var s = aiStatusOf(g); if (s === 'failed') unsent.push(g); else if (s === 'sent') sent.push(g); else rest.push(g); });
    var active = unsent.length > 0;
    var selable = shown.filter(function (g) {
      if (!active) return true;
      var s = aiStatusOf(g);
      if (s === 'failed') return false;
      if (s === 'sent' && !state.v45Open) return false;
      return true;
    });
    /* 요약 박스 숫자 — 상태 필터와 무관하게 검색어 기준 전체 건수 (미전송으로 걸러도 28명 그대로) */
    var qfUnsent = 0, qfSent = 0;
    qf.forEach(function (g) { var s = aiStatusOf(g); if (s === 'failed') qfUnsent++; else if (s === 'sent') qfSent++; });
    return { base: base, shown: shown, unsent: unsent, sent: sent, rest: rest, active: active, selable: selable, cnt: cnt, qfUnsent: qfUnsent, qfSent: qfSent };
  }
  function sndAllGroups() {
    var gs = groupsOn(state.date).slice().sort(function (a, b) { return a.minNo - b.minNo; });
    return gs.concat(aiPhantomGroups(gs));
  }
  function findCustGroup(key) {
    var l = sndAllGroups();
    for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i];
    return null;
  }
  function sndFailCard(g) {
    var e = aiEntryOf(g) || {};
    var cand = sndCandsOf(e);
    var kind = cand.length ? 'cand' : 'fail';
    var rs = sndReasonOf(e, kind, cand);
    var nm = (g.fb && g.fb !== '-') ? g.fb : (g.tt || '-');
    return '<article class="snd-fail ' + kind + '" data-key="' + esc(g.key) + '" data-v45="' + kind + '">'
      + '<div class="snd-fail-top"><span class="snd-fail-name">' + esc(nm) + '</span>'
      + '<span class="snd-fail-badge">' + esc(t(kind === 'cand' ? 'snd_badge_cand' : 'snd_badge_fail')) + '</span>'
      + '<span class="snd-fail-amt">' + money(g.total) + '<small>원</small></span></div>'
      + '<div class="snd-fail-reason"><span class="snd-fail-chip">' + esc(rs.chip) + '</span><span class="snd-fail-desc">' + esc(rs.desc) + '</span></div>'
      + '<div class="snd-fail-acts"><button type="button" class="snd-btn-pri" data-act="sndretry" data-k="' + esc(g.key) + '">' + esc(t(kind === 'cand' ? 'snd_pick' : 'snd_resend')) + '</button>'
      + '<button type="button" class="snd-btn-copy" data-act="sndcopy" data-k="' + esc(g.key) + '">' + esc(t('snd_copy')) + '</button></div></article>';
  }
  function sndCard(g) {
    var k = esc(g.key);
    var selOn = !!state.sel[g.key];
    var ttVal = (g.tt && g.tt !== '-') ? String(g.tt).trim() : '';
    var fbVal = (g.fb && g.fb !== '-') ? String(g.fb).trim() : '';
    var html = '<article class="snd-card' + (selOn ? ' sel' : '') + '" data-key="' + k + '">';
    html += '<div class="snd-top"><input type="checkbox" class="snd-cbx" data-sel="' + k + '"' + (selOn ? ' checked' : '') + ' aria-label="' + esc(t('snd_sel_aria') + ' ' + (fbVal || ttVal)) + '">'
      + '<div class="snd-who"><span class="snd-idchip">' + esc(t('snd_tt')) + '</span><b class="snd-th">' + esc(ttVal || '-') + '</b></div>'
      + '<b class="snd-amt">' + money(g.total) + '<small>원</small></b></div>';
    html += '<div class="snd-id2"><span class="snd-idchip">' + esc(t('snd_fb')) + '</span><b class="snd-fb">' + esc(fbVal || '-') + '</b></div>';
    html += '<div class="snd-bd"><span class="snd-cnt"><small>' + esc(t('snd_cnt_pre')) + '</small> ' + g.items.length + esc(t('snd_cnt_unit')) + '</span>'
      + (g.phantom ? '' : '<button type="button" class="snd-edit" data-act="sndedit" data-k="' + k + '">' + esc(t('snd_edit')) + '</button>') + '</div>';
    html += '<div class="snd-receipt">';
    g.items.forEach(function (x) {
      var amtX = amtOf(x);
      html += '<div class="snd-it"><span class="snd-in">#' + esc(x.no || '-') + '</span>'
        + (amtX === 0 ? '<span class="snd-zero">' + esc(t('snd_zero')) + '</span>' : '')
        + '<b class="snd-iam">' + money(amtX) + '원</b></div>';
    });
    html += '<div class="snd-ship"><span>' + esc(t('snd_ship')) + '</span><b>' + money(g.shipFee) + '원</b></div>';
    html += '</div></article>';
    return html;
  }
  function sndMainHTML() {
    var S = sndState();
    if (!S.shown.length) return '<div class="rec-empty">' + (S.base.length ? esc(t('snd_shown0')) : esc(t('snd_empty'))) + '</div>';
    var html = '';
    if (S.active) {
      html += '<div class="snd-sum" role="group" aria-label="' + esc(t('snd_sum_aria')) + '">'
        + '<button type="button" class="snd-seg unsent' + (state.aiFilter === 'failed' ? ' on' : '') + '" data-act="sndsumunsent" aria-label="' + esc(t('snd_unsent_n').replace('{n}', S.qfUnsent)) + ' — ' + esc(t('snd_unsent_sub')) + '"><b>' + esc(t('snd_unsent_n').replace('{n}', S.qfUnsent)) + '</b><small>' + esc(t('snd_unsent_sub')) + '</small></button>'
        + '<button type="button" class="snd-seg sent' + ((state.v45Open && state.aiFilter === 'all') ? ' on' : '') + '" data-act="sndsumsent" aria-label="' + esc(t('snd_sent_n').replace('{n}', S.qfSent)) + ' — ' + esc(t('snd_sent_sub')) + '"><b>' + esc(t('snd_sent_n').replace('{n}', S.qfSent)) + '</b><small>' + esc(t('snd_sent_sub')) + '</small></button></div>';
      S.unsent.forEach(function (g) { html += sndFailCard(g); });
      if (S.sent.length) {
        html += '<button type="button" class="snd-sentbar" id="sndSentBar" data-act="sndv45" aria-expanded="' + (state.v45Open ? 'true' : 'false') + '"><span class="snd-sb-t">' + esc(t('snd_sentbar').replace('{n}', S.sent.length)) + '</span><span class="snd-sb-o">' + esc(t(state.v45Open ? 'snd_close' : 'snd_open')) + '</span></button>';
      }
      if (S.sent.length && state.v45Open) S.sent.forEach(function (g) { html += sndCard(g); });
      S.rest.forEach(function (g) { html += sndCard(g); });
      html += '<div class="snd-hint">' + esc(S.sent.length ? t('snd_hint').replace('{u}', S.unsent.length).replace('{s}', S.sent.length) : t('snd_hint_only').replace('{u}', S.unsent.length)) + '</div>';
    } else {
      S.shown.forEach(function (g) { html += sndCard(g); });
    }
    html += '<div class="snd-foot">' + esc(t('snd_foot').replace('{n}', S.shown.length)) + '</div>';
    return html;
  }
  function tab1Cust(st) {
    var S = sndState();
    var selN = S.selable.filter(function (g) { return !!state.sel[g.key]; }).length;
    var allOn = S.selable.length > 0 && selN === S.selable.length;
    var html = '<div class="snd-tool">'
      + '<div class="snd-r1"><label class="snd-all"><input type="checkbox" id="sndSelAll"' + (allOn ? ' checked' : '') + (S.selable.length ? '' : ' disabled') + '><span>' + esc(t('snd_selall')) + '</span></label>'
      + '<button type="button" class="snd-bulk' + (selN ? ' on' : '') + '" data-act="sndbulk"' + (selN ? '' : ' disabled') + '>' + esc(t('snd_bulkpre')) + '<b>' + selN + esc(t('snd_bulkunit')) + '</b>' + esc(t('snd_bulkpost')) + '</button></div>'
      + '<div class="snd-search"><span aria-hidden="true">🔍</span><input id="sndQ" type="search" autocomplete="off" enterkeyhint="search" value="' + esc(state.c1q || '') + '" placeholder="' + esc(t('snd_search')) + '" aria-label="' + esc(t('snd_search')) + '"></div>'
      + '</div>';
    html += '<div class="snd-chips">' + [['all', 'snd_chip_all', S.cnt.all], ['sent', 'snd_chip_sent', S.cnt.sent], ['failed', 'snd_chip_failed', S.cnt.failed], ['queued', 'snd_chip_queued', S.cnt.queued]].map(function (x) {
      return '<button type="button" class="snd-chip ' + x[0] + (state.aiFilter === x[0] ? ' on' : '') + '" data-act="sndaif" data-f="' + x[0] + '">' + esc(t(x[1])) + ' <b>' + x[2] + '</b></button>';
    }).join('') + '</div>';
    html += '<div id="sndMain">' + sndMainHTML() + '</div>';
    return html;
  }
  function sndRepaint() {
    var m = $('#sndMain'); if (!m) return;
    m.innerHTML = sndMainHTML();
    var S = sndState();
    var selN = S.selable.filter(function (g) { return !!state.sel[g.key]; }).length;
    var sa = $('#sndSelAll');
    if (sa) { sa.checked = S.selable.length > 0 && selN === S.selable.length; sa.disabled = !S.selable.length; }
    var bk = $('.snd-bulk');
    if (bk) { bk.disabled = !selN; bk.classList.toggle('on', selN > 0); var bb = bk.querySelector('b'); if (bb) bb.textContent = selN + t('snd_bulkunit'); }
  }

  /* ── 10. 화면: 2. 아침포장 — 드림택배 v45 그대로 ────────────────
     · 카드: 포장완료 체크 + 틱톡(맨 위 큰 글씨) + 합계 / 총 N개 + 페이스북(큰 글씨) + 🔍 · 📋 (오른쪽 고정)
             + ✅ 입금확인 + #번호·가격 줄 + v42/v44 도장(입금완료·발송/킵/바트 확인) + 하단 1줄(카뱅 확인·스샷 썸네일)
     · 🔍 또는 검색칸 → `검색 결과 N명 "..."` + ✕ 닫기 + 틱톡/페이스북 큰 이름 + 🧾 구매기록(날짜별) + 같은 AI 블록
     · 정산서 미리보기·복사 상자는 넣지 않는다(지원님 #64791) — 이 카드는 택배 볼 때만 쓴다.
     · Firestore에는 아무것도 쓰지 않는다(로컬 사본 dream_unified_test_v1_* 만). */
  var PK_SVG_BOX = '<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true"><rect x="5.5" y="13.5" width="25" height="16.5" rx="4.2" fill="#F4B266"/><rect x="5.5" y="13.5" width="25" height="5.4" rx="2.6" fill="#FF8468"/><rect x="15.6" y="13.5" width="4.8" height="16.5" fill="#FFF3DC" opacity=".92"/><circle cx="12.2" cy="23.4" r="1.5" fill="#7A4E22" opacity=".55"/><circle cx="23.8" cy="23.4" r="1.5" fill="#7A4E22" opacity=".55"/><path d="M15.1 24.7c1.7 1.9 4.1 1.9 5.8 0" stroke="#7A4E22" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".7"/><path d="M27.5 5.2l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#FFC94D"/></svg>';
  var PK_SVG_SEARCH = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="#17AF95" stroke-width="2.6"/><path d="M15.3 15.3l4.3 4.3" stroke="#17AF95" stroke-width="2.8" stroke-linecap="round"/><circle cx="8.4" cy="8.4" r="1.6" fill="#8FE6D6"/></svg>';
  var PK_SVG_TT = '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path fill="#FF5C9E" d="M16 3c.6 2.3 2.1 3.7 4.4 4v3.1c-1.6.1-3-.3-4.4-1.2v6.3c0 3.8-2.6 5.8-5.7 5.8-2.8 0-5.3-2-5.3-5 0-3.2 2.7-5.2 6-4.8v3.2c-1.6-.5-2.8.3-2.8 1.6 0 1.1.9 1.9 2.1 1.9 1.4 0 2.3-.9 2.3-2.7V3H16z"/></svg>';
  var PK_SVG_FB = '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#fff"/><path fill="#1877F2" d="M13.5 21v-7h2.4l.4-2.8h-2.8V9.4c0-.8.2-1.4 1.4-1.4h1.5V5.5c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9V14h2.3v7h3.3z"/></svg>';
  /* 문구 — 드림택배 v45 의 한국어 / 태국어 / 영어 그대로 */
  var PKL_T = {
    tt: ['틱톡', 'ติ๊กต็อก', 'TikTok'],
    fb: ['페이스북', 'Facebook', 'Facebook'],
    cnt: ['<b>총</b> {n}개', 'ทั้งหมด {n} ชิ้น', '<b>Total</b> {n}'],
    unit: ['원', ' วอน', ' KRW'],
    fee: ['상품 <b>{a}</b>원 + 택배비 <b>{b}</b>원', 'สินค้า <b>{a}</b> วอน + ค่าส่ง <b>{b}</b> วอน', 'Items <b>{a}</b> KRW + shipping <b>{b}</b> KRW'],
    feeFree: ['상품 <b>{a}</b>원 + 택배비 <b>무료</b>', 'สินค้า <b>{a}</b> วอน + ค่าส่ง <b>ฟรี</b>', 'Items <b>{a}</b> KRW + shipping <b>free</b>'],
    feeOnly: ['상품 <b>{a}</b>원', 'สินค้า <b>{a}</b> วอน', 'Items <b>{a}</b> KRW'],
    payOn: ['✅ 입금확인', '✅ ยืนยันการโอน', '✅ Payment OK'],
    payOff: ['⚠️ 입금확인필요', '⚠️ ต้องตรวจการโอน', '⚠️ Check payment'],
    packDone: ['포장 완료', 'แพ็คเสร็จ', 'Packed'],
    packAria: ['포장완료 표시', 'ทำเครื่องหมายแพ็คแล้ว', 'Mark packed'],
    paid: ['입금완료', 'โอนแล้ว', 'PAID'],
    ship: ['발송', 'ส่งเลย', 'SHIP'],
    keep: ['킵', 'ฝากเก็บ', 'KEEP'],
    baht: ['바트 확인', 'เช็กบาท', 'CHECK THB'],
    claim: ['입금주장 확인', 'รอยืนยันโอน', 'CHECK PAID'],
    bank: ['카뱅 확인', 'เช็ก KakaoBank', 'KBank check'],
    payShot: ['입금 스샷', 'สลิปโอนเงิน', 'Payment shot'],
    csShot: ['CS 스샷', 'แชท CS', 'CS shot'],
    zoomAria: ['{t} 크게 보기', 'ดู{t}ขนาดใหญ่', 'View {t} larger'],
    zhint: ['탭 → 1장씩 확대', 'แตะ → ขยายทีละรูป', 'Tap → one at a time'],
    findAria: ['이 손님으로 검색', 'ค้นหาลูกค้านี้', 'Search this customer'],
    copyAria: ['페이스북 아이디 복사', 'คัดลอกชื่อ Facebook', 'Copy Facebook ID'],
    noName: ['(이름 없음)', '(ไม่มีชื่อ)', '(no name)'],
    searchPh: ['고객 검색', 'ค้นหาลูกค้า', 'Find customer'],
    searchAria: ['고객 검색 — 틱톡 · 페이스북 · 이름 · 전화', 'ค้นหาลูกค้า — TikTok · Facebook · ชื่อ · เบอร์โทร', 'Search customer — TikTok · Facebook · name · phone'],
    clearAria: ['검색어 지우기', 'ล้างคำค้นหา', 'Clear search'],
    menu: ['☰ 메뉴', '☰ เมนู', '☰ Menu'],
    sum: ['포장 <b>{n}명</b> · 상품 <b>{m}개</b> · <span class="won">총 <b>{w}원</b></span>', 'แพ็ค <b>{n} คน</b> · สินค้า <b>{m} ชิ้น</b> · <span class="won">รวม <b>{w} วอน</b></span>', 'Pack <b>{n}</b> · Items <b>{m}</b> · <span class="won">Total <b>{w} KRW</b></span>'],
    packEmpty: ['{d} · 판매 없음 · 포장 0명', '{d} · ไม่มียอดขาย · แพ็ค 0 คน', '{d} · No sales · 0 to pack'],
    res: ['검색 결과 {n}명', 'ผลการค้นหา {n} คน', 'Search results {n}'],
    nohit: ['"{q}" — 검색 결과가 없어요', '"{q}" — ไม่พบผลการค้นหา', '"{q}" — no results'],
    nohit2: ['틱톡 · 페이스북 이름 · 이름 · 전화번호로 다시 찾아보세요', 'ลองค้นด้วยชื่อ TikTok · Facebook · ชื่อ · เบอร์โทร', 'Try TikTok · Facebook name · name · phone'],
    resClose: ['✕ 닫기', '✕ ปิด', '✕ Close'],
    hist: ['🧾 구매기록', '🧾 ประวัติการซื้อ', '🧾 Purchase history'],
    histN: ['총 {n}건 · {w}원', 'รวม {n} รายการ · {w} วอน', 'Total {n} · {w} KRW'],
    totalN: ['총 {n}개 · {w}원', 'รวม {n} ชิ้น · {w} วอน', 'Total {n} items · {w} KRW'],
    daySum: ['총 {n}개 {w}원', 'รวม {n} ชิ้น {w} วอน', 'Total {n} · {w} KRW'],
    item: ['{no}번({w})', '#{no} ({w})', '#{no} ({w})'],
    last: ['최근 {d}', 'ล่าสุด {d}', 'Latest {d}'],
    nolast: ['구매기록 없음', 'ไม่มีประวัติซื้อ', 'No purchases']
  };
  function pkS(k, v) {
    var a = PKL_T[k] || [k, k, k];
    var s = (L === 'th' ? a[1] : (L === 'en' ? a[2] : a[0])) || a[0];
    if (v) Object.keys(v).forEach(function (x) { s = s.split('{' + x + '}').join(String(v[x])); });
    return s;
  }
  function pkUnit() { return pkS('unit'); }
  function pkWon(n) { return money(n) + pkUnit(); }

  function hasThai(s) { return /[\u0E00-\u0E7F]/.test(String(s || '')); }
  function pkNorm(s) {
    var t = (s === null || s === undefined) ? '' : String(s);
    try { if (t.normalize) t = t.normalize('NFKC'); } catch (e) {}
    return t.toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function pkN(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function pkVal(x) { if (!x || x.canceled) return 0; return Math.max(0, Math.max(0, pkN(x.amount)) - Math.max(0, pkN(x.refundAmount))); }
  function pkActive(x) { return !!x && !x.canceled && (!pkN(x.amount) || pkVal(x) > 0); }
  function pkKeyOf(o) {
    var fb = String((o && o.fb) || '').trim();
    if (fb && fb !== '-') return 'fb:' + fb.toLowerCase();
    return 'tt:' + String((o && o.tt) || '').trim().toLowerCase();
  }
  function pkShotArr(v) {
    var out = [];
    function add(x) { if (typeof x !== 'string') return; var s = x.trim(); if (s && out.indexOf(s) < 0) out.push(s); }
    if (Array.isArray(v)) v.forEach(add); else add(v);
    return out;
  }
  function pkNormTag(v) {
    var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return '';
    if (s === 'paid' || s === '입금완료' || s === 'deposit_ok' || s === 'deposit' || s === 'ok' || s === '🤖ai입금완료') return 'paid';
    if (s === 'check' || s === 'confirm' || s === 'need_check' || s === '입금확인필요' || s === '확인필요' || s === 'warn' || s === '⚠️ai입금확인필요') return 'check';
    if (s === 'delivery' || s === 'ship' || s === '택배요청' || s === '배송요청' || s === '📦택배요청') return 'delivery';
    if (s === 'none' || s === 'unpaid' || s === '미입금' || s === 'no_deposit' || s === 'nodep' || s === '🤖ai입금없음') return 'none';
    return '';
  }
  function pkNormPay(v) {
    var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return '';
    if (s === 'paid' || s === '입금완료' || s === 'deposit_ok' || s === 'deposit' || s === 'ok' || s === '🤖ai입금완료') return 'paid';
    if (s === 'baht_check' || s === 'baht' || s === '바트확인' || s === '바트' || s === 'check_baht' || s === 'thb_check' || s === 'เช็กบาท') return 'baht_check';
    if (s === 'claim_check' || s === 'claim' || s === '입금주장확인' || s === '입금주장' || s === 'check_claim' || s === 'check' || s === 'confirm' || s === 'need_check' || s === '입금확인필요' || s === '확인필요' || s === 'warn' || s === 'รอยืนยันโอน') return 'claim_check';
    if (s === 'unpaid' || s === 'none' || s === '미입금' || s === '미확인' || s === 'no_deposit' || s === 'nodep') return 'unpaid';
    return '';
  }
  function pkNormIntent(v) {
    var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
    if (!s) return '';
    if (s === 'ship' || s === 'delivery' || s === 'send' || s === '발송') return 'ship';
    if (s === 'keep' || s === 'hold' || s === '킵' || s === 'ฝากเก็บ') return 'keep';
    return '';
  }
  function pkTagDate(e) {
    if (!e || typeof e !== 'object') return '';
    var cands = [e.date, e.day, e.updatedAt, e.ts, e.at, e.t];
    for (var i = 0; i < cands.length; i++) {
      var v = cands[i];
      if (v === null || v === undefined || v === '') continue;
      if (typeof v === 'number' || /^\d{10,}$/.test(String(v))) {
        var n = Number(v); if (n < 1e12) n *= 1000;
        var dt = new Date(n);
        if (!isNaN(dt.getTime())) return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
      }
      var s = String(v);
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      var d2 = new Date(s);
      if (!isNaN(d2.getTime())) return iso(d2.getFullYear(), d2.getMonth() + 1, d2.getDate());
    }
    return '';
  }
  function pkAiOf(g, mi) {
    if (!mi || typeof mi !== 'object') return null;
    var fb = String(g.fb || '').trim(), tt = String(g.tt || '').trim();
    var cands = [g.key];
    if (fb && fb !== '-') { cands.push(fb); cands.push(fb.toLowerCase()); cands.push('fb:' + fb.toLowerCase()); }
    if (tt && tt !== '-') { cands.push(tt); cands.push(tt.toLowerCase()); cands.push('tt:' + tt.toLowerCase()); }
    var e = null;
    for (var i = 0; i < cands.length && !e; i++) { if (mi[cands[i]]) e = mi[cands[i]]; }
    if (!e) return null;
    var tag = '', delivery = false, note = '', cs = false, keep = false;
    var payStatus = '', shipIntent = '', depositName = '', payShots = [], csShots = [];
    if (typeof e === 'string') tag = pkNormTag(e);
    else if (typeof e === 'object') {
      tag = pkNormTag(e.tag != null ? e.tag : (e.status != null ? e.status : (e.aiTag != null ? e.aiTag : e.aiStatus)));
      delivery = (e.delivery === true || e.delivery === 'true' || e.delivery === 'ship' || pkNormTag(e.delivery) === 'delivery' || tag === 'delivery');
      cs = (e.cs === true || e.csNeed === true);
      keep = (e.keep === true || e.keep === 'true' || e.keep === 1 || e.keep === 'keep' || e.keep === 'yes');
      note = String(e.note != null ? e.note : (e.text != null ? e.text : (e.memo != null ? e.memo : '')) || '').trim();
      payStatus = pkNormPay(e.payStatus != null ? e.payStatus : (e.status != null ? e.status : ''));
      shipIntent = pkNormIntent(e.shipIntent != null ? e.shipIntent : e.intent);
      depositName = String((e.depositName != null ? e.depositName : (e.depositor != null ? e.depositor : '')) || '').trim();
      payShots = pkShotArr(e.payShots != null ? e.payShots : e.payShot);
      csShots = pkShotArr(e.csShots != null ? e.csShots : e.csShot);
    }
    if (tag === 'delivery') { delivery = true; tag = ''; }
    return { tag: tag, delivery: delivery, note: note, cs: cs, keep: keep,
             payStatus: payStatus, shipIntent: shipIntent, depositName: depositName, payShots: payShots, csShots: csShots };
  }
  function pkAiRaw() {
    var v = D.kv && D.kv.sb_ai_tags;
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  }
  function pkHold() {
    var v = D.kv && D.kv.sb_hold_by_fb;
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  }
  /* 그 날짜 항목만(이월 없음) + 소문자 별칭 키 */
  function pkAiMapDay(day) {
    var raw = pkAiRaw(), out = {};
    Object.keys(raw).forEach(function (key) {
      var td = pkTagDate(raw[key]);
      if (!td || td !== day) return;
      out[key] = raw[key];
      var lk = String(key).toLowerCase().replace(/\s+/g, ' ').trim();
      if (lk && !(lk in out)) out[lk] = raw[key];
    });
    return out;
  }
  /* 고객 묶음 — 판매줄 + 킵 장부(판매줄에 없는 것) · 선택한 날짜만 */
  function pkGroups(day) {
    var groups = {}, order = [];
    function touch(o) {
      var key = pkKeyOf(o);
      if (!groups[key]) { groups[key] = { key: key, fb: o.fb || '-', tt: o.tt || '-', items: [], sum: 0 }; order.push(key); }
      var g = groups[key];
      if (o.fb && (!g.fb || g.fb === '-')) g.fb = o.fb;
      if (o.tt && (!g.tt || g.tt === '-')) g.tt = o.tt;
      return g;
    }
    function add(o) {
      var g = touch(o);
      g.items.push({ id: o.id || o.saleId || '', no: (o.no === null || o.no === undefined) ? '' : String(o.no), amount: pkN(o.amount), paid: o.paid === 'paid' });
      g.sum += pkVal(o);
    }
    var seen = {};
    (D.sales || []).forEach(function (x) { if (x.id) seen[x.id] = 1; });
    (D.sales || []).forEach(function (x) {
      if (!pkActive(x)) return;
      if ((x.date || day) !== day) return;
      add(x);
    });
    (D.keep || []).forEach(function (k) {
      (k.items || []).forEach(function (it) {
        if (!pkActive(it) || !it.saleId || seen[it.saleId]) return;
        if (String(it.date || '') !== day) return;
        var o = Object.assign({}, it);
        if (!o.fb && k.fb) o.fb = k.fb;
        if (!o.tt && k.tt) o.tt = k.tt;
        add(o);
      });
    });
    var aiMap = pkAiMapDay(day), holdMap = pkHold();
    return order.map(function (k) {
      var g = groups[k];
      var shipFee = g.sum >= 100000 ? 0 : 5000;
      return { key: k, fb: g.fb, tt: g.tt, items: g.items, sum: g.sum, shipFee: shipFee, total: g.sum + shipFee,
               ai: pkAiOf(g, aiMap), hold: !!holdMap[k] };
    });
  }
  /* 드림택배 items(주소·보류) · CS 보드(열린 CS) 로 기본값 정하기 */
  function pkIdx() {
    var by = {}, cs = {};
    (D.items || []).forEach(function (c) {
      [c.fb, c.tt].forEach(function (x) {
        var k = String(x || '').trim().toLowerCase();
        if (!k || k === '-') return;
        var e = by[k] || (by[k] = { addr: false, hold: false });
        if (String(c.address || '').trim()) e.addr = true;
        if (c.hold) e.hold = true;
      });
    });
    (D.cs || []).forEach(function (c) {
      if (c.doneAt || csDone(c)) return;
      [c.fb, c.tt].forEach(function (x) { var k = String(x || '').trim().toLowerCase(); if (k && k !== '-') cs[k] = 1; });
    });
    return { by: by, cs: cs };
  }
  function pkDefault(g, idx) {
    var fbl = String(g.fb || '').trim().toLowerCase(), ttl = String(g.tt || '').trim().toLowerCase();
    var mi = (fbl && idx.by[fbl]) || (ttl && idx.by[ttl]) || null;
    var ai = g.ai || null;
    var pay = (ai && ai.payStatus) ? (ai.payStatus === 'paid')
      : ((ai && ai.tag) ? (ai.tag === 'paid')
      : (g.items.length > 0 && g.items.every(function (x) { return !!x.paid; })));
    var held = !!g.hold || !!(mi && mi.hold);
    var ship = (ai && ai.keep === true) ? false
      : ((ai && ai.delivery === true) ? true : (held ? false : !!(mi && mi.addr)));
    var cs = !!(idx.cs[fbl] || idx.cs[ttl] || (ai && ai.cs));
    return { pay: !!pay, ship: !!ship, cs: cs };
  }
  function pkSaved(day, key) {
    var o = D.p30[day + '|' + key];
    return (o && typeof o === 'object') ? o : null;
  }
  function pkStateOf(g, idx, day) {
    day = day || state.date;
    var def = pkDefault(g, idx);
    var sv = pkSaved(day, g.key);
    return {
      pay: (sv && sv.pay !== undefined) ? !!sv.pay : def.pay,
      ship: (sv && sv.ship !== undefined) ? !!sv.ship : def.ship,
      cs: (sv && sv.cs !== undefined) ? !!sv.cs : def.cs,
      packed: sv ? !!sv.packed : false,
      manual: !!sv
    };
  }
  /* v42 — 도장 등급: ①입금완료·발송 ②입금완료·킵 ③입금완료 ④바트 확인/입금주장 확인 ⑤미확인 */
  function pkV42(g, st) {
    var ai = g.ai || {};
    var ps = ai.payStatus || '';
    if (!ps) {
      if (ai.tag === 'paid') ps = 'paid';
      else if (ai.tag === 'check') ps = /바트|บาท|thb/i.test(String(ai.note || '')) ? 'baht_check' : 'claim_check';
      else if (ai.tag === 'none') ps = 'unpaid';
    }
    var paid = (st && st.manual) ? !!st.pay : ((st && st.pay) || ps === 'paid');
    if (paid) ps = 'paid';
    else if (ps === 'paid') ps = 'claim_check';
    else if (!ps) ps = 'unpaid';
    var intent = '';
    if (ps === 'paid') {
      if (ai.shipIntent === 'ship' || ai.shipIntent === 'keep') intent = ai.shipIntent;
      else if (ai.keep === true) intent = 'keep';
      else if (ai.delivery === true) intent = 'ship';
    }
    var grade = (ps === 'paid') ? (intent === 'ship' ? 1 : (intent === 'keep' ? 2 : 3))
              : ((ps === 'baht_check' || ps === 'claim_check') ? 4 : 5);
    var kind = (ps === 'paid') ? (intent === 'ship' ? 'ship' : (intent === 'keep' ? 'keep' : 'paid'))
             : (ps === 'baht_check' ? 'baht' : (ps === 'claim_check' ? 'claim' : 'none'));
    return { payStatus: ps, intent: intent, grade: grade, kind: kind,
             payShots: ai.payShots || [], csShots: ai.csShots || [], depositName: ai.depositName || '' };
  }
  function pkStampHTML(v42) {
    var k = v42 ? v42.kind : 'none';
    if (k === 'ship' || k === 'keep') {
      return '<div class="stamp-wm ' + k + '" aria-hidden="true"><small>' + esc(pkS('paid')) + '</small>' + esc(pkS(k === 'ship' ? 'ship' : 'keep')) + '</div>';
    }
    if (k === 'baht' || k === 'claim') {
      return '<div class="stamp-wm baht' + (k === 'claim' ? ' claim' : '') + '" aria-hidden="true">' + esc(pkS(k === 'baht' ? 'baht' : 'claim')) + '</div>';
    }
    return '';
  }
  function pkThumb(src, base, i, n, isCs) {
    var cap = base + (n > 1 ? ' ' + (i + 1) + '/' + n : '');
    return '<button type="button" class="v42-thumb' + (isCs ? ' cs' : '') + '" data-act="v42zoom" data-src="' + esc(src) + '" data-cap="' + esc(cap) + '" aria-label="' + esc(pkS('zoomAria', { t: cap })) + '"><img src="' + esc(src) + '" loading="lazy" alt="" /></button>';
  }
  function pkBarHTML(v42, withHint) {
    if (!v42 || v42.kind === 'none') return '';
    var barCls = (v42.kind === 'keep') ? 'keep' : ((v42.kind === 'ship' || v42.kind === 'paid') ? 'ship' : 'tiny');
    var left;
    if (barCls === 'tiny') {
      left = '<span class="v42-tinywm">' + esc(pkS(v42.kind === 'baht' ? 'baht' : 'claim')) + '</span>';
    } else {
      left = '<span class="v42-wm">✅ ' + esc(pkS('paid')) + (v42.kind === 'ship' ? ' · ' + esc(pkS('ship')) : (v42.kind === 'keep' ? ' · ' + esc(pkS('keep')) : '')) + '</span>';
    }
    var shots = '';
    (v42.payShots || []).forEach(function (src, i) { shots += pkThumb(src, pkS('payShot'), i, v42.payShots.length, false); });
    (v42.csShots || []).forEach(function (src, i) { shots += pkThumb(src, pkS('csShot'), i, v42.csShots.length, true); });
    var hint = (withHint && shots) ? '<span class="zhint">' + esc(pkS('zhint')) + '</span>' : '';
    var bank = (!v42.payShots.length && v42.depositName) ? ('<span class="v42-bank">🏦 ' + esc(pkS('bank')) + ' · <b>' + esc(v42.depositName) + '</b></span>') : '';
    return '<div class="pc-v42 ' + barCls + '">' + left + (shots ? '<span class="v42-shots">' + shots + '</span>' : '') + hint + bank + '</div>';
  }

  function pkHeadHTML() {
    return '<div class="v35-subrow v40-head">'
      + '<span class="big"><span class="v44-bico" aria-hidden="true">' + PK_SVG_BOX + '</span>' + esc(t('pack')) + '</span>'
      + '<label class="v40-sbox" role="search"><span class="ico" aria-hidden="true">' + PK_SVG_SEARCH + '</span>'
      + '<input id="pkQ" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" value="' + esc(state.q) + '" placeholder="' + esc(pkS('searchPh')) + '" aria-label="' + esc(pkS('searchAria')) + '" />'
      + '<button type="button" class="v40-sx" data-act="v40clear" aria-label="' + esc(pkS('clearAria')) + '">✕</button></label>'
      + '<button type="button" class="v35-xbtn" data-act="go" data-v="hub">' + esc(pkS('menu')) + '</button></div>';
  }
  /* 아침포장 카드 1장 — 드림택배 v45(p30 카드) 와 같은 순서·같은 문구 */
  function pkCard(g, st, v42) {
    var hasFb = !!(g.fb && g.fb !== '-'), hasTt = !!(g.tt && g.tt !== '-');
    var nm = hasFb ? g.fb : (hasTt ? g.tt : pkS('noName'));
    var chk = '<div class="pc-chk' + (st.packed ? ' on' : '') + '"><span class="pchk-lb">' + esc(pkS('packDone')) + '</span>'
      + '<button type="button" class="pchk' + (st.packed ? ' on' : '') + '" data-act="pk45" data-k="' + esc(g.key) + '" role="checkbox" aria-checked="' + (st.packed ? 'true' : 'false') + '" aria-label="' + esc(pkS('packAria')) + '">' + (st.packed ? '✓' : '') + '</button></div>';
    var nameH, fbPill = '';
    if (hasTt) {
      nameH = '<h3 class="pc-name"><em class="pc-srctag' + (hasThai(g.tt) ? ' thai' : '') + '">' + esc(pkS('tt')) + '</em>'
        + '<span class="pc-id' + (hasThai(g.tt) ? ' thai' : '') + '">' + esc(g.tt) + '</span></h3>';
      if (hasFb) fbPill = '<span class="pc-fbpill' + (hasThai(g.fb) ? ' thai' : '') + '"><em>' + esc(pkS('fb')) + '</em><b>' + esc(g.fb) + '</b></span>';
    } else {
      nameH = '<h3 class="pc-name"><span class="pc-id' + (hasThai(nm) ? ' thai' : '') + '">' + esc(nm) + '</span></h3>';
    }
    var findBy = hasFb ? g.fb : (hasTt ? g.tt : '');
    var acts = (findBy ? '<button type="button" class="pc-find" data-act="v40find" data-q="' + esc(findBy) + '" aria-label="' + esc(pkS('findAria')) + '">🔍</button>' : '')
      + (hasFb ? '<button type="button" class="pc-copy" data-act="v45copy" data-q="' + esc(g.fb) + '" aria-label="' + esc(pkS('copyAria')) + '">📋</button>'
        : '<span class="pc-copy ghost" aria-hidden="true"></span>');
    var pay = st.pay ? '<span class="pc-state ok">' + esc(pkS('payOn')) + '</span>' : '<span class="pc-state">' + esc(pkS('payOff')) + '</span>';
    var itemsHtml = '';
    g.items.forEach(function (x, i) {
      var fee = (i === 0)
        ? (g.shipFee > 0 ? pkS('fee', { a: money(x.amount), b: money(g.shipFee) })
          : pkS('feeFree', { a: money(x.amount) }))
        : pkS('feeOnly', { a: money(x.amount) });
      itemsHtml += '<div class="pc-item"><span class="pc-no">#' + esc(x.no || '-') + '</span>'
        + '<span class="pc-price">' + pkWon(x.amount) + '</span>'
        + '<span class="pc-fee">' + fee + '</span></div>';
    });
    return '<article class="v35-pcard" data-key="' + esc(g.key) + '" data-v42="' + v42.kind + '">' + pkStampHTML(v42)
      + '<div class="pc-head">' + chk + nameH
      + '<div class="pc-amt">' + money(g.total) + '<small>' + esc(pkUnit()) + '</small></div></div>'
      + '<div class="pc-badges"><span class="pc-cnt">' + pkS('cnt', { n: g.items.length }) + '</span>' + fbPill
      + '<span class="pc-acts">' + acts + '</span></div>'
      + '<div class="pc-state-row">' + pay + '</div>'
      + '<div class="pc-items">' + itemsHtml + '</div>' + pkBarHTML(v42, false) + '</article>';
  }
  function pkBoardRows(day) {
    var idx = pkIdx();
    var rows = pkGroups(day).map(function (g, i) {
      var st = pkStateOf(g, idx, day);
      return { g: g, st: st, v42: pkV42(g, st), i: i };
    });
    rows.sort(function (a, b) { return (a.v42.grade - b.v42.grade) || (a.i - b.i); });
    return rows;
  }
  function pkSumHTML(rows, day) {
    var tot = 0;
    rows.forEach(function (r) { tot += r.g.total; });
    return '<div class="v35-packsum"><span class="big">'
      + pkS('sum', { n: rows.length, m: rows.reduce(function (a, r) { return a + r.g.items.length; }, 0), w: money(tot) })
      + '</span><span class="v35-dpill">📅 ' + esc(pkDatePill(day)) + '</span></div>';
  }
  function viewTab2() {
    var html = headerHTML() + calbarHTML() + '<div class="pk45">' + pkHeadHTML() + '<div id="pkBody">' + pkBodyHTML() + '</div></div>';
    html += '<div class="fixpad"></div>';
    return html;
  }
  function pkBodyHTML() {
    if (String(state.q || '').trim()) return pkResultsHTML();
    var rows = pkBoardRows(state.date);
    if (!rows.length) return '<div class="v35-packempty">' + esc(pkS('packEmpty', { d: pkDatePill(state.date) })) + '</div>';
    return pkSumHTML(rows, state.date) + '<div class="v35-packlist">'
      + rows.map(function (r) { return pkCard(r.g, r.st, r.v42); }).join('') + '</div>';
  }
  function pkToggle(key) {
    var gs = pkGroups(state.date), g = null;
    for (var i = 0; i < gs.length; i++) if (gs[i].key === key) { g = gs[i]; break; }
    if (!g) return null;
    var st = pkStateOf(g, pkIdx(), state.date);
    var on = !st.packed;
    var ids = {};
    g.items.forEach(function (it) { if (it.id) ids[it.id] = 1; });
    var touched = false;
    (D.sales || []).forEach(function (s) { if (ids[s.id]) { s.packed = on; touched = true; } });
    if (touched) save('sales');
    var k = state.date + '|' + key;
    D.p30[k] = Object.assign({}, D.p30[k] || {}, { packed: on ? 1 : 0, at: Date.now() });
    save('p30');
    return on;
  }

  /* ── 10b. 🔍 고객 검색 (드림택배 v44/v45 와 같은 카드 · 정산서 없음) ── */
  var PKC = null;
  function pkDayLabel(ds) { var p = parts(ds); return (L === 'ko') ? (p.m + '월 ' + p.d + '일') : mdShort(ds); }
  function pkDatePill(ds) { return (L === 'ko') ? mdLabel(ds) : mdShort(ds); }
  function pkPhotoSrc(p) {
    var s = (typeof p === 'string') ? p : (p && p.src ? String(p.src) : '');
    if (!s || typeof s !== 'string') return '';
    if (s.indexOf('addr:') === 0 || s.indexOf('slip:') === 0) s = s.slice(5);
    else if (s.indexOf('cs:') === 0) s = s.slice(3);
    if (!s || s.indexOf('ddphoto:') >= 0 || s.charCodeAt(0) === 1) return '';
    return s;
  }
  function pkPhotos(c) {
    var out = [], seen = {};
    function push(p) { var src = pkPhotoSrc(p); if (!src || seen[src]) return; seen[src] = 1; out.push(src); }
    ((c && c.photos) || []).forEach(push);
    (Array.isArray(c && c.addrImgs) ? c.addrImgs : []).forEach(push);
    (Array.isArray(c && c.csPhotos) ? c.csPhotos : []).forEach(push);
    return out;
  }
  function pkTopKey(m) {
    var bk = '', bv = 0;
    Object.keys(m || {}).forEach(function (k) { if (m[k] > bv) { bv = m[k]; bk = k; } });
    return bk;
  }
  function pkPickDay(day, byDate, isCs) {
    if (!day) return '';
    var pref = isCs ? [0, -1, 1, -2, 2] : [-1, 0, -2, -3, 1, -4, 2, 3];
    for (var i = 0; i < pref.length; i++) {
      var d = shiftDate(day, pref[i]);
      if (byDate[d]) return d;
    }
    return '';
  }
  function pkAiMapAll() {
    var raw = pkAiRaw(), out = {};
    Object.keys(raw).forEach(function (key) {
      var nk = pkNorm(key);
      if (!nk || (nk in out)) return;
      var e = raw[key];
      out[nk] = { e: e, k: key, date: (e && typeof e === 'object') ? pkTagDate(e) : '' };
    });
    return out;
  }
  function pkFindAi(c, aiMap) {
    var best = null, bestD = '', exact = null, seen = {};
    function tryKey(k) {
      if (!k || seen[k] || !aiMap[k]) return;
      seen[k] = 1;
      var a = aiMap[k];
      if (k === c.key) exact = a;
      if (!best || (a.date || '') > bestD) { best = a; bestD = a.date || ''; }
    }
    tryKey(c.key);
    (c.aliasFb || []).concat(c.fb ? [c.fb] : []).forEach(function (n) { if (n && n !== '-') tryKey('fb:' + pkNorm(n)); });
    (c.aliasTt || []).concat(c.tt ? [c.tt] : []).forEach(function (n) { if (n && n !== '-') tryKey('tt:' + pkNorm(n)); });
    if (!exact) return best;
    if (!best) return exact;
    return ((best.date || '') > (exact.date || '')) ? best : exact;
  }
  /* 판매 · 킵 · 택배주소 · CS → 손님 1명씩 묶기 (드림택배 v40 build 와 같은 규칙) */
  function pkCustomers() {
    if (PKC) return PKC;
    var sales = [], seen = {};
    function addSale(x) {
      if (!x) return;
      var id = String(x.id || x.saleId || '');
      if (id) { if (seen[id]) return; seen[id] = 1; }
      if (x.canceled) return;
      var amt = pkN(x.amount), val = pkVal(x);
      if (amt && val <= 0) return;
      var date = String(x.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var fb = String(x.fb || '').trim(), tt = String(x.tt || '').trim();
      if (fb === '-') fb = '';
      if (tt === '-') tt = '';
      if (!fb && !tt) return;
      sales.push({ id: id, fb: fb, tt: tt, no: (x.no === null || x.no === undefined) ? '' : String(x.no), val: val, date: date });
    }
    (D.sales || []).forEach(addSale);
    (D.keep || []).forEach(function (k) { (k.items || []).forEach(function (it) { addSale(it); }); });
    var items = (D.items || []).map(function (c) { return c; });
    var css = (D.cs || []).slice();
    var parent = {};
    function find(k) { var r = k; while (parent[r] !== r) r = parent[r]; while (parent[k] !== r) { var nx = parent[k]; parent[k] = r; k = nx; } return r; }
    function Kfb(s) { var n = pkNorm(s); return n && n !== '-' ? ('fb:' + n) : ''; }
    function Ktt(s) { var n = pkNorm(s); return n && n !== '-' ? ('tt:' + n) : ''; }
    function linked(o) {
      var ks = [], a = Kfb(o && o.fb), b = Ktt(o && o.tt);
      if (a) ks.push(a);
      if (b) ks.push(b);
      if (!ks.length) return [];
      ks.forEach(function (k) { if (!(k in parent)) parent[k] = k; });
      for (var i = 1; i < ks.length; i++) {
        var r0 = find(ks[0]), r1 = find(ks[i]);
        if (r0 !== r1) parent[r1] = r0;
      }
      return ks;
    }
    var saleKeys = sales.map(linked), itemKeys = items.map(linked), csKeys = css.map(linked);
    var map = {}, order = [];
    function clusterOf(keys) {
      if (!keys || !keys.length) return null;
      var r = find(keys[0]);
      var c = map[r];
      if (!c) {
        c = map[r] = { key: r, fb: '', tt: '', fbC: {}, ttC: {}, phC: {}, aliasFb: [], aliasTt: [], names: [], phone: '',
          addr: '', addrAt: '', n: 0, total: 0, byDate: {}, dates: [], phPending: [], photos: {}, last: '', blob: '', flat: '', dig: '' };
        order.push(r);
      }
      return c;
    }
    sales.forEach(function (s, i) {
      var c = clusterOf(saleKeys[i]);
      if (!c) return;
      if (s.fb) { c.fbC[s.fb] = (c.fbC[s.fb] || 0) + 1; if (c.aliasFb.indexOf(s.fb) < 0) c.aliasFb.push(s.fb); }
      if (s.tt) { c.ttC[s.tt] = (c.ttC[s.tt] || 0) + 1; if (c.aliasTt.indexOf(s.tt) < 0) c.aliasTt.push(s.tt); }
      var g = c.byDate[s.date];
      if (!g) { g = c.byDate[s.date] = { date: s.date, rows: [], n: 0, sum: 0 }; c.dates.push(s.date); }
      g.rows.push({ no: s.no, val: s.val });
      g.n++; g.sum += s.val;
      c.n++; c.total += s.val;
      if (s.date > c.last) c.last = s.date;
    });
    items.forEach(function (it, i) {
      var c = clusterOf(itemKeys[i]);
      if (!c) return;
      var fb = String(it.fb || '').trim(), tt = String(it.tt || '').trim();
      if (fb && fb !== '-' && c.aliasFb.indexOf(fb) < 0) c.aliasFb.push(fb);
      if (tt && tt !== '-' && c.aliasTt.indexOf(tt) < 0) c.aliasTt.push(tt);
      var nm = String(it.name || '').trim();
      if (nm && c.names.indexOf(nm) < 0) c.names.push(nm);
      var ph = String(it.phone || '').trim();
      if (ph) c.phC[ph] = (c.phC[ph] || 0) + 1;
      var ad = String(it.address || '').trim();
      var at = String(it.addedAt || it.addrAt || it.ownerAt || it.csAt || '');
      if (ad && (!c.addr || at > c.addrAt)) { c.addr = ad; c.addrAt = at; }
      var srcs = pkPhotos(it);
      if (srcs.length) {
        var day = String(it.addedAt || it.addrAt || it.ownerAt || it.csAt || '').slice(0, 10);
        if (day) c.phPending.push({ day: day, srcs: srcs, cs: false });
      }
    });
    css.forEach(function (it, i) {
      var c = clusterOf(csKeys[i]);
      if (!c) return;
      var fb = String(it.fb || '').trim(), tt = String(it.tt || '').trim();
      if (fb && fb !== '-' && c.aliasFb.indexOf(fb) < 0) c.aliasFb.push(fb);
      if (tt && tt !== '-' && c.aliasTt.indexOf(tt) < 0) c.aliasTt.push(tt);
      var ph = String(it.phone || '').trim();
      if (ph) c.phC[ph] = (c.phC[ph] || 0) + 1;
      var ad = String(it.address || '').trim();
      var at = String(it.csAt || it.addedAt || '');
      if (ad && (!c.addr || at > c.addrAt)) { c.addr = ad; c.addrAt = at; }
      var srcs = pkPhotos(it);
      if (srcs.length) {
        var day = String(it.csAt || it.addedAt || it.holdAt || '').slice(0, 10);
        if (day) c.phPending.push({ day: day, srcs: srcs, cs: true });
      }
    });
    order.forEach(function (r) {
      var c = map[r];
      c.fb = pkTopKey(c.fbC) || c.aliasFb[0] || '';
      c.tt = pkTopKey(c.ttC) || c.aliasTt[0] || '';
      c.phone = pkTopKey(c.phC);
      c.dates.sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
      c.dates.forEach(function (d) { c.byDate[d].rows.sort(function (a, b) { return (Number(a.no) || 0) - (Number(b.no) || 0); }); });
      c.phPending.forEach(function (p) {
        var tgt = pkPickDay(p.day, c.byDate, p.cs);
        if (!tgt) return;
        var arr = c.photos[tgt] || (c.photos[tgt] = []);
        p.srcs.forEach(function (s) { if (arr.indexOf(s) < 0) arr.push(s); });
      });
      c.blob = pkNorm([c.fb, c.tt].concat(c.aliasFb, c.aliasTt, c.names, Object.keys(c.phC)).join(' ')) + ' ' + pkNorm(c.addr);
      c.flat = c.blob.replace(/ /g, '');
      c.dig = Object.keys(c.phC).join(' ').replace(/[^0-9]/g, '');
      delete c.phC; delete c.fbC; delete c.ttC; delete c.phPending;
    });
    var list = order.map(function (r) { return map[r]; });
    list.sort(function (a, b) { return a.last < b.last ? 1 : (a.last > b.last ? -1 : (b.total - a.total)); });
    var aiMap = pkAiMapAll();
    list.forEach(function (c) {
      var ent = pkFindAi(c, aiMap);
      if (!ent) return;
      var g = { key: c.key, fb: c.fb, tt: c.tt };
      var one = {}; one[c.key] = ent.e;
      c.ai = pkAiOf(g, one);
      c.aiDate = ent.date || '';
      c.v42 = pkV42({ key: c.key, fb: c.fb, tt: c.tt, ai: c.ai }, null);
    });
    PKC = { list: list };
    return PKC;
  }
  function pkSearch(q) {
    var qn = pkNorm(q);
    if (!qn) return [];
    var qf = qn.replace(/ /g, ''), qd = qn.replace(/[^0-9]/g, '');
    var out = [];
    pkCustomers().list.forEach(function (c) {
      var hit = (c.blob && c.blob.indexOf(qn) >= 0) || (qf && c.flat && c.flat.indexOf(qf) >= 0);
      if (!hit && qd.length >= 4 && c.dig && c.dig.indexOf(qd) >= 0) hit = true;
      if (hit) out.push(c);
    });
    function prefixHit(c) {
      var tt = pkNorm(c.tt), fb = pkNorm(c.fb);
      return ((tt && tt.indexOf(qn) === 0) || (fb && fb.indexOf(qn) === 0)) ? 1 : 0;
    }
    out.sort(function (a, b) {
      var la = a.last || '', lb = b.last || '';
      if (la !== lb) { if (!la) return 1; if (!lb) return -1; return la < lb ? 1 : -1; }
      var pa = prefixHit(a), pb = prefixHit(b);
      if (pa !== pb) return pb - pa;
      var na = pkNorm(a.tt || a.fb || (a.names && a.names[0]) || '');
      var nb = pkNorm(b.tt || b.fb || (b.names && b.names[0]) || '');
      try { var nc = na.localeCompare(nb, 'ko'); if (nc) return nc; } catch (e) { if (na !== nb) return na < nb ? -1 : 1; }
      return (b.total - a.total) || (b.n - a.n);
    });
    return out;
  }
  function pkDayRow(c, g) {
    var its = g.rows.map(function (r) { return pkS('item', { no: r.no || '-', w: money(r.val) }); }).join(' ');
    var sum = pkS('daySum', { n: g.n, w: money(g.sum) });
    var ph = (c.photos && c.photos[g.date]) || [];
    if (!ph.length) {
      return '<div class="v40-day" data-d="' + esc(g.date) + '"><div class="v40-dbtn static">'
        + '<b class="v40-dd">' + esc(pkDayLabel(g.date)) + '</b>'
        + '<span class="v40-its">' + esc(its) + '</span>'
        + '<span class="v40-rt"><b class="v40-sum">' + esc(sum) + '</b></span></div></div>';
    }
    var kk = c.key + '|' + g.date, open = !!state.pkDay[kk];
    return '<div class="v40-day" data-d="' + esc(g.date) + '">'
      + '<button type="button" class="v40-dbtn' + (open ? ' open' : '') + '" data-act="v40day" data-k="' + esc(c.key) + '" data-d="' + esc(g.date) + '" aria-expanded="' + (open ? 'true' : 'false') + '">'
      + '<b class="v40-dd">' + esc(pkDayLabel(g.date)) + '</b><span class="v40-its">' + esc(its) + '</span>'
      + '<span class="v40-rt"><b class="v40-sum">' + esc(sum) + '</b><span class="v40-cam">📷' + ph.length + '</span><span class="v40-chev" aria-hidden="true">▾</span></span></button>'
      + '<div class="v40-ph"' + (open ? ' data-filled="1">' + pkPhotosHtml(c.key, g.date) : ' hidden></div>') + '</div>';
  }
  function pkPhotosHtml(key, date) {
    var c = pkCustomers().list.filter(function (x) { return x.key === key; })[0];
    var list = (c && c.photos && c.photos[date]) || [];
    return list.map(function (src) {
      return '<button type="button" class="v40-phb" data-act="v40zoom" data-src="' + esc(src) + '" aria-label="사진"><img src="' + esc(src) + '" loading="lazy" alt="" /></button>';
    }).join('');
  }
  function pkSearchCard(c) {
    var nm = '';
    if (c.tt) nm += '<div class="v40-nrow"><em class="v40-ntag t">' + PK_SVG_TT + '<span>' + esc(pkS('tt')) + '</span></em><b class="v40-nm' + (hasThai(c.tt) ? ' thai' : '') + '">' + esc(c.tt) + '</b></div>';
    if (c.fb) nm += '<div class="v40-nrow"><em class="v40-ntag f">' + PK_SVG_FB + '<span>' + esc(pkS('fb')) + '</span></em><b class="v40-nm' + (hasThai(c.fb) ? ' thai' : '') + '">' + esc(c.fb) + '</b></div>';
    if (!nm) nm = '<div class="v40-nrow"><b class="v40-nm">' + esc((c.names && c.names[0]) || '-') + '</b></div>';
    var info = '';
    if (c.phone) info += '<div class="v40-irow"><span class="v40-ic" aria-hidden="true">📞</span><span class="v40-iv">' + esc(c.phone) + '</span></div>';
    if (c.addr) info += '<div class="v40-irow"><span class="v40-ic" aria-hidden="true">🏠</span><span class="v40-iv">' + esc(c.addr) + '</span></div>';
    var rows = '';
    c.dates.forEach(function (d) { rows += pkDayRow(c, c.byDate[d]); });
    var lastChip = '<span class="v40-hlast' + (c.last ? '' : ' none') + '">' + esc(c.last ? pkS('last', { d: pkDayLabel(c.last) }) : pkS('nolast')) + '</span>';
    var v42 = c.v42 || pkV42({ key: c.key, fb: c.fb, tt: c.tt, ai: c.ai }, null);
    var stamp = pkStampHTML(v42);
    return '<article class="v40-card' + (stamp ? ' has-stamp' : '') + '" data-k="' + esc(c.key) + '">' + stamp
      + '<div class="v40-names">' + nm + '</div>'
      + (info ? '<div class="v40-info">' + info + '</div>' : '')
      + '<div class="v40-hist"><div class="v40-hh"><span class="v40-hl">' + esc(pkS('hist')) + '</span>' + lastChip
      + '<span class="v40-hn">' + esc(pkS('histN', { n: c.n, w: money(c.total) })) + '</span></div>' + rows
      + '<div class="v40-total"><b>' + esc(pkS('totalN', { n: c.n, w: money(c.total) })) + '</b></div></div>'
      + pkBarHTML(v42, true) + '</article>';
  }
  function pkResultsHTML() {
    var q = String(state.q || '').trim();
    if (!q) return '';
    var list = pkSearch(q);
    var h = '<div class="v40-res"><div class="v40-rhead"><span class="v40-rtitle">' + esc(pkS('res', { n: list.length })) + '</span>'
      + '<span class="v40-rq">"<b>' + esc(q) + '</b>"</span>'
      + '<button type="button" class="v40-rclose" data-act="v40clear">' + esc(pkS('resClose')) + '</button></div>';
    if (!list.length) {
      h += '<div class="v40-empty">' + esc(pkS('nohit', { q: q })) + '<br>' + esc(pkS('nohit2')) + '</div>';
    } else {
      list.forEach(function (c) { h += pkSearchCard(c); });
    }
    return h + '</div>';
  }
  function pkRepaint() {
    var b = $('#pkBody'); if (b) b.innerHTML = pkBodyHTML();
    var i = $('#pkQ');
    if (i && String(i.value || '') !== String(state.q || '')) { try { i.value = state.q || ''; } catch (e) {} }
  }
  function pkOpenZoom(src, cap) {
    state.zoom = { src: src, cap: cap || '' };
    $('#modalRoot').innerHTML = '<div class="zov"><div class="zov-hit" data-act="zoomclose"></div>'
      + '<img class="zimg" src="' + esc(src) + '" alt="" />'
      + '<div class="zcap">' + esc(cap || '') + '</div>'
      + '<button type="button" class="zclose" data-act="zoomclose">✕ 닫기 · ปิด</button></div>';
  }

  /* ── 11. 화면: 3. 택배입력 ────────────────────────────────── */
  function itemsSorted() {
    return D.items.slice().sort(function (a, b) { return String(b.addedAt || '').localeCompare(String(a.addedAt || '')); });
  }
  /* 🔍 택배 보드 검색 (2027-01-01 지원님 지시)
     · 탭 3 맨 위 검색 막대는 직원·사장님 모두 보인다
     · 검색어가 있으면 전체 보관 주소 136명에서 이름·페북·틱톡·전화·주소·우편번호·메모 전부로 찾아 두 모드 모두 보여 준다
     · 검색어가 없을 때 → 직원·사장님 모두 📋 택배 보드 통째로 숨김 ("그냥 검색시만 나오게") */
  function t3Hay(it) {
    return [it.name, it.fb, it.tt, it.phone, it.address, it.zip, it.msg, it.note, it.memo, it.jibun, it.raw].join(' ').toLowerCase();
  }
  function t3ItemHTML(it) {
    var isNew = isoDateOf(it.addedAt) === state.date;
    return '<div class="bitem' + (isNew ? ' new' : '') + '"><div class="b1"><span class="fbc">페이스북</span><b>' + esc(it.fb || it.name || '-') + '</b><span class="dt">' + (isNew ? '오늘' : (it.addedAt ? mdShort(isoDateOf(it.addedAt)) : '—')) + '</span></div>'
      + '<div class="b2">' + esc([it.name, it.phone].filter(Boolean).join(' · ') || '이름·전화 없음') + '<br>' + esc(it.address || '주소 없음') + (it.zip ? ' (' + esc(it.zip) + ')' : '') + '</div></div>';
  }
  function t3ResultsHTML() {
    var its = itemsSorted();
    var q = String(state.t3q || '').trim();
    if (q) {
      var ql = q.toLowerCase();
      var found = its.filter(function (it) { return t3Hay(it).indexOf(ql) >= 0; });
      var body = found.length ? found.map(t3ItemHTML).join('') : '<div class="rec-empty">‘' + esc(q) + '’ 검색 결과가 없어요</div>';
      return '<section class="v2card t3-board"><div class="ch"><span>🔍 ‘' + esc(q) + '’ 검색 결과</span><span class="r" style="margin-left:auto">' + found.length + '명 · 전체 ' + its.length + '명</span></div>' + body + '</section>';
    }
    return '';   /* 검색어 없음 → 직원·사장님 상관없이 기본 화면에서 📋 택배 보드 숨김 */
  }
  function t3Repaint() {
    var b = $('#t3Results'); if (!b) return;
    b.innerHTML = t3ResultsHTML();   /* 결과 영역만 다시 그려 입력칸 포커스·한글 조합 유지 */
  }
  function viewTab3() {
    var html = headerHTML() + calbarHTML();
    /* 제목 줄 — ✍️ 택배입력  [🔍 이름·페북·틱톡·전화·주소 검색]  [≡ 메뉴] (4번 CS 제목 줄과 같은 인라인 검색 · 직원·사장님 모두 보임) */
    html += '<div class="titlebar t3-titlebar"><h2>✍️ ' + esc(t('t3')) + '</h2>'
      + '<label class="cs-sbox t3-sbox" role="search"><span class="ico" aria-hidden="true">🔍</span>'
      + '<input id="t3Q" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="' + esc(state.t3q || '') + '" placeholder="이름·페북·틱톡·전화·주소 검색" aria-label="택배 보드 검색">'
      + '<button type="button" class="cs-sx" data-act="t3clear" aria-label="검색 지우기">✕</button></label>'
      + '<button class="menub big" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += '<div id="t3Results">' + t3ResultsHTML() + '</div>';
    html += '<section class="v2card t3-card"><div class="ch"><span>✍️ 택배 정보 붙이기</span><span class="r">한 명씩</span></div>';
    html += '<div class="fld"><label>페이스북 아이디</label><div class="inbox"><span>👤</span><input id="t3fb" value="' + esc(state.t3.fb) + '" placeholder="페이스북 아이디" autocomplete="off"></div></div>';
    html += '<div class="pastebox"><div style="font-size:22px">📷</div><div class="pt1">주소 사진 · 글 붙여넣기</div><div class="pt2">눌러서 사진 고르기 · 길게 눌러 붙여넣기</div><textarea id="t3text" placeholder="고객이 준 주소 글을 여기에 붙여넣기 (이름 · 전화 · 주소)">' + esc(state.t3.text) + '</textarea></div>';
    html += '<button class="capbtn' + (state.t3.cap ? ' on' : '') + '" data-act="cap">' + (state.t3.cap ? '✓ 입금 캡처 추가됨' : '+ 입금 캡처 (선택)') + '</button>';
    html += '<button class="bigbtn" data-act="addparcel">보드에 추가</button></section>';
    var done = !!(D.dkv.t3done || {})[state.date];
    html += '<div style="height:64px"></div><div class="botbar has-fix"><button class="bb-main bb-dark" data-act="shipdone">' + (done ? '✓ 오늘 송장 등록 완료됨' : '✅ 오늘 송장 등록 완료') + '</button><button class="bb-ghost" data-act="excel">🤖 AI 엑셀 만들기</button></div>';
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
  function csDt(c) { return String(c.csAt || '').slice(5, 16).replace('T', ' '); }
  function csTypeName(c) { return (CS_TYPES.find(function (x) { return x[0] === csType(c); }) || ['', 'CS'])[1]; }
  function csDoneBtn(c) {
    var done = csDone(c);
    return '<button class="tbtn2' + (done ? ' on' : '') + '" style="margin-left:auto" data-act="csdone" data-id="' + esc(c.id) + '">' + (done ? '✓ 완료됨' : '완료') + '</button>';
  }
  function csItemHTML(c) {
    var done = csDone(c);
    return '<div class="csitem' + (done ? ' done' : '') + '"><div class="h"><b>' + esc(c.fb || c.name || '-') + '</b><span class="dt">' + esc(csDt(c)) + '</span></div>'
      + '<div class="msg">' + esc(c.issue || '') + '</div>'
      + '<div class="ft"><span class="chip soft">' + esc(csTypeName(c)) + '</span>'
      + (c.amount ? '<span class="chip soft">' + won(c.amount) + '</span>' : '')
      + csDoneBtn(c) + '</div></div>';
  }
  /* 🔍 이름 검색 — 오늘 CS 뿐 아니라 지난 CS 보관함(완료·과거 17건)까지 전체 CS 에서 찾는다 (2026-12-31) */
  function csHay(c) {
    return [c.fb, c.name, c.tt, c.issue, c.raw, c.note, c.phone, c.id].join(' ').toLowerCase();
  }
  function csSearchList(q) {
    var ql = String(q || '').trim().toLowerCase();
    if (!ql) return [];
    return D.cs.filter(function (c) { return csHay(c).indexOf(ql) >= 0; })
      .sort(function (a, b) { return String(b.csAt || '').localeCompare(String(a.csAt || '')); });
  }
  function csSearchItemHTML(c) {
    var done = csDone(c);
    return '<div class="csitem csres' + (done ? ' done' : '') + '">'
      + '<div class="h"><b>' + esc(c.fb || c.name || '-') + '</b><span class="cs-dateb">📅 ' + esc(csDt(c)) + '</span></div>'
      + '<div class="msg">' + esc(c.issue || '') + '</div>'
      + '<div class="ft"><span class="chip soft">' + esc(csTypeName(c)) + '</span>'
      + '<span class="cs-st' + (done ? ' ok' : '') + '">' + (done ? '✓ 완료' : '⏳ 미완료') + '</span>'
      + (c.important ? '<span class="cs-st imp">⭐ 중요</span>' : '')
      + (c.amount ? '<span class="chip soft">' + won(c.amount) + '</span>' : '')
      + csDoneBtn(c) + '</div></div>';
  }
  function csSearchBoxHTML() {
    return '<label class="cs-sbox" role="search"><span class="ico" aria-hidden="true">🔍</span>'
      + '<input id="csQ" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="' + esc(state.csQ || '') + '" placeholder="이름 검색" aria-label="CS 이름 검색">'
      + '<button type="button" class="cs-sx" data-act="csclear" aria-label="검색 지우기">✕</button></label>';
  }
  function csBodyHTML() {
    var d = state.date;
    var q = String(state.csQ || '').trim();
    if (q) {
      var found = csSearchList(q);
      var h = '<div class="cs-top cs-top-q"><b>🔍 ‘' + esc(q) + '’ 검색 결과 <em>' + found.length + '건</em></b><span class="cw">전체 CS ' + D.cs.length + '</span></div>';
      h += found.length ? found.map(csSearchItemHTML).join('') : '<div class="cs-empty">‘' + esc(q) + '’ 검색 결과가 없어요</div>';
      return h;
    }
    var html = '';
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
    return html;
  }
  function csRepaint() {
    var b = $('#csBody'); if (!b) return;
    b.innerHTML = csBodyHTML();
  }
  function viewTab4() {
    /* 2026-12-31: 왼쪽 '지난 CS 보관함' 버튼 삭제(≡ 메뉴는 전 탭 공통 하단 오른쪽 고정) · 제목 옆 🔍 이름 검색 추가 */
    var html = headerHTML() + calbarHTML();
    html += '<div class="titlebar cs-titlebar"><h2>💬 ' + esc(t('cs')) + '</h2>' + csSearchBoxHTML() + '</div>';
    html += '<div class="cs-body" id="csBody">' + csBodyHTML() + '</div>';
    html += '<div class="fixpad"></div>';
    return html;
  }

  /* ── 13. 화면: 5. 매출·셀러 (사장님 전용 · 실제 dream-sales 매출·셀러 화면 그대로) ──
     · 2026-12-31 지원님 지시: Tab 5 의 [실시간]·[고객 분류표] 하위 탭을 없애고,
       dream-sales-pwa 의 실제 매출·셀러 화면을 민트-화이트 한 톤으로 1:1 옮긴다.
     · 저장은 이 브라우저의 dream_unified_test_v1_* (kv·sales) 에만 · Firestore 쓰기 0 */
  var RV_KR = { dream: '드림', may: '메이', eye: '아이', min: '밍', mint: '민트' };
  var RV = {
    seller: 'all',
    month: '',
    selStart: null,
    selEnd: null,
    week: null,
    menuOpen: false,
    addOpen: false,
    delOpen: false,
    delConfirm: '',
    oldOpen: false,
    rangeOn: false,
    rangeFrom: '',
    rangeTo: '',
    openDays: {},
    undo: [],
    editDay: '',
    manual: null
  };
  /* 달력 수기 매출 — 이 브라우저의 dream_unified_test_v1_manual_sales { "YYYY-MM-DD": Number(원) } */
  RV.manual = lsGetRaw('manual_sales');
  if (!RV.manual || typeof RV.manual !== 'object' || Object.prototype.toString.call(RV.manual) !== '[object Object]') RV.manual = {};
  function rvResetState() {
    RV.seller = 'all'; RV.month = ''; RV.selStart = null; RV.selEnd = null; RV.week = null;
    RV.menuOpen = false; RV.addOpen = false; RV.delOpen = false; RV.delConfirm = '';
    RV.oldOpen = false; RV.rangeOn = false; RV.rangeFrom = ''; RV.rangeTo = '';
    RV.openDays = {}; RV.undo = []; RV.editDay = '';
  }
  function rvPad2(n) { return (n < 10 ? '0' : '') + n; }
  function rvShortName(name) {
    var n = String(name == null ? '' : name).trim();
    var k = RV_KR[n.toLowerCase()];
    return (L === 'ko' && k) ? k : n;
  }
  function rvFirst(name) { var a = Array.from(String(name == null ? '' : name).trim()); return a.length ? a[0] : '?'; }
  function rvSellersObj() {
    var s = D.kv.sb_sellers;
    if (!s || typeof s !== 'object' || !s.s1Name) {
      s = { s1Name: 'dream', s1Rate: 100, s2Name: 'mini', s2Rate: 100 };
      D.kv.sb_sellers = s;
    }
    return s;
  }
  function rvSellerList() {
    var s = rvSellersObj(), ids = {};
    Object.keys(s).forEach(function (k) {
      var m = /^s(\d+)(Name|Rate)$/.exec(k); if (!m) return;
      if (String(s[k] == null ? '' : s[k]).trim() === '' && m[2] === 'Name') return;
      ids['s' + m[1]] = true;
    });
    ids.s1 = true; ids.s2 = true;
    return Object.keys(ids).filter(function (id) { return !s[id + 'Del']; })
      .sort(function (a, b) { return Number(a.slice(1)) - Number(b.slice(1)); })
      .map(function (id) {
        return { id: id, name: rvShortName(s[id + 'Name'] || id), rate: (s[id + 'Rate'] == null || s[id + 'Rate'] === '') ? 100 : Number(s[id + 'Rate']) };
      });
  }
  function rvSellerNameRaw(id) { var s = rvSellersObj(); return s[id + 'Name'] || id; }
  function rvDeletedSellers() {
    var s = rvSellersObj(), out = [];
    Object.keys(s).forEach(function (k) {
      var m = /^s(\d+)Del$/.exec(k); if (!m || !s[k]) return;
      var id = 's' + m[1];
      out.push({ id: id, name: rvShortName(s[id + 'Name'] || id) });
    });
    out.sort(function (a, b) { return Number(a.id.slice(1)) - Number(b.id.slice(1)); });
    return out;
  }

  /* ── 데이터: 날짜별 판매 목록 (판매 스냅샷 D.sales) ── */
  function rvBuildIndex() {
    var byDate = {};
    (D.sales || []).forEach(function (x) {
      if (!x || x.canceled) return;
      var d = String(x.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      (byDate[d] = byDate[d] || []).push(x);
    });
    RV.byDate = byDate;
  }
  function rvSellerOf(x) { return (x && x.seller) || 's1'; }
  function rvRecs(ds, sid) {
    var list = (RV.byDate && RV.byDate[ds]) || [];
    if (sid === 'all') return list.slice();
    return list.filter(function (x) { return rvSellerOf(x) === sid; });
  }
  function rvSum(recs) { var s = 0; (recs || []).forEach(function (x) { s += amtOf(x); }); return s; }
  function rvAmt(ds, sid) { return rvSum(rvRecs(ds, sid)); }

  /* ── 수기 매출 (달력에서 직접 입력·수정) — localStorage dream_unified_test_v1_manual_sales ──
     형식 { "YYYY-MM-DD": Number(원) } · 그 날짜의 자동 집계 대신 사용 (전체 매출 · 드림 기본 셀러)
     · 저장 즉시 주차별 합계 · 월 합계 · 수수료 계산기에 반영
     · ↩ 복구(그 날짜) / ↶ 되돌리기 / ↺ 초기화(그 달 전체) 로 원래 자동 집계 복원 */
  function rvManHas(ds) {
    return !!(RV.manual && Object.prototype.hasOwnProperty.call(RV.manual, ds) && isFinite(Number(RV.manual[ds])));
  }
  function rvManVal(ds) { return rvManHas(ds) ? Number(RV.manual[ds]) : null; }
  function rvManApplies(sid) { return sid === 'all' || sid === 's1'; }
  function rvManSave() { lsSetRaw('manual_sales', RV.manual || {}); }
  function rvManMonthKeys(ym) {
    return Object.keys(RV.manual || {}).filter(function (ds) {
      return /^\d{4}-\d{2}-\d{2}$/.test(ds) && ds.slice(0, 7) === ym && isFinite(Number(RV.manual[ds]));
    }).sort();
  }
  function rvAmtEff(ds, sid) {
    var m = rvManVal(ds);
    if (m != null && rvManApplies(sid)) return m;
    return rvAmt(ds, sid);
  }
  function rvCustKey(x) {
    var fb = String((x && x.fb) || '').trim();
    if (fb && fb !== '-') return 'fb:' + fb.toLowerCase();
    return 'tt:' + String((x && x.tt) || '').trim().toLowerCase();
  }
  function rvCustCount(recs, bySeller) {
    if (!bySeller) {
      var m = {};
      (recs || []).forEach(function (x) { m[rvCustKey(x)] = 1; });
      return Object.keys(m).length;
    }
    var per = {};
    (recs || []).forEach(function (x) { var sid = rvSellerOf(x); (per[sid] = per[sid] || {})[rvCustKey(x)] = 1; });
    var n = 0; Object.keys(per).forEach(function (sid) { n += Object.keys(per[sid]).length; });
    return n;
  }
  function rvNextDate(ds) {
    var p = parts(ds);
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
    return dt.getUTCFullYear() + '-' + rvPad2(dt.getUTCMonth() + 1) + '-' + rvPad2(dt.getUTCDate());
  }
  function rvCustRange(lo, hi, sid) {
    var cur = lo, guard = 0, m = {};
    while (cur <= hi && guard++ < 62) {
      rvRecs(cur, sid).forEach(function (x) { var k = (sid === 'all' ? rvSellerOf(x) + '|' : '') + rvCustKey(x); m[k] = 1; });
      cur = rvNextDate(cur);
    }
    return Object.keys(m).length;
  }
  function rvSortRows(recs) {
    return (recs || []).slice().sort(function (a, b) {
      var na = String((a && a.no) == null ? '' : a.no).trim();
      var nb = String((b && b.no) == null ? '' : b.no).trim();
      var aNum = /^\d+(\.\d+)?$/.test(na), bNum = /^\d+(\.\d+)?$/.test(nb);
      if (aNum && bNum) return Number(na) - Number(nb);
      if (aNum !== bNum) return aNum ? -1 : 1;
      return 0;
    });
  }
  function rvCustName(x) {
    var fb = String((x && x.fb) || '').trim();
    if (fb && fb !== '-') return fb;
    var tt = String((x && x.tt) || '').trim();
    return (tt && tt !== '-') ? tt : '-';
  }
  function rvAddMonth(ym, delta) {
    var p = String(ym).split('-').map(Number);
    var dt = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
    return dt.getUTCFullYear() + '-' + rvPad2(dt.getUTCMonth() + 1);
  }
  function rvWd(ds) { var p = parts(ds); var dt = new Date(Date.UTC(p.y, p.m - 1, p.d)); return (dt.getUTCDay() + 6) % 7; }
  function rvWdNames() { return ['월', '화', '수', '목', '금', '토', '일']; }
  function rvMonthLabel(ym) { var p = String(ym || '').split('-').map(Number); return p[1] + '월'; }
  function rvYearMonthLabel(ym) { return String(ym || '').slice(0, 4) + '년 ' + rvMonthLabel(ym); }
  function rvMdLabel(ds) { var p = parts(ds); return p.m + '월 ' + p.d + '일'; }
  function rvMD(ds) { var p = parts(ds); return p.m + '/' + p.d; }
  function rvRangeLabel(lo, hi) {
    var a = parts(lo), b = parts(hi);
    if (String(lo).slice(0, 7) === String(hi).slice(0, 7)) return rvMonthLabel(lo) + ' ' + a.d + '일 ~ ' + b.d + '일';
    return rvMonthLabel(lo) + ' ' + a.d + '일 ~ ' + rvMonthLabel(hi) + ' ' + b.d + '일';
  }
  /* 달력 칸의 짧은 금액 — 42.7만 */
  function rvShortAmt(n) {
    var v = Number(n || 0);
    if (!v) return '';
    if (v >= 100000000) return (Math.round(v / 1000000) / 100) + '억';
    return (Math.round(v / 1000) / 10) + '만';
  }
  function rvWeeksOf(ym) {
    var p = String(ym).split('-').map(Number);
    var first = new Date(Date.UTC(p[0], p[1] - 1, 1));
    var firstIdx = (first.getUTCDay() + 6) % 7;
    var dim = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
    var cells = [], i, d;
    for (i = 0; i < firstIdx; i++) cells.push(null);
    for (d = 1; d <= dim; d++) cells.push(ym + '-' + rvPad2(d));
    while (cells.length % 7) cells.push(null);
    var weeks = [];
    for (i = 0; i < cells.length; i += 7) {
      var row = cells.slice(i, i + 7);
      var real = row.filter(Boolean);
      weeks.push({ cells: row, from: real[0], to: real[real.length - 1] });
    }
    return weeks;
  }
  function rvWeekSum(ym, wkIdx, sid) {
    var w = rvWeeksOf(ym)[wkIdx];
    if (!w) return 0;
    var s = 0;
    w.cells.forEach(function (ds) { if (ds) s += rvAmtEff(ds, sid); });
    return s;
  }
  function rvMonthSum(ym, sid) {
    var s = 0;
    rvWeeksOf(ym).forEach(function (w) { w.cells.forEach(function (ds) { if (ds) s += rvAmtEff(ds, sid); }); });
    return s;
  }
  /* 월 자동 집계 합계 (수기 반영 전) — 월 합계 카드의 `자동 X + 수기 Y` 에 쓴다 */
  function rvMonthSumAuto(ym, sid) {
    var s = 0;
    Object.keys(RV.byDate || {}).forEach(function (ds) { if (ds.slice(0, 7) === ym) s += rvAmt(ds, sid); });
    return s;
  }
  function rvDefaultWeek() {
    var ws = rvWeeksOf(RV.month);
    for (var i = 0; i < ws.length; i++) if (ws[i].cells.indexOf(TODAY) >= 0) return i;
    return 0;
  }
  function rvRangeShort(w) { return rvMD(w.from) + (w.from !== w.to ? '~' + rvMD(w.to) : ''); }

  /* ── 수수료율 — kv 의 sb_fee_s<번호> (localStorage 사본 안) ── */
  function rvRateGet(sid) {
    var v = Number(D.kv['sb_fee_' + sid]);
    if (!isFinite(v)) v = 0;
    return Math.max(0, Math.min(100, v));
  }
  function rvRateSet(sid, v) { D.kv['sb_fee_' + sid] = Math.max(0, Math.min(100, v)); save('kv'); }
  function rvFeeSnapshot() {
    var f = {};
    Object.keys(D.kv || {}).forEach(function (k) { if (k.indexOf('sb_fee_') === 0) f[k] = D.kv[k]; });
    return JSON.stringify({ s: D.kv.sb_sellers || null, f: f, m: RV.manual || {} });
  }
  function rvPushUndo() { RV.undo.push(rvFeeSnapshot()); if (RV.undo.length > 30) RV.undo.shift(); }
  function rvUndo() {
    if (!RV.undo.length) { toast('되돌릴 내용이 없어요'); return; }
    var snap = JSON.parse(RV.undo.pop());
    D.kv.sb_sellers = snap.s || D.kv.sb_sellers;
    Object.keys(D.kv).forEach(function (k) { if (k.indexOf('sb_fee_') === 0) delete D.kv[k]; });
    Object.keys(snap.f || {}).forEach(function (k) { D.kv[k] = snap.f[k]; });
    if (snap.m && typeof snap.m === 'object') { RV.manual = snap.m; rvManSave(); }
    save('kv');
    RV.delConfirm = ''; RV.addOpen = false; RV.delOpen = false; RV.editDay = '';
    render(); toast('↶ 되돌렸어요');
  }

  /* ── 그리기: ① 오늘 매출 + 전체 매출 ▾ ── */
  function rvTodayCard() {
    var sel = RV.seller, sellers = rvSellerList();
    if (sel !== 'all' && !sellers.some(function (s) { return s.id === sel; })) RV.seller = sel = 'all';
    var nm = sel === 'all' ? '전체 매출' : rvShortName(rvSellerNameRaw(sel));
    var recs = rvRecs(TODAY, sel), amt = rvSum(recs);
    var html = '<section class="rv-card rv-today" id="rvToday">';
    html += '<div class="rv-today-top"><div class="rv-today-lb"><span>오늘 매출</span> <span class="rv-dt" id="rvTodayDate">' + rvMD(TODAY) + ' (' + rvWdNames()[rvWd(TODAY)] + ')</span></div>'
      + '<button type="button" class="rv-pick' + (sel === 'all' ? ' all' : '') + '" id="rvPickBtn" data-act="rvpickmenu" aria-haspopup="listbox" aria-expanded="' + (RV.menuOpen ? 'true' : 'false') + '" aria-label="셀러 선택"><span id="rvPickName">' + esc(nm) + '</span><span class="rv-ar">▼</span></button></div>';
    html += '<div class="rv-today-amt" id="rvTodayAmt">' + money(amt) + '<small>원</small></div>';
    html += '<div class="rv-today-sub" id="rvTodaySub">' + (sel === 'all'
      ? '총 <b>' + recs.length + '</b>건 · 손님 <b>' + rvCustCount(recs, true) + '</b>명'
      : '<b>' + recs.length + '</b>건 · 손님 <b>' + rvCustCount(recs, false) + '</b>명') + '</div>';
    if (RV.menuOpen) {
      html += '<div class="rv-pick-menu" id="rvPickMenu" role="listbox">';
      html += '<button type="button" class="rv-pick-item all' + (sel === 'all' ? ' on' : '') + '" role="option" data-act="rvseller" data-sid="all"><span class="rv-who"><span class="rv-av">' + esc(rvFirst('전체')) + '</span>전체 매출</span><span class="rv-ck">✓</span></button>';
      sellers.forEach(function (s) {
        html += '<button type="button" class="rv-pick-item' + (sel === s.id ? ' on' : '') + '" role="option" data-act="rvseller" data-sid="' + esc(s.id) + '"><span class="rv-who"><span class="rv-av">' + esc(rvFirst(s.name)) + '</span>' + esc(s.name) + '</span><span class="rv-ck">✓</span></button>';
      });
      html += '</div>';
    }
    html += '</section>';
    return html;
  }

  /* ── 그리기: ② 월 달력 (날짜를 누르면 그 자리에서 수기 매출 입력·수정) ── */
  function rvCalCard() {
    var ws = rvWeeksOf(RV.month), today = TODAY;
    var wd = rvWdNames();
    var sid = RV.seller, mApp = rvManApplies(sid);
    var html = '<section class="rv-card rv-cal-card" id="rvCalCard">';
    html += '<div class="rv-cal-head"><button type="button" class="rv-nav" id="rvPrevM" data-act="rvprev" aria-label="전달">◀</button><div class="rv-cal-title" id="rvCalTitle">' + esc(rvYearMonthLabel(RV.month)) + '</div><button type="button" class="rv-nav" id="rvNextM" data-act="rvnext" aria-label="다음달">▶</button></div>';
    html += '<div class="rv-cal-wd" id="rvWdRow">' + wd.map(function (w, i) { return '<span' + (i === 5 ? ' class="sat"' : i === 6 ? ' class="sun"' : '') + '>' + w + '</span>'; }).join('') + '</div>';
    html += '<div class="rv-cal-grid" id="rvCalGrid">';
    ws.forEach(function (w) {
      w.cells.forEach(function (ds) {
        if (!ds) { html += '<div class="rv-cell blank" aria-hidden="true"></div>'; return; }
        var k = rvWd(ds), cls = 'rv-cell';
        if (k === 5) cls += ' sat';
        if (k === 6) cls += ' sun';
        if (ds === today) cls += ' today';
        var man = mApp && rvManHas(ds);
        var a = rvAmtEff(ds, sid);
        if (man) cls += ' manual';
        if (RV.editDay === ds) cls += ' sel';
        html += '<button type="button" class="' + cls + '" data-act="rvedit" data-date="' + ds + '" aria-label="' + parts(ds).m + '월 ' + parts(ds).d + '일 매출 입력·수정">'
          + (man ? '<span class="rv-pen">✏️</span>' : '')
          + '<span class="rv-dn">' + parts(ds).d + '</span>'
          + (a ? '<span class="rv-da">' + esc(rvShortAmt(a)) + '</span>'
            : (mApp && ds <= today ? '<span class="rv-add">＋ 입력</span>' : '<span class="rv-da"></span>'))
          + '</button>';
      });
    });
    html += '</div>';
    html += rvEditorHTML();
    html += '</section>';
    return html;
  }

  /* ── 인라인 수기 입력·수정 (달력 바로 아래 1줄) — 숫자 1칸 + ↩ 복구 + 저장 ── */
  function rvEdPreview(v) {
    var ds = RV.editDay, sid = RV.seller;
    var cur = rvAmtEff(ds, sid);
    var val = (v == null) ? cur : v;
    return rvMonthSum(RV.month, sid) - cur + val;
  }
  function rvEditorHTML() {
    var ds = RV.editDay;
    if (!ds) return '';
    var p = parts(ds);
    var auto = rvAmt(ds, 'all');
    var val = rvManHas(ds) ? rvManVal(ds) : auto;
    var html = '<div class="rv-ed" id="rvEd">';
    html += '<div class="rv-ed-l1"><span class="rv-ed-date">✏️ ' + p.m + '/' + p.d + ' (' + rvWdNames()[rvWd(ds)] + ') 매출</span>'
      + '<span class="rv-ed-orig">' + (auto ? '원래 자동 집계 <b>' + money(auto) + '원</b>' : '원래 자동 집계 없음') + '</span></div>';
    html += '<div class="rv-ed-row"><div class="rv-ed-field"><input id="rvEdInput" type="text" inputmode="numeric" autocomplete="off" value="' + (val ? money(val) : '') + '" placeholder="금액" aria-label="' + p.m + '/' + p.d + ' 매출 금액"><span class="unit">원</span></div>'
      + '<button type="button" class="rv-ed-btn rv-ed-restore" data-act="rvedrestore">↩ 복구</button>'
      + '<button type="button" class="rv-ed-btn rv-ed-save" data-act="rvedsave">저장</button></div>';
    html += '<div class="rv-ed-prev">반영 후 ' + esc(rvMonthLabel(RV.month)) + ' 합계 <b id="rvEdPrev">' + money(rvEdPreview(val)) + '원</b></div>';
    html += '</div>';
    return html;
  }
  function rvEdInput(el) {
    var raw = String(el.value || '').replace(/[^0-9]/g, '').slice(0, 12);
    var v = raw ? parseInt(raw, 10) : 0;
    el.value = raw ? money(v) : '';
    var pv = document.getElementById('rvEdPrev');
    if (pv) pv.textContent = money(rvEdPreview(raw ? v : null)) + '원';
  }
  function rvEdOpen(ds) {
    if (!ds) return;
    if (RV.editDay === ds) { RV.editDay = ''; render(); return; }
    if (!rvManApplies(RV.seller)) { toast('수기 매출은 전체 매출에서 입력할 수 있어요'); return; }
    RV.editDay = ds;
    render();
    setTimeout(function () {
      var inp = document.getElementById('rvEdInput');
      if (inp) { try { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {} }
    }, 30);
  }
  function rvEdSave() {
    var ds = RV.editDay; if (!ds) return;
    var inp = document.getElementById('rvEdInput');
    var raw = String((inp && inp.value) || '').replace(/[^0-9]/g, '');
    var v = raw ? parseInt(raw, 10) : 0;
    if (!v) { toast('금액을 입력해 주세요'); if (inp) { try { inp.focus(); } catch (e) {} } return; }
    var auto = rvAmt(ds, 'all');
    rvPushUndo();
    if (v === auto) delete RV.manual[ds]; else RV.manual[ds] = v;
    rvManSave();
    RV.editDay = '';
    render();
    toast(v === auto ? '자동 집계와 같아서 수기를 지웠어요' : '✏️ ' + parts(ds).m + '/' + parts(ds).d + ' 매출 ' + money(v) + '원 저장');
  }
  function rvEdRestore() {
    var ds = RV.editDay; if (!ds) return;
    var had = rvManHas(ds), auto = rvAmt(ds, 'all');
    if (had) { rvPushUndo(); delete RV.manual[ds]; rvManSave(); }
    RV.editDay = '';
    render();
    if (!had) { toast('바뀐 수기 입력이 없어요'); return; }
    toast(auto ? '↩ 원래 자동 집계로 복구했어요' : '↩ 수기 입력을 지웠어요');
  }

  /* ── 그리기: ③ 선택 날짜/기간 상세 (안 고르면 안내 문구) ── */
  function rvSellerRowHtml(label, amt, n, total, gone) {
    var pct = total ? Math.round(amt / total * 100) : 0;
    return '<div class="rv-sl-row"><div class="rv-sl-av">' + esc(rvFirst(label)) + '</div>'
      + '<div class="rv-sl-n"><div class="rv-sl-nm">' + esc(label) + (gone ? ' <i>(삭제됨)</i>' : '') + '</div>'
      + '<div class="rv-sl-bar"><i style="width:' + pct + '%"></i></div></div>'
      + '<div class="rv-sl-am">' + esc(money(amt) + '원') + '<span>' + pct + '% · ' + n + '건</span></div></div>';
  }
  function rvDetailCard() {
    var html = '<section class="rv-card rv-detail" id="rvDetailCard">';
    if (!RV.selStart) {
      return html + '<div class="rv-d-empty">달력에서 날짜를 누르면 그날 매출과 판매정산표가 보여요</div></section>';
    }
    var lo = RV.selStart, hi = RV.selEnd || RV.selStart;
    if (hi < lo) { var t0 = lo; lo = hi; hi = t0; }
    var isRange = lo !== hi, isAll = RV.seller === 'all', sid = RV.seller;
    var wd = rvWdNames();
    var tag = isAll ? '<span class="rv-d-tag all">전체</span>' : '<span class="rv-d-tag">' + esc(rvShortName(rvSellerNameRaw(sid))) + '</span>';
    var clear = isRange ? '<button type="button" class="rv-d-clear" id="rvClearRange" data-act="rvclear">✕ 기간 해제</button>' : '';
    if (!isRange) {
      var recs = rvRecs(lo, sid), amt = rvSum(recs);
      html += '<div class="rv-d-head"><span class="rv-d-date">' + esc(rvMdLabel(lo)) + ' (' + wd[rvWd(lo)] + ')</span>' + tag + clear + '</div>';
      html += '<div class="rv-d-amt">' + money(amt) + '<small>원</small></div>';
      if (isAll) {
        html += '<div class="rv-d-sub">총 <b>' + recs.length + '</b>건 · 손님 <b>' + rvCustCount(recs, true) + '</b>명</div>';
        var rows = [], seen = {};
        rvSellerList().forEach(function (s) { var row = { id: s.id, name: rvShortName(s.name), amt: 0, n: 0, gone: false }; rows.push(row); seen[s.id] = row; });
        recs.forEach(function (x) {
          var id = rvSellerOf(x);
          if (!seen[id]) { seen[id] = { id: id, name: rvShortName(rvSellerNameRaw(id)), amt: 0, n: 0, gone: true }; rows.push(seen[id]); }
          seen[id].amt += amtOf(x); seen[id].n += 1;
        });
        rows.sort(function (a, b) { return b.amt - a.amt; });
        html += '<div class="rv-sl-rows">' + rows.map(function (r) { return rvSellerRowHtml(r.name, r.amt, r.n, amt, r.gone); }).join('') + '</div>';
      } else {
        html += '<div class="rv-d-sub"><b>' + recs.length + '</b>건 · 손님 <b>' + rvCustCount(recs, false) + '</b>명</div>';
        if (!recs.length) html += '<div class="rv-d-empty">이 날은 매출이 없어요</div>';
        else {
          var list = rvSortRows(recs);
          html += '<div class="rv-d-tcap">판매정산표<span>' + recs.length + '건</span></div>';
          html += '<table class="rv-d-tbl"><colgroup><col style="width:34px"><col><col style="width:100px"></colgroup><thead><tr><th>번호</th><th>손님</th><th class="r">금액</th></tr></thead><tbody>';
          list.forEach(function (x) {
            html += '<tr><td class="rv-no">' + esc(x.no || '-') + '</td><td class="rv-nm">' + esc(rvCustName(x)) + '</td><td class="r rv-amt">' + money(amtOf(x)) + '</td></tr>';
          });
          html += '</tbody><tfoot><tr><td colspan="2">합계 ' + recs.length + '건</td><td class="r rv-amt">' + money(amt) + '</td></tr></tfoot></table>';
        }
      }
    } else {
      var total = 0, allRows = [], dayN = 0, daysHtml = '';
      var cur = lo, guard = 0;
      while (cur <= hi && guard++ < 62) {
        var rr = rvRecs(cur, sid), a2 = rvSum(rr);
        total += a2; allRows = allRows.concat(rr); dayN++;
        daysHtml += '<div class="rv-rng-row"><span class="rv-rd">' + rvMD(cur) + ' (' + wd[rvWd(cur)] + ')</span>'
          + '<span class="rv-rc">' + rr.length + '건</span><span class="rv-ra">' + money(a2) + '원</span></div>';
        cur = rvNextDate(cur);
      }
      html += '<div class="rv-d-head"><span class="rv-d-date">' + esc(rvRangeLabel(lo, hi)) + '</span>' + tag + clear + '</div>';
      html += '<div class="rv-d-amt">' + money(total) + '<small>원</small></div>';
      html += '<div class="rv-d-sub"><b>' + dayN + '</b>일 · <b>' + allRows.length + '</b>건 · 손님 <b>' + rvCustRange(lo, hi, sid) + '</b>명</div>';
      html += '<div class="rv-d-tcap">기간 판매정산표<span>' + dayN + '일</span></div>';
      html += '<div class="rv-rng-rows">' + daysHtml
        + '<div class="rv-rng-row total"><span class="rv-rd">합계</span><span class="rv-rc">' + allRows.length + '건</span><span class="rv-ra">' + money(total) + '원</span></div></div>';
    }
    html += '</section>';
    return html;
  }

  /* ── 그리기: ④ 월 매출 + 1~5주차 (수기 반영 · 수기 주차 ✏️ 표시) ── */
  function rvWkCard() {
    var sid = RV.seller, mApp = rvManApplies(sid);
    var total = rvMonthSum(RV.month, sid);
    var ws = rvWeeksOf(RV.month);
    var mKeys = rvManMonthKeys(RV.month);
    var manN = mApp ? mKeys.length : 0;
    var autoTot = rvMonthSumAuto(RV.month, sid);
    var hand = total - autoTot;
    var html = '<section class="rv-card rv-wk-card" id="rvWkCard">';
    html += '<div class="rv-wk-top"><span class="rv-wk-ttl" id="rvWkTtl">' + esc(rvMonthLabel(RV.month)) + ' 매출</span>'
      + (manN ? '<span class="rv-wk-tag man" id="rvWkTag">자동 집계 + 수기 반영</span>'
        : '<span class="rv-wk-tag' + (sid === 'all' ? ' all' : '') + '" id="rvWkTag">' + esc(sid === 'all' ? '전체' : rvShortName(rvSellerNameRaw(sid))) + '</span>')
      + (mKeys.length ? '<button type="button" class="rv-wk-reset" id="rvManReset" data-act="rvmanreset" aria-label="수기 입력 초기화">↺ 초기화</button>' : '')
      + '</div>';
    html += '<div class="rv-wk-total" id="rvWkTotal">' + money(total) + '<small>원</small></div>';
    if (manN) html += '<div class="rv-wk-sub" id="rvWkSub">자동 ' + money(autoTot) + ' + 수기 <b>' + (hand < 0 ? '-' : '+') + money(Math.abs(hand)) + '</b>원</div>';
    html += '<div class="rv-wk-list" id="rvWkList">';
    ws.forEach(function (w, i) {
      var v = rvWeekSum(RV.month, i, sid);
      var isNow = w.cells.indexOf(TODAY) >= 0;
      var wMan = manN && w.cells.some(function (ds) { return ds && rvManHas(ds); });
      html += '<button type="button" class="rv-wk-row' + (i === RV.week ? ' on' : '') + (v ? '' : ' zero') + (wMan ? ' manual' : '') + '" data-act="rvweek" data-wk="' + i + '">'
        + '<span class="rv-wk-n">' + (i + 1) + '주차</span><span class="rv-wk-r">' + esc(rvRangeShort(w)) + '</span>'
        + (wMan ? '<span class="rv-wk-flag">수기</span>' : '')
        + (isNow ? '<span class="rv-wk-now">이번 주</span>' : '')
        + '<span class="rv-wk-a">' + (v ? (wMan ? '<span class="rv-wp">✏️</span>' : '') + money(v) : '—') + '</span></button>';
    });
    html += '</div></section>';
    return html;
  }

  /* ── 그리기: ⑤ 수수료 계산기 + ⑥ 셀러 관리 ── */
  function rvSellerMgmtHTML(sellers) {
    var html = '<div class="rv-sm" id="rvSm"><div class="rv-sm-head" id="rvSmTtl">👥 셀러 관리</div>'
      + '<div class="rv-sm-btns"><button type="button" class="rv-sm-btn rv-sm-add" id="rvAddSellerBtn" data-act="rvaddtoggle">＋ 셀러 등록</button>'
      + '<button type="button" class="rv-sm-btn rv-sm-del" id="rvDelSellerBtn" data-act="rvdeltoggle">🗑 셀러 삭제</button></div>';
    if (RV.addOpen) {
      html += '<div class="rv-sm-box" id="rvAddBox"><input id="rvAddName" type="text" maxlength="20" autocomplete="off" placeholder="새 셀러 이름" aria-label="새 셀러 이름">'
        + '<div class="rv-sm-acts"><button type="button" id="rvAddCancel" data-act="rvaddcancel">취소</button><button type="button" id="rvAddOk" class="ok" data-act="rvaddok">등록</button></div></div>';
    }
    if (RV.delOpen) {
      html += '<div class="rv-sm-box" id="rvDelBox">';
      if (RV.delConfirm) {
        var nmc = rvShortName(rvSellerNameRaw(RV.delConfirm));
        html += '<div class="rv-sm-conf"><div class="rv-conf-q">' + esc(nmc) + ' 셀러를 삭제할까요?</div>'
          + '<div class="rv-conf-n">지난 매출 기록은 그대로 남고, 셀러 목록과 계산기에서만 빠져요. 나중에 복구할 수 있어요.</div>'
          + '<div class="rv-conf-acts"><button type="button" data-act="rvdelcancel">취소</button><button type="button" class="rv-sm-danger" data-act="rvdelok" data-sid="' + esc(RV.delConfirm) + '">삭제</button></div></div>';
      } else {
        sellers.forEach(function (sl) {
          html += '<div class="rv-sm-row"><span class="rv-sm-nm">' + esc(sl.name) + '</span>'
            + (sl.id === 's1' ? '<span class="rv-sm-base">기본</span>' : '<button type="button" class="rv-sm-x" data-act="rvdelsel" data-sid="' + esc(sl.id) + '">삭제</button>')
            + '</div>';
        });
      }
      html += '</div>';
    }
    var dels = rvDeletedSellers();
    if (dels.length) {
      html += '<div class="rv-sm-rest" id="rvRestoreBox"><div class="rv-sm-restt">삭제한 셀러</div>';
      dels.forEach(function (d) {
        html += '<div class="rv-sm-row"><span class="rv-sm-nm">' + esc(d.name) + '</span><button type="button" class="rv-sm-restore" data-act="rvrestore" data-sid="' + esc(d.id) + '">↩️ 복구</button></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    return html;
  }
  function rvFeeCard() {
    var ws = rvWeeksOf(RV.month);
    var wk = ws[RV.week] || ws[0];
    var wkName = rvMonthLabel(RV.month) + ' ' + (RV.week + 1) + '주차 (' + rvRangeShort(wk) + ')';
    var sellers = rvSellerList();
    var html = '<section class="rv-card rv-fee-card" id="rvFeeCard">';
    html += '<div class="rv-fee-head"><span class="rv-fee-ttl" id="rvFeeTtl">💰 수수료 계산기</span><span class="rv-fee-tag" id="rvFeeTag">수수료율 직접 입력</span></div>';
    html += '<div class="rv-fee-week" id="rvFeeWeek">주급 기준 · ' + esc(wkName) + ' / 월급 기준 · ' + esc(rvMonthLabel(RV.month)) + ' 전체</div>';
    html += '<div id="rvFeeList">';
    var sumW = 0, sumM = 0;
    sellers.forEach(function (s) {
      var wAmt = rvWeekSum(RV.month, RV.week, s.id), mAmt = rvMonthSum(RV.month, s.id);
      var rate = rvRateGet(s.id);
      var wPay = Math.round(wAmt * rate / 100), mPay = Math.round(mAmt * rate / 100);
      sumW += wPay; sumM += mPay;
      html += '<div class="rv-fee-item" data-sid="' + esc(s.id) + '">'
        + '<div class="rv-fi-top"><span class="rv-fi-name">' + esc(s.name) + '</span>'
        + '<span class="rv-fi-rate">수수료 <input type="number" inputmode="numeric" min="0" max="100" step="1" data-rv-rate="' + esc(s.id) + '" aria-label="' + esc(s.name) + ' 수수료 %" value="' + rate + '">%</span></div>'
        + '<div class="rv-fi-line"><span class="rv-fl-lb">주급</span><span class="rv-fl-ex" data-k="we">' + money(wAmt) + ' × ' + rate + '%</span><b class="rv-fl-am" data-k="wa">' + money(wPay) + '원</b></div>'
        + '<div class="rv-fi-line"><span class="rv-fl-lb">월급</span><span class="rv-fl-ex" data-k="me">' + money(mAmt) + ' × ' + rate + '%</span><b class="rv-fl-am" data-k="ma">' + money(mPay) + '원</b></div>'
        + '</div>';
    });
    html += '</div>';
    html += '<div class="rv-fee-sum" id="rvFeeSum"><span>주급 합계</span><b>' + money(sumW) + '원</b><span class="mid">월급 합계</span><b>' + money(sumM) + '원</b></div>';
    html += rvSellerMgmtHTML(sellers);
    html += '</section>';
    return html;
  }
  /* 수수료율 입력 중 — 화면을 다시 그리지 않고 숫자만 바로 갱신 */
  function rvFeeMath() {
    if (!RV.byDate) rvBuildIndex();
    var sumW = 0, sumM = 0;
    var items = document.querySelectorAll('#rvFeeList .rv-fee-item');
    Array.prototype.forEach.call(items, function (item) {
      var sid = item.getAttribute('data-sid');
      var inp = item.querySelector('input[data-rv-rate]');
      var rate = rvRateGet(sid);
      if (inp) rate = Math.max(0, Math.min(100, Number(inp.value) || 0));
      var wAmt = rvWeekSum(RV.month, RV.week, sid), mAmt = rvMonthSum(RV.month, sid);
      var wPay = Math.round(wAmt * rate / 100), mPay = Math.round(mAmt * rate / 100);
      sumW += wPay; sumM += mPay;
      var e1 = item.querySelector('[data-k="we"]'); if (e1) e1.textContent = money(wAmt) + ' × ' + rate + '%';
      var a1 = item.querySelector('[data-k="wa"]'); if (a1) a1.textContent = money(wPay) + '원';
      var e2 = item.querySelector('[data-k="me"]'); if (e2) e2.textContent = money(mAmt) + ' × ' + rate + '%';
      var a2 = item.querySelector('[data-k="ma"]'); if (a2) a2.textContent = money(mPay) + '원';
    });
    var fs = document.getElementById('rvFeeSum');
    if (fs) fs.innerHTML = '<span>주급 합계</span><b>' + money(sumW) + '원</b><span class="mid">월급 합계</span><b>' + money(sumM) + '원</b>';
  }
  function rvAddSeller() {
    var inp = document.getElementById('rvAddName');
    var name = String((inp && inp.value) || '').trim().slice(0, 20);
    if (!name) { toast('셀러 이름을 넣어 주세요'); return; }
    var s = rvSellersObj(), dup = false;
    Object.keys(s).forEach(function (k) {
      if (/^s\d+Name$/.test(k) && String(s[k] || '').trim().toLowerCase() === name.toLowerCase()) dup = true;
    });
    if (dup) { toast('이미 있는 셀러 이름이에요'); return; }
    var n = 1;
    while (s['s' + n + 'Name'] != null || s['s' + n + 'Rate'] != null || s['s' + n + 'Del'] != null) n++;
    rvPushUndo();
    s['s' + n + 'Name'] = name;
    s['s' + n + 'Rate'] = 100;
    save('kv');
    RV.addOpen = false; RV.delOpen = false;
    render();
    toast(rvShortName(name) + ' 셀러를 등록했어요');
  }
  function rvDeleteSeller(sid) {
    if (!sid || sid === 's1') return;
    var s = rvSellersObj();
    if (!s[sid + 'Name']) return;
    var nm = rvShortName(s[sid + 'Name']);
    rvPushUndo();
    s[sid + 'Del'] = true;
    save('kv');
    if (RV.seller === sid) RV.seller = 'all';
    RV.delConfirm = '';
    render();
    toast(nm + ' 셀러를 삭제했어요 · 아래에서 복구할 수 있어요');
  }
  function rvRestoreSeller(sid) {
    if (!sid) return;
    var s = rvSellersObj();
    if (!s[sid + 'Del']) return;
    var nm = rvShortName(s[sid + 'Name'] || sid);
    rvPushUndo();
    delete s[sid + 'Del'];
    save('kv');
    render();
    toast(nm + ' 셀러를 복구했어요');
  }

  /* ── 그리기: ⑦ ⚙️ 셀러 설정 · 기간 검색 · 판매 목록 (접힘) ── */
  function rvOldFold() {
    var html = '<section class="rv-card rv-old" id="rvOld">'
      + '<button type="button" class="rv-old-sum" id="rvOldSum" data-act="rvoldtoggle" aria-expanded="' + (RV.oldOpen ? 'true' : 'false') + '"><span>⚙️ 셀러 설정 · 기간 검색 · 판매 목록</span><span class="rv-old-ar">' + (RV.oldOpen ? '▴' : '▾') + '</span></button>';
    if (!RV.oldOpen) return html + '</section>';
    html += '<div class="rv-old-body" id="rvOldBody">';
    html += '<div class="rv-search"><span class="rs-lb">📅 날짜 · 기간 검색</span>'
      + '<div class="rs-row"><input type="date" id="rvFrom" class="rs-date" aria-label="시작일" value="' + esc(RV.rangeFrom || '') + '"><span class="rs-tilde">~</span><input type="date" id="rvTo" class="rs-date" aria-label="종료일" value="' + esc(RV.rangeTo || '') + '"></div>'
      + '<div class="rs-btns"><button type="button" class="rv-mini primary" id="rvGoBtn" data-act="rvrangego">조회</button><button type="button" class="rv-mini" id="rvResetBtn" data-act="rvrangereset">초기화</button></div></div>';
    var lo, hi, useRange = RV.rangeOn && RV.rangeFrom;
    if (useRange) { lo = RV.rangeFrom; hi = RV.rangeTo || RV.rangeFrom; if (hi < lo) { var t0 = lo; lo = hi; hi = t0; } }
    else {
      var y = +RV.month.slice(0, 4), m = +RV.month.slice(5, 7);
      lo = RV.month + '-01'; hi = RV.month + '-' + rvPad2(new Date(y, m, 0).getDate());
    }
    var list = D.sales.filter(function (x) { return x && !x.canceled && x.date >= lo && x.date <= hi; });
    var byDate = {}; list.forEach(function (x) { (byDate[x.date] = byDate[x.date] || []).push(x); });
    var dates = Object.keys(byDate).sort().reverse();
    var total = list.reduce(function (a, x) { return a + amtOf(x); }, 0);
    html += '<div class="rev-note"><span>' + (useRange ? '기간 ' + esc(lo) + ' ~ ' + esc(hi) : esc(rvYearMonthLabel(RV.month)) + ' 전체') + '</span><span>' + list.length + '건</span><b>' + money(total) + '원</b></div>';
    if (!dates.length) html += '<div class="rv-d-empty">이 기간에 매출이 없어요</div>';
    dates.forEach(function (ds) {
      var recs = byDate[ds], amt = rvSum(recs), open = !!RV.openDays[ds];
      var by = {}; recs.forEach(function (x) { var id = rvSellerOf(x); by[id] = (by[id] || 0) + amtOf(x); });
      html += '<div class="rv-day">';
      html += '<div class="rv-day-row"><span class="rd-date">' + esc(ds) + '</span><span class="rd-wd">' + rvWdNames()[rvWd(ds)] + '</span><span class="rd-meta">' + recs.length + '건 · <b>' + money(amt) + '원</b></span><button type="button" class="rd-toggle' + (open ? ' on' : '') + '" data-act="rvdaytoggle" data-d="' + ds + '">상세 ' + (open ? '▴' : '▾') + '</button></div>';
      html += '<div class="rd-badges">' + Object.keys(by).sort(function (p, q) { return by[q] - by[p]; }).map(function (id) { return '<span class="rd-badge">' + esc(sellerName(id)) + ' <b>' + money(by[id]) + '</b>원</span>'; }).join('') + '</div>';
      if (open) {
        var sorted = rvSortRows(recs);
        html += '<table class="rv-d-tbl rv-day-tbl"><colgroup><col style="width:40px"><col><col style="width:52px"><col style="width:80px"></colgroup><thead><tr><th>번호</th><th>손님</th><th>셀러</th><th class="r">금액</th></tr></thead><tbody>';
        sorted.forEach(function (x) { html += '<tr><td class="rv-no">' + esc(x.no || '-') + '</td><td class="rv-nm">' + esc(rvCustName(x)) + '</td><td>' + esc(sellerName(rvSellerOf(x))) + '</td><td class="r rv-amt">' + money(amtOf(x)) + '</td></tr>'; });
        html += '</tbody></table>';
      }
      html += '</div>';
    });
    html += '<div class="rv-set"><div class="rv-set-ttl">👤 셀러 설정 (이름 · 정산율)</div>';
    rvSellerList().forEach(function (sl) {
      html += '<div class="rv-set-row"><input class="rv-set-name" data-rv-sname="' + esc(sl.id) + '" type="text" autocomplete="off" aria-label="셀러 이름" value="' + esc(rvSellerNameRaw(sl.id)) + '"><span class="rv-set-rate"><input type="number" inputmode="numeric" min="0" max="100" step="1" data-rv-srate="' + esc(sl.id) + '" aria-label="정산율 %" value="' + esc(sl.rate) + '">%</span></div>';
    });
    html += '</div></div></section>';
    return html;
  }

  function viewTab5() {
    if (!SET.owner) return viewTab5Locked();
    if (!/^\d{4}-\d{2}$/.test(RV.month || '')) RV.month = String(TODAY).slice(0, 7);
    rvBuildIndex();
    var sellers = rvSellerList();
    if (RV.seller !== 'all' && !sellers.some(function (s) { return s.id === RV.seller; })) RV.seller = 'all';
    var ws = rvWeeksOf(RV.month);
    if (RV.week == null || !(RV.week >= 0) || RV.week >= ws.length) RV.week = rvDefaultWeek();
    state.calMonth = { y: +RV.month.slice(0, 4), m: +RV.month.slice(5, 7) };
    var d = state.date, st = dayStats(d);
    var html = '<div class="slimbar"><span class="sd">' + mdLabel(d) + ' 매출</span><b class="sv">' + money(st.total) + '<small>원</small></b><span class="sc">· ' + st.n + '건 · ' + st.cust + '명</span><button class="menub" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += headerHTML();
    html += '<div class="titlebar" style="min-height:24px"><span class="staff own">' + t('owner') + '</span><span class="muted" style="font-size:11.5px;font-weight:900">5. 매출·셀러</span><span class="testchip" style="margin-left:auto">🧪 테스트 사본</span></div>';
    html += '<div class="modebar"><div class="mtxt">🔓 <b>사장님 모드</b> — 매출 · 셀러 실적까지 보여요</div><button class="obtn" data-act="lockbtn">🔒 잠금</button></div>';
    html += '<div class="rv" id="rvRoot">' + rvTodayCard() + rvCalCard() + rvWkCard() + rvFeeCard() + rvOldFold() + '</div>';
    html += '<div style="height:96px"></div>';
    html += '<div class="botbar has-fix"><button class="bb-ghost' + (RV.undo.length ? '' : ' rv-undo-off') + '" data-act="rvundo">↶ 되돌리기</button><button class="bb-main bb-dark" data-act="sellerboard">📋 셀러 정산 보드</button></div>';
    return html;
  }
  function viewTab5Locked() {
    var html = headerHTML() + calbarHTML();
    html += '<div class="titlebar"><h2>📈 ' + esc(t('salesTab')) + '</h2><button class="menub big" data-act="go" data-v="hub">≡ 메뉴</button></div>';
    html += '<div class="lockpanel"><div class="lk">🔒</div><b>사장님 전용 화면이에요</b><p>매출 · 셀러 정산은 사장님 모드에서만 열려요.<br>사장님 비밀번호(4자리)를 입력하면 열려요.</p>'
      + '<button class="obtn" data-act="pin" data-for="owner">🔑 사장님 모드로 열기</button></div>';
    html += '<div class="noticebox">🔒 직원 모드에서는 정산서 · 최근 내역 · 실시간 매출까지만 보여요<small>5번 매출·셀러는 사장님만 · 테스트 사본이라 실제 데이터에는 영향 없음</small></div>';
    return html;
  }

  /* ── 14. 시트(모달) ───────────────────────────────────────── */
  function openSheet(title, body, cls) {
    $('#modalRoot').innerHTML = '<div class="ov" data-act="ovclose"><div class="sheet ' + (cls || '') + '" role="dialog" aria-modal="true"><div class="sh-h"><b>' + title + '</b><button class="sh-x" data-act="closemodal" aria-label="닫기">✕</button></div><div class="sh-b">' + body + '</div></div></div>';
  }
  function closeModal() { $('#modalRoot').innerHTML = ''; state.pinFor = ''; state.resetArmed = false; state.infoKey = ''; state.zoom = null; }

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
    state.c1q = ''; state.aiFilter = 'all'; state.v45Open = false; state.sel = {}; state.editCust = '';
    state.calMonth = { y: parts(TODAY).y, m: parts(TODAY).m };
    state.form = { no: '', tt: '', fb: '', amt: '', autoNo: true, seller: 's1' };
    state.t3 = { fb: '', text: '', cap: false };
    RV.manual = {}; lsSetRaw('manual_sales', {});
    rvResetState();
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
        : '<div class="rec-empty">발송요청 표시된 고객이 없어요</div><div class="infobox">1번 정산서 화면에서 <b>🚚 발송요청</b>을 누르면 여기 모여요.</div>';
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
  function sndQueue(g, pick) {
    var id = normKey(g.key);
    var e = D.aiq[id] || {};
    D.aiq[id] = Object.assign({}, e, {
      key: g.key, date: state.date, status: 'queued', failReason: '', cand: [], pick: pick || '',
      total: g.total, subtotal: g.sum, shipFee: g.shipFee,
      nos: g.items.map(function (x) { return x.no || '-'; }).join(', '),
      count: g.items.length, sig: groupSig(g), fb: g.fb || '', tt: g.tt || '', updatedAt: Date.now()
    });
    save('aiq');
  }
  function sndBulk() {
    var keys = Object.keys(state.sel).filter(function (k) { return state.sel[k]; });
    if (!keys.length) { toast(t('snd_no_sel')); return; }
    var n = 0;
    keys.forEach(function (k) { var g = findCustGroup(k); if (g) { sndQueue(g); n++; } });
    state.sel = {};
    toast(t('snd_bulk_toast').replace('{n}', n));
    render();
  }
  function sndRetry(key) {
    var g = findCustGroup(key); if (!g) return;
    var e = aiEntryOf(g) || {};
    var cand = sndCandsOf(e);
    if (cand.length) { openSndPick(g, cand); return; }
    sndQueue(g);
    toast(t('snd_q_toast'));
    render();
  }
  function openSndPick(g, cand) {
    var nm = (g.fb && g.fb !== '-') ? g.fb : (g.tt || '-');
    var body = '<div class="infobox">' + esc(t('snd_pick_sub').replace('{name}', nm).replace('{n}', cand.length)) + '</div>'
      + cand.map(function (room, i) { return '<button type="button" class="snd-pickroom" data-act="sndpick" data-k="' + esc(g.key) + '" data-rn="' + esc(room) + '">' + esc(room) + '<span>›</span></button>'; }).join('');
    openSheet(esc(t('snd_pick_ttl')), body);
  }
  function sndPickRoom(key, room) {
    var g = findCustGroup(key); if (!g) { closeModal(); return; }
    closeModal();
    sndQueue(g, room);
    toast(t('snd_q_toast'));
    render();
  }
  function openCustEdit(key) {
    var g = findCustGroup(key); if (!g || g.phantom) return;
    state.editCust = key;
    var body = '<div class="infobox">번호 · 금액 · 틱톡 이름을 고칠 수 있어요 (테스트 사본에만 저장)</div>'
      + '<div class="fld"><label>틱톡</label><div class="inbox"><span>🎵</span><input id="ceTt" autocomplete="off" value="' + esc(g.tt || '') + '"></div></div>';
    g.items.forEach(function (s) {
      body += '<div class="ce-item"><div class="fld"><label>상품번호</label><div class="inbox"><span>#</span><input data-ce-no="' + esc(s.id) + '" inputmode="numeric" value="' + esc(s.no || '') + '"></div></div>'
        + '<div class="fld"><label>금액</label><div class="inbox"><span>₩</span><input data-ce-amt="' + esc(s.id) + '" inputmode="numeric" value="' + esc(amtOf(s)) + '"></div></div></div>';
    });
    body += '<button class="bigbtn" data-act="csave" data-k="' + esc(key) + '">저장</button>';
    openSheet('✏️ 수정 · ' + esc(g.tt || g.fb || ''), body);
  }
  function saveCustEdit(key) {
    var g = findCustGroup(key); if (!g) { closeModal(); return; }
    var ttIn = $('#ceTt'); var ttV = ttIn ? String(ttIn.value || '').trim() : null;
    var upd = [];
    for (var i = 0; i < g.items.length; i++) {
      var s = g.items[i];
      var noI = document.querySelector('[data-ce-no="' + s.id + '"]');
      var amtI = document.querySelector('[data-ce-amt="' + s.id + '"]');
      var noV = noI ? String(noI.value || '').trim() : s.no;
      var amtV = amtI ? parseAmt(amtI.value) : amtOf(s);
      if (amtV === null) { toast('금액을 숫자로 입력해 주세요'); return; }
      upd.push({ s: s, no: noV, amt: amtV });
    }
    upd.forEach(function (u) { if (u.no) u.s.no = u.no; u.s.amount = u.amt; if (ttV !== null) u.s.tt = ttV; u.s.editedAt = nowIso(); });
    save('sales');
    closeModal(); toast('✏️ 수정 저장됨 (테스트 사본)');
    render();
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
    var ym = /^\d{4}-\d{2}$/.test(RV.month || '') ? RV.month : String(TODAY).slice(0, 7);
    var by = +ym.slice(0, 4), bm = +ym.slice(5, 7);
    var mSales = D.sales.filter(function (s) { return !s.canceled && String(s.date || '').slice(0, 7) === ym; });
    var sl = sellerList();
    var agg = {}; sl.forEach(function (x) { agg[x.id] = { n: 0, sum: 0 }; });
    mSales.forEach(function (s) { var id = s.seller || 's1'; if (!agg[id]) agg[id] = { n: 0, sum: 0 }; agg[id].n++; agg[id].sum += amtOf(s); });
    var mTotal = mSales.reduce(function (a, s) { return a + amtOf(s); }, 0);
    var body = '<div class="infobox">📋 ' + by + '년 ' + bm + '월 셀러 정산 (테스트 사본) · 전체 ' + won(mTotal) + '</div>';
    if (!sl.some(function (x) { return agg[x.id] && agg[x.id].sum; })) {
      var hasAny = Object.keys(agg).some(function (id) { return agg[id].sum > 0; });
      if (!hasAny) body += '<div class="rec-empty">이 달에 셀러별 매출이 없어요</div>';
    }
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
    /* 최근 내역 스크롤 상자(#recScroll)는 다시 그려도 보던 위치를 그대로 지킨다 (원본 dream-sales 와 같음) */
    var recEl0 = $('#recScroll');
    var recTop = (recEl0 && prevView === state.view) ? recEl0.scrollTop : 0;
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
    /* 전 탭(1~5) 공통 — 스크롤해도 화면 아래 오른쪽에 고정된 ≡ 메뉴 (허브에서는 숨김) */
    var fixmenu = state.view !== 'hub' ? '<button type="button" class="menub fixmenu" data-act="go" data-v="hub" aria-label="1~5 메뉴">≡ 메뉴</button>' : '';
    screen.innerHTML = '<div class="wrap' + (state.view === 'hub' ? ' hub' : '') + '">' + html + fixmenu + '</div>';
    state._rendered = state.view;
    if (prevView === state.view) window.scrollTo(0, sy); else window.scrollTo(0, 0);
    if (recTop) { var recEl1 = $('#recScroll'); if (recEl1) recEl1.scrollTop = recTop; }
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
      case 'edit': state.edit = { id: el.getAttribute('data-id'), f: el.getAttribute('data-f') }; state.confirmDel = ''; render(); setTimeout(function () { var i = $('#editInput'); if (i) { try { i.focus({ preventScroll: true }); i.select(); } catch (e) {} } }, 20); break;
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
      case 'a4': openA4(); break;
      case 't3clear': {
        state.t3q = ''; var t3i = $('#t3Q'); if (t3i) t3i.value = '';
        t3Repaint();
        setTimeout(function () { var ti = $('#t3Q'); if (ti) { try { ti.focus({ preventScroll: true }); } catch (e) {} } }, 20);
        break;
      }
      case 'sndaif': state.aiFilter = el.getAttribute('data-f') || 'all'; state.sel = {}; render(); break;
      case 'sndv45': state.v45Open = !state.v45Open; render(); break;
      case 'sndbulk': sndBulk(); break;
      case 'sndretry': sndRetry(el.getAttribute('data-k')); break;
      case 'sndcopy': { var gc = findCustGroup(el.getAttribute('data-k')); if (gc) { if (copyText(fbSettleMsg(gc))) toast(t('snd_copy_done')); else toast('복사가 안 됐어요'); } break; }
      case 'sndpick': sndPickRoom(el.getAttribute('data-k'), el.getAttribute('data-rn')); break;
      case 'sndedit': openCustEdit(el.getAttribute('data-k')); break;
      case 'csave': saveCustEdit(el.getAttribute('data-k')); break;
      case 'excelday': openExcelDay(); break;
      case 'copytsv': if (copyText(state._a4tsv || state._packtsv || '')) toast('📋 복사됐어요'); else toast('복사가 안 됐어요 — 길게 눌러 복사해 주세요'); closeModal(); break;
      case 'pk': { var g = findGroup(el.getAttribute('data-k')); if (g) { setGroupPacked(g, !g.packed); toast(!g.packed ? '📦 포장완료' : '포장 해제'); render(); } break; }
      case 'pay': { var g2 = findGroup(el.getAttribute('data-k')); if (g2) { setGroupPaid(g2, !g2.paid); toast(!g2.paid ? '✅ 입금완료' : '⚠️ 입금확인필요로 되돌림'); render(); } break; }
      case 'ship': { var g3 = findGroup(el.getAttribute('data-k')); if (g3) { setGroupShip(g3, !g3.ship); toast(!g3.ship ? '🚚 발송요청' : '발송요청 해제'); render(); } break; }
      case 'cpfb': { var g4 = findGroup(el.getAttribute('data-k')); if (g4) { if (copyText(g4.fb || '')) toast('📋 페이스북 아이디 복사됨'); else toast('복사가 안 됐어요'); } break; }
      case 'cpsettle': { var g5 = findGroup(el.getAttribute('data-k')); if (g5) { if (copyText(fbSettleMsg(g5))) toast('💬 정산서 복사됨 (태국어)'); else toast('복사가 안 됐어요'); } break; }
      case 'cinfo': openInfoSheet(el.getAttribute('data-k')); break;
      case 'cap': state.t3.cap = !state.t3.cap; render(); break;
      case 'v45copy': {
        var fbtxt = el.getAttribute('data-q') || '';
        if (!fbtxt) break;
        if (copyText(fbtxt)) toast('📋 복사됨! / คัดลอกแล้ว!');
        else toast('복사가 막혔어요 — 길게 눌러 복사해 주세요');
        break;
      }
      case 'pk45': { var pon = pkToggle(el.getAttribute('data-k')); if (pon !== null) toast(pon ? '📦 포장완료' : '포장 해제'); render(); break; }
      case 'v40find': state.q = el.getAttribute('data-q') || ''; state.pkDay = {}; pkRepaint(); setTimeout(function () { var fi = $('#pkQ'); if (fi) { try { fi.focus({ preventScroll: true }); } catch (e) {} } }, 30); break;
      case 'v40clear': state.q = ''; state.pkDay = {}; pkRepaint(); break;
      case 'v40day': {
        var dk = el.getAttribute('data-k') || '', dd = el.getAttribute('data-d') || '';
        var kk = dk + '|' + dd, on = !state.pkDay[kk];
        if (on) state.pkDay[kk] = 1; else delete state.pkDay[kk];
        pkRepaint();
        break;
      }
      case 'v42zoom': {
        var zsrc = el.getAttribute('data-src') || '';
        if (!zsrc) { var zim = el.querySelector('img'); zsrc = (zim && zim.getAttribute('src')) || ''; }
        if (zsrc) pkOpenZoom(zsrc, el.getAttribute('data-cap') || '입금 스샷');
        break;
      }
      case 'v40zoom': {
        var psrc = el.getAttribute('data-src') || '';
        if (!psrc) { var pim = el.querySelector('img'); psrc = (pim && pim.getAttribute('src')) || ''; }
        if (psrc) pkOpenZoom(psrc, '사진');
        break;
      }
      case 'zoomclose': closeModal(); break;
      case 'addparcel': addParcel(); break;
      case 'shipdone': { var n = D.items.filter(function (x) { return isoDateOf(x.addedAt) === state.date; }).length; D.dkv.t3done[state.date] = Date.now(); save('dkv'); toast('✅ 오늘 송장 ' + n + '건 등록 완료로 표시했어요 (테스트 사본)'); render(); break; }
      case 'excel': openExcelT3(); break;
      case 'csf': state.csFilter = el.getAttribute('data-t'); render(); break;
      case 'csclear': {
        state.csQ = ''; var ci0 = $('#csQ'); if (ci0) ci0.value = '';
        csRepaint();
        setTimeout(function () { var ci = $('#csQ'); if (ci) { try { ci.focus({ preventScroll: true }); } catch (e) {} } }, 20);
        break;
      }
      case 'csdone': { var cid = el.getAttribute('data-id'); var c = D.cs.find(function (x) { return x.id === cid; }); if (c) { var cur = csDone(c); D.dkv.csdone[cid] = cur ? 0 : Date.now(); save('dkv'); var inSheet = !!$('#modalRoot').innerHTML; render(); if (inSheet) openCsArchive(); } break; }
      case 'csarch': openCsArchive(); break;
      case 'hubpill': openHubPill(el.getAttribute('data-p')); break;
      case 'calprev': state.calMonth.m--; if (state.calMonth.m < 1) { state.calMonth.m = 12; state.calMonth.y--; } render(); break;
      case 'calnext': state.calMonth.m++; if (state.calMonth.m > 12) { state.calMonth.m = 1; state.calMonth.y++; } render(); break;
      case 'calpick': calPick(el.getAttribute('data-d')); break;
      case 'sellerboard': openSellerBoard(); break;
      /* ── 5번 매출·셀러 (실제 dream-sales 화면 그대로) ── */
      case 'rvpickmenu': RV.menuOpen = !RV.menuOpen; render(); break;
      case 'rvseller': RV.seller = el.getAttribute('data-sid') || 'all'; RV.menuOpen = false; render(); break;
      case 'rvprev':
        RV.month = rvAddMonth(RV.month, -1); RV.selStart = null; RV.selEnd = null; RV.menuOpen = false; RV.week = rvDefaultWeek(); render(); break;
      case 'rvnext':
        RV.month = rvAddMonth(RV.month, 1); RV.selStart = null; RV.selEnd = null; RV.menuOpen = false; RV.week = rvDefaultWeek(); render(); break;
      case 'rvpick': {
        var rvds = el.getAttribute('data-date');
        if (!RV.selStart || RV.selEnd) { RV.selStart = rvds; RV.selEnd = null; }
        else if (RV.selStart === rvds) { RV.selEnd = null; }
        else { RV.selEnd = rvds; if (RV.selEnd < RV.selStart) { var rvt = RV.selStart; RV.selStart = RV.selEnd; RV.selEnd = rvt; } }
        render();
        break;
      }
      case 'rvclear': RV.selEnd = null; render(); break;
      case 'rvweek': RV.week = Number(el.getAttribute('data-wk')); render(); break;
      case 'rvaddtoggle':
        RV.addOpen = !RV.addOpen; RV.delOpen = false; RV.delConfirm = '';
        render();
        if (RV.addOpen) setTimeout(function () { var ai = document.getElementById('rvAddName'); if (ai) { try { ai.focus(); } catch (e) {} } }, 40);
        break;
      case 'rvaddcancel': RV.addOpen = false; render(); break;
      case 'rvaddok': rvAddSeller(); break;
      case 'rvdeltoggle': RV.delOpen = !RV.delOpen; RV.delConfirm = ''; if (RV.delOpen) RV.addOpen = false; render(); break;
      case 'rvdelsel': RV.delConfirm = el.getAttribute('data-sid') || ''; render(); break;
      case 'rvdelcancel': RV.delConfirm = ''; render(); break;
      case 'rvdelok': rvDeleteSeller(el.getAttribute('data-sid')); break;
      case 'rvrestore': rvRestoreSeller(el.getAttribute('data-sid')); break;
      case 'rvoldtoggle': RV.oldOpen = !RV.oldOpen; render(); break;
      case 'rvrangego': {
        var rf = document.getElementById('rvFrom'), rt = document.getElementById('rvTo');
        var fv = rf ? String(rf.value || '') : '', tv = rt ? String(rt.value || '') : '';
        if (!fv && !tv) { RV.rangeOn = false; RV.rangeFrom = ''; RV.rangeTo = ''; }
        else {
          if (!fv) fv = tv; if (!tv) tv = fv;
          if (fv > tv) { var swp = fv; fv = tv; tv = swp; }
          RV.rangeOn = true; RV.rangeFrom = fv; RV.rangeTo = tv;
        }
        RV.openDays = {}; render(); break;
      }
      case 'rvrangereset': RV.rangeOn = false; RV.rangeFrom = ''; RV.rangeTo = ''; RV.openDays = {}; render(); break;
      case 'rvdaytoggle': {
        var dd = el.getAttribute('data-d') || '';
        if (RV.openDays[dd]) delete RV.openDays[dd]; else RV.openDays[dd] = true;
        render(); break;
      }
      case 'rvundo': rvUndo(); break;
      /* ── 달력 수기 매출 입력·수정·복구·초기화 ── */
      case 'rvedit': rvEdOpen(el.getAttribute('data-date') || ''); break;
      case 'rvedsave': rvEdSave(); break;
      case 'rvedrestore': rvEdRestore(); break;
      case 'rvmanreset': {
        var rmk = rvManMonthKeys(RV.month);
        if (!rmk.length) { toast('지울 수기 입력이 없어요'); break; }
        var rml = rmk.map(function (ds) { return '<div class="kv"><span>' + esc(rvMD(ds) + ' (' + rvWdNames()[rvWd(ds)] + ')') + '</span><b>' + money(RV.manual[ds]) + '원</b></div>'; }).join('');
        openSheet('↺ 수기 입력 초기화', '<div class="infobox">수기 입력·수정 ' + rmk.length + '건을 모두 지우고 드림정산 자동 매출만 남길까요?</div>'
          + rml
          + '<div class="split" style="margin-top:2px"><button type="button" class="bigbtn" style="flex:1 1 0;background:#F1FAF8;color:#0B7A66;border:1.5px solid var(--mint-line);box-shadow:none" data-act="closemodal">취소</button>'
          + '<button type="button" class="bigbtn" style="flex:1 1 0" data-act="rvmanresetok">↺ 초기화</button></div>');
        break;
      }
      case 'rvmanresetok': {
        var rmk2 = rvManMonthKeys(RV.month);
        if (!rmk2.length) { closeModal(); break; }
        rvPushUndo();
        rmk2.forEach(function (ds) { delete RV.manual[ds]; });
        rvManSave();
        RV.editDay = '';
        closeModal();
        render();
        toast('↺ 수기 ' + rmk2.length + '건을 지우고 드림정산 자동 매출만 남겼어요');
        break;
      }
      /* ── 1번 고객표 발송 요약 박스(미전송·발송 완료) 클릭 ── */
      case 'sndsumunsent': {
        state.aiFilter = 'failed';
        render();
        setTimeout(function () { scrollToEl('.snd-fail', 64); }, 40);
        break;
      }
      case 'sndsumsent': {
        state.aiFilter = 'all';
        state.v45Open = true;
        render();
        setTimeout(function () { scrollToEl('#sndSentBar', 64); }, 40);
        break;
      }
    }
  }
  function scrollToEl(sel, off) {
    var el = document.querySelector(sel); if (!el) return;
    var y = el.getBoundingClientRect().top + window.scrollY - (off == null ? 60 : off);
    try { window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); } catch (e) { window.scrollTo(0, Math.max(0, y)); }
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
    var el = e.target; if (!el) return;
    if (el.getAttribute && el.getAttribute('data-rv-rate')) { rvFeeMath(); return; }
    if (!el.id) return;
    var id = el.id;
    if (id === 'rvEdInput') { rvEdInput(el); return; }
    if (id === 'v2No') state.form.no = el.value;
    else if (id === 'v2Tt') state.form.tt = el.value;
    else if (id === 'v2Fb') state.form.fb = el.value;
    else if (id === 'v2Amt') state.form.amt = el.value;
    else if (id === 't3fb') state.t3.fb = el.value;
    else if (id === 't3text') state.t3.text = el.value;
    else if (id === 'sndQ') { state.c1q = el.value; sndRepaint(); }
    else if (id === 'csQ') { state.csQ = el.value; csRepaint(); }
    else if (id === 't3Q') { state.t3q = el.value; t3Repaint(); }
    else if (id === 'pkQ') {
      state.q = el.value;
      pkRepaint();
    }
  });
  document.addEventListener('change', function (e) {
    var el = e.target; if (!el) return;
    if (el.getAttribute && el.getAttribute('data-rv-rate')) {
      var rsid = el.getAttribute('data-rv-rate');
      var rv = Math.max(0, Math.min(100, Math.round(Number(el.value) || 0)));
      el.value = String(rv);
      if (rv !== rvRateGet(rsid)) { rvPushUndo(); rvRateSet(rsid, rv); }
      rvFeeMath();
      return;
    }
    if (el.getAttribute && el.getAttribute('data-rv-sname')) {
      var nsid = el.getAttribute('data-rv-sname');
      var sObj = rvSellersObj();
      var nv = String(el.value || '').trim() || (nsid === 's2' ? 'mini' : 'dream');
      if (nv !== sObj[nsid + 'Name']) { rvPushUndo(); sObj[nsid + 'Name'] = nv; save('kv'); render(); toast('셀러 이름을 바꿨어요'); }
      return;
    }
    if (el.getAttribute && el.getAttribute('data-rv-srate')) {
      var tsid = el.getAttribute('data-rv-srate');
      var sObj2 = rvSellersObj();
      var sv = el.value === '' ? 100 : Math.max(0, Math.min(100, Math.round(Number(el.value) || 0)));
      if (sv !== Number(sObj2[tsid + 'Rate'])) { rvPushUndo(); sObj2[tsid + 'Rate'] = sv; save('kv'); render(); }
      return;
    }
    if (el.id === 'v2AutoNo') { state.form.autoNo = !!el.checked; if (el.checked) state.form.no = ''; render(); return; }
    if (el.id === 'calSel') { state.calSel = el.value; render(); return; }
    if (el.id === 'sndSelAll') { var SS = sndState(); state.sel = {}; if (el.checked) SS.selable.forEach(function (g) { state.sel[g.key] = true; }); render(); return; }
    if (el.getAttribute && el.getAttribute('data-sel')) { var sk = el.getAttribute('data-sel'); if (el.checked) state.sel[sk] = true; else delete state.sel[sk]; render(); return; }
    if (el.getAttribute && el.getAttribute('data-edit') === '1') { commitEdit(el); return; }
  });
  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (el && el.id === 'editInput' && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); el.blur(); }
    if (el && el.id === 'pinIn' && e.key === 'Enter') { e.preventDefault(); pinAuth(); }
    if (el && el.id === 'rvAddName' && e.key === 'Enter') { e.preventDefault(); rvAddSeller(); }
    if (el && el.id === 'rvEdInput' && e.key === 'Enter') { e.preventDefault(); rvEdSave(); }
    if (el && el.id === 'rvEdInput' && (e.key === 'Escape' || e.key === 'Esc')) { e.preventDefault(); RV.editDay = ''; render(); }
    if (el && el.id === 't3text' && e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); addParcel(); }
    if (state.zoom && (e.key === 'Escape' || e.key === 'Esc')) { e.preventDefault(); closeModal(); }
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
