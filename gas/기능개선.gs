/**
 * 기능개선.gs — 🔧 기능개선요구 알림·목록 (2026-12-02)
 *
 *  - 접수(submitFeatureRequest, 기록.gs)는 '기능개선' 탭에 한 줄 쓰고, 여기의 featureNotify_로 선생님께 메일을 보냅니다.
 *      받는 사람: 설정 탭 '기능개선_알림메일'(쉼표로 여러 명) → 비었으면 '관리자이메일' (둘 다 비면 메일은 보내지 않음)
 *  - 목록·확인(getFeatureRequests, markFeatureRequest)은 구글 로그인한 '전교' 선생님(관리자이메일 또는 교사학급 시트의 전교)만.
 *      다른 선생님·학생에게는 { allowed: false }만 돌려줘 버튼이 깜박이지 않습니다.
 *  - 확인한 요구는 '기능개선' 탭 8번째 칸 '확인'에 날짜를 적습니다. 비어 있으면 아직 확인 안 한 요구입니다.
 */

var FEATURE_CHECK_COL = 8;   // '확인' 칸 (제출일시·학년·반·이름·영역·단계·불편사항 다음)

/** '확인' 칸 제목이 없으면 붙임 (예전에 만든 탭도 그대로 쓸 수 있게) */
function featureEnsureCheckHeader_(sheet) {
  if (sheet.getLastRow() === 0) return;
  var h = sheet.getRange(1, FEATURE_CHECK_COL);
  if (String(h.getValue()).trim() === '') h.setValue('확인');
}

/** 새 요구가 들어오면 선생님께 메일 (실패해도 접수는 그대로) */
function featureNotify_(data) {
  var cfg = getConfig();
  var to = String(cfg['기능개선_알림메일'] || cfg['관리자이메일'] || '').trim();
  if (!to || MailApp.getRemainingDailyQuota() < 1) return;
  var school = String(cfg['학교명'] || '').trim();
  var body = [
    '연산진단시스템에 새 기능개선요구가 들어왔습니다.',
    '',
    '보낸 사람: ' + [data.grade, data.classNum, data.name].filter(String).join(' '),
    '영역·단계: ' + [data.operation, data.level].filter(String).join(' · '),
    '',
    String(data.comment || ''),
    '',
    '진단시스템 첫 화면에서 선생님 계정으로 로그인한 뒤 🔧 기능개선요구를 누르면 목록을 보고 확인할 수 있습니다.'
  ].join('\n');
  MailApp.sendEmail({ to: to, subject: '[연산진단' + (school ? ' ' + school : '') + '] 기능개선요구: ' + String(data.comment || '').slice(0, 30),
    body: body, name: '연산진단시스템' });
}

/** 전교 선생님인지 (아니면 false — 오류를 내지 않음) */
function featureIsAdmin_(auth) {
  try { return reportScopeOf_(reportVerify_(auth && auth.idToken)).all; }
  catch (e) { return false; }
}

/** 선생님: 기능개선요구 목록 (최근 것부터, 최대 200줄) — { allowed, unread, items:[{ row, at, grade, classNum, name, operation, level, comment, checked }] } */
function getFeatureRequests(auth) {
  return reportGuard_(function () {
    if (!featureIsAdmin_(auth)) return { status: 'success', allowed: false };
    var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE);
    if (!sheet || sheet.getLastRow() < 2) return { status: 'success', allowed: true, unread: 0, items: [] };
    featureEnsureCheckHeader_(sheet);
    var tz = getConfig()['시간대'] || 'Asia/Seoul';
    var fmt = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm') : String(v || ''); };
    var n = sheet.getLastRow() - 1, from = Math.max(2, sheet.getLastRow() - 199);
    var vals = sheet.getRange(from, 1, sheet.getLastRow() - from + 1, FEATURE_CHECK_COL).getValues();
    var items = vals.map(function (r, k) {
      return { row: from + k, at: fmt(r[0]), grade: String(r[1]), classNum: String(r[2]), name: String(r[3]),
        operation: String(r[4]), level: String(r[5]), comment: String(r[6]), checked: fmt(r[7]) };
    }).filter(function (x) { return x.comment || x.name; }).reverse();
    // 확인 안 한 요구 수: 불편사항(7번째 칸)이 있고 확인(8번째 칸)이 빈 줄 — 두 칸만 한 번에 읽음
    var unread = sheet.getRange(2, 7, n, 2).getValues()
      .filter(function (r) { return String(r[0]).trim() !== '' && String(r[1]).trim() === ''; }).length;
    return { status: 'success', allowed: true, unread: unread, items: items };
  });
}

/** 선생님: 확인 표시 — req: { row } 또는 { all: true } (확인 안 한 것 모두) / req.undo 이면 확인 지움 */
function markFeatureRequest(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    if (!featureIsAdmin_(auth)) throw reportErr_('기능개선요구는 전교 선생님(관리자)만 확인할 수 있습니다.');
    return withLock_(function () {
      var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE);
      if (!sheet || sheet.getLastRow() < 2) return { status: 'success' };
      featureEnsureCheckHeader_(sheet);
      var now = Utilities.formatDate(new Date(), getConfig()['시간대'] || 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
      if (req.all) {
        var rng = sheet.getRange(2, FEATURE_CHECK_COL, sheet.getLastRow() - 1, 1);
        rng.setValues(rng.getValues().map(function (r) { return [String(r[0]).trim() === '' ? now : r[0]]; }));
      } else {
        var row = parseInt(req.row, 10);
        if (!(row >= 2 && row <= sheet.getLastRow())) throw reportErr_('요구 줄을 찾지 못했습니다. 새로고침해 주세요.');
        sheet.getRange(row, FEATURE_CHECK_COL).setValue(req.undo ? '' : now);
      }
      return { status: 'success' };
    });
  });
}
