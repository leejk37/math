/**
 * 구구단문항.gs  (2026-11-13)
 * 말로 푸는 구구단의 '문항 하나하나' 기록을 '구구단문항' 탭에 쌓고,
 * 그 학생의 최근 기록으로 '표적 3문항'(지금 가장 먼저 연습할 문항)을 골라 돌려줍니다.
 *
 *  - 기존 '구구단' 탭(응시 한 번에 한 줄 요약)은 그대로 둡니다.
 *  - '구구단문항' 탭은 문항 한 개에 한 줄입니다. 탭이 없으면 첫 저장 때 저절로 만들어집니다.
 *
 * 연결: 학생기록.gs의 submitGugudan 함수 끝(return out; 바로 위)에서 guguItemsAfterSubmit_를 부릅니다.
 *   API.gs는 고치지 않아도 됩니다(표적 문항은 submitGugudan의 답에 함께 실려 감).
 *
 * 표적 3문항 고르는 방법
 *   1) 문항마다 상태를 나눔: 빠른 오답(기준 시간 안에 틀림) > 느린 오답·무응답 > 느린 정답 > 빠른 정답
 *   2) 최근 GT_DAYS일, 최근 GT_MAX_ATTEMPTS번 응시 기록만 봄
 *   3) '졸업': 마지막으로 빠른 정답이 이어진 기록이 서로 다른 GT_GRAD_DAYS일 이상이면 표적에서 뺌
 *   4) 우선순위: 가장 나쁜 상태 → 문제가 있었던 날 수 → 문제가 있었던 횟수 → 가장 최근에 문제가 있었던 때
 *   5) 오답 값으로 오류 유형을 짐작해 한 줄로 알려 줌(덧셈으로 함, 한 칸 어긋남, 다른 곱과 헷갈림, 자리 바뀜)
 *
 * 필요한 다른 파일: 기록.gs(normGrade_), API.gs(withLock_), 학생기록.gs(srDay_), 설정.gs(getTimeZone_)
 */

var GT_SHEET = '구구단문항';
var GT_HEADERS = ['제출일시', '응시ID', '학년', '반', '번호', '이름', 'a', 'b', '문제', '정답', '결과', '반응시간(초)',
  '기준(초)', '상태', '학생답', '인식원문', '답한방법', '다시말한횟수', '첫소리(초)'];
var GT_DAYS = 14;          // 최근 며칠 기록을 볼지
var GT_MAX_ATTEMPTS = 10;  // 최근 몇 번 응시를 볼지
var GT_GRAD_DAYS = 2;      // 서로 다른 며칠 연속 빠른 정답이면 졸업
var GT_PICK = 3;           // 표적 문항 수

/** submitGugudan이 부름: 문항 기록 저장 후 표적 문항을 돌려줌 */
function guguItemsAfterSubmit_(p, g, c, n) {
  guguItemsSave_(p, g, c, n);
  return guguTargetsFor_(g, c, n);
}

/** p.items를 '구구단문항' 탭에 한 줄씩 저장 */
function guguItemsSave_(p, g, c, n) {
  if (!p || !Array.isArray(p.items) || !p.items.length) return;
  var thr = Number(p.thr) || 3, now = new Date();
  var id = Utilities.formatDate(now, getTimeZone_(), 'yyyyMMdd-HHmmss') + '-' + g + '-' + c + '-' + n;
  var name = String(p.name || '').slice(0, 20);
  var rows = p.items.slice(0, 200).map(function (i) {
    var a = Number(i.a) || 0, b = Number(i.b) || 0, ok = !!i.ok;
    var rt = Math.max(0, Math.min(60000, Number(i.rt) || 0)) / 1000;
    var said = (i.said === null || i.said === undefined || i.said === '') ? '' : Number(i.said);
    // 학생답(said)을 보내지 않는 옛 화면에서 온 오답은 '오답'으로 둠
    var hasSaid = Object.prototype.hasOwnProperty.call(i, 'said');
    var res = ok ? '정답' : (hasSaid && said === '' ? '무응답' : '오답');
    var onset = (i.onset === null || i.onset === undefined || i.onset === '') ? '' : Math.round(Number(i.onset) / 100) / 10;
    return [now, id, g, c, n, name, a, b, a + '×' + b, a * b, res, Math.round(rt * 10) / 10, thr, gtState_(res, rt, thr),
      said, String(i.heard || '').slice(0, 60), String(i.via || ''), Number(i.retries) || 0, onset];
  });
  withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sh = ss.getSheetByName(GT_SHEET);
    if (!sh) {
      sh = ss.insertSheet(GT_SHEET);
      sh.getRange(1, 1, 1, GT_HEADERS.length).setValues([GT_HEADERS]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, GT_HEADERS.length).setValues(rows);
  });
}

