/**
 * 오답반성.gs — ✍️ 오답 고치기와 반성 (2026-12-17, 우선 나눗셈 13단계)
 *
 * 화면: index.html 나눗셈 — 제출한 뒤 틀린 문제를 고쳐 [다시 채점], 틀린 이유를 골라(필수) 한 줄 써서(선택) [반성 저장]
 *       live.html(실시간 현황판) — [🪞 오답 반성]으로 날짜·반별 반성을 봄
 * 시트: '오답반성' 탭. 틀린 문제 하나에 한 줄. '종합평가결과'의 점수는 처음 제출한 그대로 둠
 *
 *  - submitReflection(data)                        : 학생 저장 (계정.gs의 LEARN_GUARDED로 로그인한 본인만)
 *  - getReflections(auth, grade, classNum, day)    : 선생님 — 교사학급 탭에서 볼 수 있는 반만, day = 'yyyy-MM-dd'
 * 등록: API.gs의 OPTIONAL_ACTIONS에 'submitReflection', 'getReflections'
 */

var SHEET_REFLECT = '오답반성';
var HEADERS_REFLECT = ['제출일시', '학년', '반', '번호', '이름', '영역', '단계', '문항', '문제', '처음 답', '처음 원인',
  '고친 답', '고친 결과', '다시 채점 횟수', '고른 이유', '쓴 글'];

function reflectSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_REFLECT) || ss.insertSheet(SHEET_REFLECT);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS_REFLECT.length).setValues([HEADERS_REFLECT]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function reflectStr_(v, max) { return String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").slice(0, max); }
function reflectCls_(v) { return String(v == null ? '' : v).trim().replace(/반$/, ''); }

function submitReflection(data) {
  data = data || {};
  var items = Array.isArray(data.items) ? data.items.slice(0, 5) : [];
  if (!items.length) return '저장할 내용이 없습니다.';
  return withLock_(function () {
    var sh = reflectSheet_(), now = new Date();
    var rows = items.map(function (it) {
      it = it || {};
      var reasons = Array.isArray(it.reasons) ? it.reasons.slice(0, 10).map(function (r) { return reflectStr_(r, 40); }).join(' / ') : '';
      var tries = Math.max(0, Math.min(99, Math.round(Number(it.tries) || 0)));
      return [now, data.grade, data.classNum, data.studentNum, reflectStr_(data.name, 20), reflectStr_(data.operation, 20),
        reflectStr_(data.level, 80), Number(it.q) || '', reflectStr_(it.x, 40), reflectStr_(it.first, 20), reflectStr_(it.root, 20),
        reflectStr_(it.fixAnswer, 20), it.fixed ? '고쳐서 맞힘' : (tries ? '못 고침' : '고치지 않음'), tries, reasons, reflectStr_(it.text, 100)];
    });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS_REFLECT.length).setValues(rows);
    return '반성을 저장했습니다!';
  });
}

function getReflections(auth, grade, classNum, day) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 기록을 볼 권한이 없습니다.');
    var tz = getTimeZone_();
    day = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_REFLECT);
    var out = { status: 'success', day: day, items: [] };
    if (!sh || sh.getLastRow() < 2) return out;
    var g = normGrade_(grade), c = reflectCls_(classNum);
    sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS_REFLECT.length).getValues().forEach(function (r) {
      var at = r[0] instanceof Date ? r[0] : new Date(r[0]);
      if (isNaN(at) || Utilities.formatDate(at, tz, 'yyyy-MM-dd') !== day) return;
      if (normGrade_(r[1]) !== g || reflectCls_(r[2]) !== c) return;
      out.items.push({ at: at.getTime(), num: String(r[3]), name: String(r[4]), op: String(r[5]), level: String(r[6]),
        q: r[7], x: String(r[8]), first: String(r[9]), root: String(r[10]), fixAnswer: String(r[11]), result: String(r[12]),
        tries: Number(r[13]) || 0, reasons: String(r[14]), text: String(r[15]) });
    });
    return out;
  });
}
