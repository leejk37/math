/**
 * 포인트내역.gs — 수학 포인트 통장(원장)  (2026-11-12)
 *
 * 포인트가 생기거나 쓰일 때마다 '수학포인트내역' 탭에 한 줄씩 쌓습니다. 한 번 적힌 줄은 바꾸지 않습니다.
 *   - 포인트 계산은 포인트.gs가 지금처럼 기록 탭(종합평가결과·100칸계산·구구단)에서 합니다.
 *   - 계산 결과 가운데 아직 통장에 없는 것만 새 줄로 적습니다(고유키로 같은 포인트가 두 번 적히지 않음).
 *   - 그래서 규칙 점수를 바꾸거나 기록 줄을 지워도, 이미 적힌 포인트는 그대로 남습니다(새 규칙은 앞으로 받는 포인트부터).
 *   - 선물을 주면 −포인트 줄, 선물을 취소하면 +포인트 줄을 적습니다(수학선물교환 탭을 그대로 옮겨 적음).
 *
 * 언제 적나요?
 *   - 학생·선생님이 포인트 화면을 열 때, 선생님이 선물을 주거나 취소할 때
 *   - 매일 저녁 자동으로 전교 모든 반 (포인트내역.gs의 포인트내역트리거설치 함수를 한 번 실행해 두면)
 *
 * 스마트스포츠 앱과 합치기
 *   - '학생계정' 열(학생명부의 이메일)이 두 앱을 잇는 열쇠입니다. 학년·반·번호는 해마다 바뀌어도 계정은 6년 동안 같습니다.
 *   - '영역' 열은 '수학'입니다. 스마트스포츠 쪽도 같은 열 순서로 '체력' 줄을 쌓으면 두 통장을 합치기만 하면 됩니다.
 *
 * '수학포인트내역' 탭 열: 기록일시 | 발생일 | 학생계정 | 학년 | 반 | 번호 | 이름 | 영역 | 항목 | 내용 | 포인트 | 고유키
 *   고유키 맨 앞: M = 포인트를 번 줄, G = 선물(−), GC = 선물 취소(+)
 *
 * 필요한 다른 파일: 포인트.gs(mpBuildAll_·mpOptions_·mpEnsureSheet_·mpDayText_·SHEET_MP_SPEND·HEADERS_MP_SPEND),
 *                   기록.gs(getStudentList·colIdx_·normGrade_·SHEET_STUDENTS)
 */

var SHEET_MP_LEDGER = '수학포인트내역';
var HEADERS_MP_LEDGER = ['기록일시', '발생일', '학생계정', '학년', '반', '번호', '이름', '영역', '항목', '내용', '포인트', '고유키'];
var MP_AREA = '수학';
var MP_LOCKED = false;   // 선물 주기처럼 이미 잠금(withLock_) 안에서 부를 때 true

/** 포인트 하나의 고유키 — 기록 한 줄(시각)에 묶어 둠. 매일 훈련(오늘의 훈련 완료·연속)은 날짜에 묶음 */
function mpEventKey_(grade, classNum, num, e) {
  return ['M', normGrade_(grade), String(classNum).trim(), String(num).trim(), e.kind, e.op || '', e.level || '',
    e.op === '매일 훈련' ? e.day : String(e.t)].join('|');
}

/** 학생명부에서 한 반의 { 번호: 이메일 } */
function mpRosterEmails_(grade, classNum) {
  var out = {};
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_STUDENTS);
  if (!sh || sh.getLastRow() < 2) return out;
  var data = sh.getDataRange().getValues(), h = data[0].map(String);
  var eIdx = h.indexOf('이메일');
  if (eIdx === -1) return out;
  var gIdx = colIdx_(h, '학년', 0), cIdx = colIdx_(h, '반', 1), nIdx = colIdx_(h, '번호', 2), typeIdx = h.indexOf('구분');
  var G = normGrade_(grade), C = String(classNum).trim();
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[gIdx]) !== G || String(r[cIdx]).trim() !== C) continue;
    if (typeIdx !== -1 && String(r[typeIdx]).trim() === '교사') continue;
    var n = String(r[nIdx]).trim(), e = String(r[eIdx]).trim().toLowerCase();
    if (n && e) out[n] = e;
  }
  return out;
}

function mpLedgerSheet_() {
  return mpEnsureSheet_(SpreadsheetApp.getActive(), SHEET_MP_LEDGER, HEADERS_MP_LEDGER, null, []);
}

/**
 * 한 반의 새 포인트·선물을 통장에 적음
 *  calc  : mpBuildAll_ 결과 (null이면 선물만 옮겨 적음)
 *  names : { 번호: 이름 }, emails : { 번호: 이메일 }
 *  돌려줌: 새로 적은 줄 수 (다른 사람이 적는 중이라 못 적었으면 -1 → 다음에 열 때 적힘)
 */