/** 한 학생의 기록을 읽어 표적 문항 계산 */
function guguTargetsFor_(g, c, n) {
  var sh = SpreadsheetApp.getActive().getSheetByName(GT_SHEET);
  if (!sh || sh.getLastRow() < 2) return { list: [], attempts: 0, days: 0 };
  var data = sh.getDataRange().getValues(), h = data[0].map(String);
  var col = function (name) { return h.indexOf(name); };
  var cAt = col('제출일시'), cId = col('응시ID'), cG = col('학년'), cC = col('반'), cN = col('번호'), cA = col('a'), cB = col('b'),
    cRes = col('결과'), cRt = col('반응시간(초)'), cThr = col('기준(초)'), cSaid = col('학생답');
  var since = Date.now() - GT_DAYS * 86400000, rows = [];
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[cG]) !== g || String(r[cC]).trim() !== c || String(r[cN]).trim() !== n) continue;
    var at = (r[cAt] instanceof Date) ? r[cAt].getTime() : new Date(r[cAt]).getTime();
    if (!(at >= since)) continue;
    rows.push({ at: at, day: srDay_(r[cAt]), id: String(r[cId]), a: Number(r[cA]), b: Number(r[cB]), res: String(r[cRes]),
      rt: Number(r[cRt]) || 0, thr: Number(r[cThr]) || 3, said: r[cSaid] === '' ? null : Number(r[cSaid]) });
  }
  return guguTargetsCore_(rows, { maxAttempts: GT_MAX_ATTEMPTS, gradDays: GT_GRAD_DAYS, pick: GT_PICK });
}

// ------------------------------------------------------------
// 아래는 시트를 쓰지 않는 계산 — 그대로 떼어 시험할 수 있음
// ------------------------------------------------------------

/** 상태 이름: 빠른정답 · 느린정답 · 빠른오답 · 느린오답 · 무응답 */
function gtState_(res, rtSec, thr) {
  if (res === '무응답') return '무응답';
  var fast = rtSec <= thr;
  if (res === '정답') return fast ? '빠른정답' : '느린정답';
  return fast ? '빠른오답' : '느린오답';
}
var GT_SEV = { '빠른오답': 4, '느린오답': 3, '무응답': 3, '느린정답': 2, '빠른정답': 0 };
var GT_KIND = { 4: '잘못 외움', 3: '아직 모름', 2: '느림' };

/** 오답 값으로 오류 유형 짐작 (모르면 '') */
function gtErrorType_(a, b, said) {
  if (said === null || said === undefined || isNaN(said)) return '';
  var ans = a * b;
  if (said === ans) return '';
  if (said === a + b) return '곱셈 대신 덧셈을 했어요';
  if (b > 1 && said === a * (b - 1)) return a + '×' + (b - 1) + '의 답이에요 (한 칸 덜 셌어요)';
  if (b < 9 && said === a * (b + 1)) return a + '×' + (b + 1) + '의 답이에요 (한 칸 더 셌어요)';
  if (a > 1 && said === (a - 1) * b) return (a - 1) + '×' + b + '의 답이에요';
  if (a < 9 && said === (a + 1) * b) return (a + 1) + '×' + b + '의 답이에요';
  for (var x = 2; x <= 9; x++) for (var y = x; y <= 9; y++) {
    if (x * y === said && !((x === a && y === b) || (x === b && y === a))) return x + '×' + y + '(' + said + ')와 헷갈렸어요';
  }
  var s = String(ans);
  if (s.length === 2 && String(said) === s[1] + s[0]) return '숫자 자리가 바뀌었어요';
  return '';
}

/** 숫자 뒤 조사: 받침이 있는 숫자(0 영·1 일·3 삼·6 육·7 칠·8 팔)면 앞 조사, 없으면 뒤 조사 */
function gtJosa_(num, withB, withoutB) {
  var last = String(num).slice(-1);
  return num + ('013678'.indexOf(last) >= 0 ? withB : withoutB);
}

