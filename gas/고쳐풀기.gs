/**
 * 고쳐풀기.gs — ✏️ 틀린 문제 고쳐 풀기 · 반성 (2026-12-11)
 *
 * 화면: index.html + fixup.js (덧셈 전 단계부터 시작)
 *   학생이 제출한 뒤 틀린 문제를 고치고, 왜 틀렸는지 고르거나 써서 [다시 채점하기]를 누르면 여기로 옵니다.
 *   처음 점수(종합평가결과 탭)는 바꾸지 않습니다. 고친 결과와 반성은 '고쳐풀기' 탭에 따로 쌓습니다.
 *
 *  - submitReflection(data)                       : 학생 저장 (로그인한 본인만, 계정.gs LEARN_GUARDED)
 *       같은 회차·같은 문항은 한 줄만 두고 고칠 때마다 그 줄을 새로 씀 (다시 채점 횟수만 늘어남)
 *  - getReflections(auth, grade, classNum, day)  : 선생님 — 실시간 현황판(live.html)의 '✏️ 고쳐 풀기·반성'
 *       교사학급 시트에서 볼 수 있는 반만, 그날(yyyy-MM-dd) 기록
 *
 * 등록: API.gs의 OPTIONAL_ACTIONS에 'submitReflection', 'getReflections', 계정.gs의 LEARN_GUARDED에 'submitReflection'
 */

var SHEET_FIX = '고쳐풀기';
var HEADERS_FIX = ['저장일시', '회차', '학년', '반', '번호', '이름', '영역', '단계', '처음 점수', '문항', '문제', '바른 답',
  '처음 답', '원인 오류', '고침', '고친 답', '다시 채점 횟수', '틀린 이유(고름)', '틀린 이유(글)'];
var FIX_SCAN = 400;   // 같은 회차 줄을 찾을 때 살펴보는 마지막 줄 수

function fixStr_(v, n) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n); }

function submitReflection(data) {
  data = data || {};
  var items = Array.isArray(data.items) ? data.items.slice(0, 20) : [];
  var sid = fixStr_(data.sid, 40);
  if (!sid || !items.length) return '저장할 내용이 없습니다.';
  return withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sh = ss.getSheetByName(SHEET_FIX) || ss.insertSheet(SHEET_FIX);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS_FIX.length).setValues([HEADERS_FIX]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    // 같은 회차의 줄 위치 찾기 (회차|문항 → 줄 번호)
    var last = sh.getLastRow(), where = {};
    if (last >= 2) {
      var from = Math.max(2, last - FIX_SCAN + 1);
      sh.getRange(from, 2, last - from + 1, 9).getValues().forEach(function (r, i) {
        if (String(r[0]) === sid) where[sid + '|' + r[8]] = from + i;   // B열 회차, J열 문항
      });
    }
    var now = new Date();
    items.forEach(function (it) {
      it = it || {};
      var q = Number(it.q) || 0;
      if (q < 1 || q > 20) return;
      var why = Array.isArray(it.why) ? it.why.slice(0, 8).map(function (w) { return fixStr_(w, 30); }).join(', ') : '';
      var row = [now, sid, normGrade_(data.grade), fixStr_(data.classNum, 10), fixStr_(data.studentNum, 10), fixStr_(data.name, 20),
        fixStr_(data.operation, 20), fixStr_(data.level, 120), Number(data.firstScore) || 0, q,
        fixStr_(it.x, 40), fixStr_(it.right, 20), fixStr_(it.first, 40), fixStr_(it.root, 20),
        it.fixed ? 'O' : 'X', fixStr_(it.now, 40), Math.max(0, Math.min(99, Number(it.tries) || 0)), why, fixStr_(it.memo, 80)];
      var at = where[sid + '|' + q];
      if (at) sh.getRange(at, 1, 1, row.length).setValues([row]);
      else { at = sh.getLastRow() + 1; sh.getRange(at, 1, 1, row.length).setValues([row]); where[sid + '|' + q] = at; }
    });
    return '저장했어요!';
  });
}

function getReflections(auth, grade, classNum, day) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 기록을 볼 권한이 없습니다.');
    var tz = getTimeZone_();
    day = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var g = normGrade_(grade), c = String(classNum).trim();
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_FIX);
    var out = [];
    if (sh && sh.getLastRow() >= 2) {
      var last = sh.getLastRow(), from = Math.max(2, last - 3000 + 1);
      sh.getRange(from, 1, last - from + 1, HEADERS_FIX.length).getValues().forEach(function (r) {
        if (!(r[0] instanceof Date) || Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') !== day) return;
        if (normGrade_(r[2]) !== g || String(r[3]).trim() !== c) return;
        out.push({ at: Utilities.formatDate(r[0], tz, 'HH:mm'), sid: String(r[1]), num: String(r[4]), name: String(r[5]),
          op: String(r[6]), level: String(r[7]), first: Number(r[8]) || 0, q: Number(r[9]) || 0, x: String(r[10]),
          right: String(r[11]), ans: String(r[12]), root: String(r[13]), fixed: r[14] === 'O', now: String(r[15]),
          tries: Number(r[16]) || 0, why: String(r[17]), memo: String(r[18]) });
      });
    }
    return { status: 'success', day: day, items: out };
  });
}