function mpLedgerSync_(grade, classNum, calc, names, emails) {
  names = names || {}; emails = emails || {};
  function run() {
    var sh = mpLedgerSheet_(), tz = getTimeZone_(), now = new Date();
    var keys = {}, kc = HEADERS_MP_LEDGER.indexOf('고유키') + 1;
    if (sh.getLastRow() > 1) sh.getRange(2, kc, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { if (r[0]) keys[String(r[0])] = true; });
    var G = normGrade_(grade), C = String(classNum).trim(), rows = [];
    function add(day, n, item, desc, pts, key) {
      if (!n || n === '0' || keys[key]) return;
      keys[key] = true;
      rows.push([now, day, emails[n] || '', G, C, n, names[n] || '', MP_AREA, item, desc, pts, key]);
    }

    // 1) 번 포인트
    if (calc) Object.keys(calc).forEach(function (n) {
      if (!names[n]) names[n] = calc[n].name || '';
      calc[n].events.forEach(function (e) {
        if (!(e.pts > 0)) return;
        add(e.day, n, e.kind, [e.op, e.level].filter(function (x) { return x; }).join(' · '), e.pts, mpEventKey_(G, C, n, e));
      });
    });

    // 2) 선물(−)과 선물 취소(+) — 수학선물교환 탭에서 옮겨 적음
    var gs = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_SPEND);
    if (gs && gs.getLastRow() > 1) {
      gs.getRange(2, 1, gs.getLastRow() - 1, HEADERS_MP_SPEND.length).getValues().forEach(function (r) {
        if (normGrade_(r[2]) !== G || String(r[3]).trim() !== C) return;
        var id = String(r[0]).trim(), n = String(r[4]).trim(), pts = Number(r[7]) || 0;
        if (!id || !pts) return;
        if (!names[n]) names[n] = String(r[5]).trim();
        var day = r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd') : String(r[1]).slice(0, 10);
        add(day, n, '선물', String(r[6]), -pts, 'G|' + id);
        var cx = String(r[9] || '').trim();
        if (cx) {
          var m = cx.match(/\d{4}-\d{2}-\d{2}/);
          add(m ? m[0] : day, n, '선물 취소', String(r[6]), pts, 'GC|' + id);
        }
      });
    }

    if (rows.length) {
      var start = sh.getLastRow() + 1;
      sh.getRange(start, 2, rows.length, 1).setNumberFormat('@');   // 발생일을 글자 그대로 (yyyy-MM-dd)
      sh.getRange(start, 1, rows.length, HEADERS_MP_LEDGER.length).setValues(rows);
    }
    return rows.length;
  }

  if (MP_LOCKED) return run();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return -1;
  try { var k = run(); SpreadsheetApp.flush(); return k; }
  finally { lock.releaseLock(); }
}

/** 통장의 '번 포인트' 줄을 학생별로 찾기 쉽게 정리 (선물 줄은 수학선물교환 탭으로 셈) */
function mpLedgerIndex_() {
  var idx = { byEmail: {}, byGcn: {} };
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_LEDGER);
  if (!sh || sh.getLastRow() < 2) return idx;
  var tz = getTimeZone_();
  sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS_MP_LEDGER.length).getValues().forEach(function (r) {
    var key = String(r[11]);
    if (key.indexOf('M|') !== 0) return;
    var item = { key: key, day: mpDayText_(r[1], tz), pts: Number(r[10]) || 0 };
    var em = String(r[2]).trim().toLowerCase();
    if (em) (idx.byEmail[em] = idx.byEmail[em] || []).push(item);
    var gcn = normGrade_(r[3]) + '|' + String(r[4]).trim() + '|' + String(r[5]).trim();
    (idx.byGcn[gcn] = idx.byGcn[gcn] || []).push(item);
  });
  return idx;
}

/** 한 학생의 통장 줄 { 고유키: { day, pts } } — 학년·반·번호 또는 계정이 같은 줄 (지난 학년 포인트도 계정으로 이어짐) */
function mpLedgerFor_(idx, grade, classNum, num, email) {
  var out = {};
  (idx.byGcn[normGrade_(grade) + '|' + String(classNum).trim() + '|' + String(num).trim()] || []).forEach(function (x) { out[x.key] = x; });
  if (email) (idx.byEmail[String(email).toLowerCase()] || []).forEach(function (x) { out[x.key] = x; });
  return out;
}

// ------------------------------------------------------------
// 매일 자동 기록: Apps Script 편집기에서 포인트내역.gs의 포인트내역트리거설치 함수를 한 번 실행합니다.
// 처음 한 번은 포인트내역.gs의 포인트내역기록 함수를 직접 실행하면 지금까지의 포인트가 바로 통장에 적힙니다.
// ------------------------------------------------------------
function 포인트내역기록() {
  var list = getStudentList(), o = mpOptions_(), report = [];
  Object.keys(list).forEach(function (g) {
    Object.keys(list[g]).forEach(function (c) {
      var calc = mpBuildAll_(g, c, null, o);
      var names = {};
      Object.keys(list[g][c]).forEach(function (n) { names[n] = list[g][c][n]; });
      var k = mpLedgerSync_(g, c, calc, names, mpRosterEmails_(g, c));
      if (k > 0) report.push('• ' + g + '학년 ' + c + ': ' + k + '줄');
      if (k < 0) report.push('• ' + g + '학년 ' + c + ': 다른 저장과 겹쳐 건너뜀 (다음에 적힘)');
    });
  });
  Logger.log('수학포인트내역 기록\n' + (report.join('\n') || '• 새로 적을 포인트가 없습니다.'));
}

function 포인트내역트리거설치() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === '포인트내역기록') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('포인트내역기록').timeBased().everyDays(1).atHour(20).inTimezone(getTimeZone_()).create();
  var msg = '매일 저녁 8시쯤 포인트내역.gs의 포인트내역기록 함수가 자동으로 실행됩니다.';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}