/** 외우기 도움말 */
function gtHint_(a, b) {
  var ans = a * b;
  if (b === 1) return a + '×1은 ' + gtJosa_(a, '이에요', '예요');
  if (a === 9) return '9×' + b + ' = 10×' + b + ' − ' + b + ' = ' + (10 * b) + ' − ' + b + ' = ' + ans;
  if (b === 9) return a + '×9 = ' + a + '×10 − ' + a + ' = ' + (10 * a) + ' − ' + a + ' = ' + ans;
  if (a === 5) return '5×' + gtJosa_(b, '은', '는') + ' 10×' + b + '(' + (10 * b) + ')의 반 → ' + ans;
  return a + '×' + (b - 1) + ' = ' + (a * (b - 1)) + '에 ' + gtJosa_(a, '을', '를') + ' 더하면 ' + ans;
}

/**
 * rows: [{ at(ms), day('yyyy-MM-dd'), id(응시ID), a, b, res('정답'|'오답'|'무응답'), rt(초), thr(초), said(숫자|null) }]
 * o: { maxAttempts, gradDays, pick }
 * 돌려주는 값: { list: [{ a, b, ans, kind, state, tries, badTimes, badDays, wrongs[], errorType, lastRt, bestRt, fastDays, hint }], attempts, days }
 */
function guguTargetsCore_(rows, o) {
  o = o || {};
  var maxAttempts = o.maxAttempts || 10, gradDays = o.gradDays || 2, pick = o.pick || 3;
  rows = rows.slice().sort(function (x, y) { return x.at - y.at; });
  var ids = [];
  rows.forEach(function (r) { if (ids.indexOf(r.id) < 0) ids.push(r.id); });
  var keep = ids.slice(-maxAttempts);
  rows = rows.filter(function (r) { return keep.indexOf(r.id) >= 0; });
  var dayList = [];
  rows.forEach(function (r) { if (dayList.indexOf(r.day) < 0) dayList.push(r.day); });

  var facts = {};
  rows.forEach(function (r) {
    if (!(r.a >= 1 && r.b >= 1)) return;
    var k = r.a + 'x' + r.b;
    (facts[k] = facts[k] || []).push(r);
  });

  var list = [];
  Object.keys(facts).forEach(function (k) {
    var hs = facts[k], a = hs[0].a, b = hs[0].b;
    var st = hs.map(function (r) { return gtState_(r.res, r.rt, r.thr); });
    // 끝에서부터 빠른 정답이 이어진 날 수 (졸업 판정)
    var tailDays = [];
    for (var i = hs.length - 1; i >= 0 && st[i] === '빠른정답'; i--) if (tailDays.indexOf(hs[i].day) < 0) tailDays.push(hs[i].day);
    if (tailDays.length >= gradDays) return;
    var bad = [], badDays = [], sev = 0, lastBad = 0, wrongs = [];
    hs.forEach(function (r, j) {
      var s = GT_SEV[st[j]];
      if (!s) return;
      bad.push(r);
      if (badDays.indexOf(r.day) < 0) badDays.push(r.day);
      if (s > sev) sev = s;
      if (r.at > lastBad) lastBad = r.at;
      if (r.res === '오답' && r.said !== null && wrongs.indexOf(r.said) < 0) wrongs.push(r.said);
    });
    if (!bad.length) return;
    var okRt = hs.filter(function (r) { return r.res === '정답'; }).map(function (r) { return r.rt; });
    var err = '';
    for (var w = wrongs.length - 1; w >= 0 && !err; w--) err = gtErrorType_(a, b, wrongs[w]);
    list.push({ a: a, b: b, ans: a * b, sev: sev, kind: GT_KIND[sev], state: st[st.length - 1], tries: hs.length,
      badTimes: bad.length, badDays: badDays.length, lastBad: lastBad, wrongs: wrongs, errorType: err,
      lastRt: hs[hs.length - 1].rt, bestRt: okRt.length ? Math.min.apply(null, okRt) : null,
      fastDays: tailDays.length, hint: gtHint_(a, b) });
  });
  list.sort(function (x, y) {
    return (y.sev - x.sev) || (y.badDays - x.badDays) || (y.badTimes - x.badTimes) || (y.lastBad - x.lastBad);
  });
  return {
    list: list.slice(0, pick).map(function (t) { delete t.sev; delete t.lastBad; return t; }),
    more: Math.max(0, list.length - pick),
    attempts: keep.length, days: dayList.length
  };
}
