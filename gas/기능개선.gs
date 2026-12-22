/**
 * 기능개선.gs — 🔧 개선요청 알림·목록 (2026-12-02)
 *
 *  - 접수(submitFeatureRequest, 기록.gs)는 '기능개선' 탭에 한 줄 쓰고, 여기의 featureNotify_로 선생님께 메일을 보냅니다.
 *      받는 사람: 설정 탭 '기능개선_알림메일'(쉼표로 여러 명) → 비었으면 '관리자이메일' (둘 다 비면 메일은 보내지 않음)
 *  - 목록·확인(getFeatureRequests, markFeatureRequest)은 구글 로그인한 '전교' 선생님(관리자이메일 또는 교사학급 시트의 전교)만.
 *      다른 선생님·학생에게는 { allowed: false }만 돌려줘 버튼이 깜박이지 않습니다.
 *  - 확인한 요구는 '기능개선' 탭 8번째 칸 '확인'에 날짜를 적습니다. 비어 있으면 아직 확인 안 한 요구입니다.
 *
 *  답글 (2026-12-23)
 *  - 답글은 '기능개선_답글' 탭에 한 줄씩 쌓입니다. 전교 선생님과 요청한 본인만 보고 쓸 수 있습니다.
 *  - 요청한 본인은 로그인 이메일로 알아봅니다: 접수할 때 '기능개선' 탭 맨 오른쪽 '요청ID'·'이메일' 칸에 적음.
 *    로그인하지 않고 보낸 요청과 예전 요청은 이메일이 없어 답글이 전교 선생님에게만 보입니다.
 *  - '읽음' 칸: 선생님 답글은 요청자가 목록을 열 때, 요청자 답글은 선생님이 [확인]을 누르거나 답글을 쓸 때 날짜가 적힙니다.
 */

var FEATURE_CHECK_COL = 8;   // '확인' 칸 (제출일시·학년·반·이름·영역·단계·불편사항 다음)

var SHEET_FEATURE_REPLY = '기능개선_답글';
var HEADERS_FEATURE_REPLY = ['답글일시', '요청ID', '구분', '이름', '상태', '내용', '이메일', '읽음'];
var FEATURE_STATES = ['반영함', '고치는 중', '답변'];
var FEATURE_REPLY_MAX = 500;   // 답글 글자 수

/** '요청ID'·'이메일' 칸 번호 (제목으로 찾음, 없으면 0). make=true 이면 맨 오른쪽에 만듦 */
function featureCols_(sheet, make) {
  var last = Math.max(sheet.getLastColumn(), FEATURE_CHECK_COL);
  if (last > sheet.getMaxColumns()) last = sheet.getMaxColumns();
  var h = sheet.getRange(1, 1, 1, last).getValues()[0].map(function (v) { return String(v).trim(); });
  var out = { id: h.indexOf('요청ID') + 1, email: h.indexOf('이메일') + 1 };
  if (make) [['id', '요청ID'], ['email', '이메일']].forEach(function (x) {
    if (out[x[0]]) return;
    last = Math.max(last, FEATURE_CHECK_COL) + 1;
    if (last > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), last - sheet.getMaxColumns());
    sheet.getRange(1, last).setValue(x[1]);
    out[x[0]] = last;
  });
  return out;
}
function featureNewId_() { return 'F' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
/** 로그인 증표 → 이메일 (로그인하지 않았거나 만료면 '') */
function featureEmail_(auth) {
  if (!auth || !auth.idToken) return '';
  try { return reportVerify_(auth.idToken); } catch (e) { return ''; }
}
function featureFmt_(tz) {
  return function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm') : String(v || ''); };
}
/** 답글 모두 → [{ line(시트 줄), at, id, role, name, state, text, read }] (오래된 것부터) */
function featureReplies_(fmt) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE_REPLY);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS_FEATURE_REPLY.length).getValues().map(function (r, i) {
    return { line: i + 2, at: fmt(r[0]), id: String(r[1]), role: String(r[2]), name: String(r[3]), state: String(r[4]), text: String(r[5]), read: fmt(r[7]) };
  }).filter(function (x) { return x.id && x.text; });
}
/** 화면에 보낼 답글 (이메일은 보내지 않음) */
function featureThread_(replies, id) {
  if (!id) return [];
  return replies.filter(function (x) { return x.id === id; }).map(function (x) {
    return { at: x.at, role: x.role, name: x.name, state: x.state, text: x.text, isNew: !x.read };
  });
}
/** 답글의 '읽음' 칸에 날짜를 적음. ids: { 요청ID: true } 또는 null(모두), role: 누가 쓴 답글을 읽음으로 할지 */
function featureMarkRead_(ids, role, now) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE_REPLY);
  if (!sh) return;
  featureReplies_(String).forEach(function (x) {
    if (!x.read && x.role === role && (!ids || ids[x.id])) sh.getRange(x.line, 8).setValue(now);
  });
}
/** 요청자 본인의 요청 (최근 것부터, 최대 50건) */
function featureMine_(email) {
  var none = { status: 'success', allowed: false, unread: 0, mine: [] };
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE);
  if (!email || !sheet || sheet.getLastRow() < 2) return none;
  var col = featureCols_(sheet, false);
  if (!col.id || !col.email) return none;
  var fmt = featureFmt_(getTimeZone_()), rows = [];
  sheet.getDataRange().getValues().forEach(function (r, i) {
    if (i && String(r[col.email - 1]).trim().toLowerCase() === email && String(r[col.id - 1]).trim()) rows.push(r);
  });
  if (!rows.length) return none;
  var replies = featureReplies_(fmt), unread = 0;
  none.mine = rows.slice(-50).reverse().map(function (r) {
    var th = featureThread_(replies, String(r[col.id - 1]).trim());
    unread += th.filter(function (x) { return x.role === '선생님' && x.isNew; }).length;
    return { id: String(r[col.id - 1]).trim(), at: fmt(r[0]), grade: String(r[1]), classNum: String(r[2]), name: String(r[3]),
      operation: String(r[4]), level: String(r[5]), comment: String(r[6]), checked: fmt(r[7]), replies: th };
  });
  none.unread = unread;
  return none;
}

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
    '연산진단시스템에 새 개선요청이 들어왔습니다.',
    '',
    '보낸 사람: ' + [data.grade, data.classNum, data.name].filter(String).join(' '),
    '영역·단계: ' + [data.operation, data.level].filter(String).join(' · '),
    '',
    String(data.comment || ''),
    '',
    '진단시스템 첫 화면에서 선생님 계정으로 로그인한 뒤 🔧 개선요청을 누르면 목록을 보고 확인할 수 있습니다.'
  ].join('\n');
  MailApp.sendEmail({ to: to, subject: '[연산진단' + (school ? ' ' + school : '') + '] 개선요청: ' + String(data.comment || '').slice(0, 30),
    body: body, name: '연산진단시스템' });
}

/** 전교 선생님인지 (아니면 false — 오류를 내지 않음) */
function featureIsAdmin_(auth) {
  try { return reportScopeOf_(reportVerify_(auth && auth.idToken)).all; }
  catch (e) { return false; }
}

/**
 * 선생님: 개선요청 목록 (최근 것부터, 최대 200줄) — { allowed, unread, items:[{ row, id, canSee, at, grade, classNum, name, operation, level, comment, checked, replies }] }
 *   canSee: 요청자가 답글을 볼 수 있는지 (로그인하고 보낸 요청)
 * 그 밖의 사람: { allowed:false, unread, mine:[본인 요청과 답글] }
 */
function getFeatureRequests(auth) {
  return reportGuard_(function () {
    if (!featureIsAdmin_(auth)) return featureMine_(featureEmail_(auth));
    var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE);
    if (!sheet || sheet.getLastRow() < 2) return { status: 'success', allowed: true, unread: 0, items: [] };
    featureEnsureCheckHeader_(sheet);
    var tz = getConfig()['시간대'] || 'Asia/Seoul';
    var fmt = featureFmt_(tz), col = featureCols_(sheet, false), replies = featureReplies_(fmt);
    var wide = Math.max(FEATURE_CHECK_COL, col.id, col.email);
    var n = sheet.getLastRow() - 1, from = Math.max(2, sheet.getLastRow() - 199);
    var vals = sheet.getRange(from, 1, sheet.getLastRow() - from + 1, wide).getValues();
    var items = vals.map(function (r, k) {
      var id = col.id ? String(r[col.id - 1]).trim() : '';
      return { row: from + k, id: id, canSee: !!(id && col.email && String(r[col.email - 1]).trim()), replies: featureThread_(replies, id), at: fmt(r[0]), grade: String(r[1]), classNum: String(r[2]), name: String(r[3]),
        operation: String(r[4]), level: String(r[5]), comment: String(r[6]), checked: fmt(r[7]) };
    }).filter(function (x) { return x.comment || x.name; }).reverse();
    // 확인 안 한 요구 수: 불편사항(7번째 칸)이 있고 확인(8번째 칸)이 빈 줄 — 두 칸만 한 번에 읽음
    var unread = sheet.getRange(2, 7, n, 2).getValues()
      .filter(function (r) { return String(r[0]).trim() !== '' && String(r[1]).trim() === ''; }).length;
    // 확인한 요청에 요청자가 새 답글을 달았으면 그것도 셈
    unread += items.filter(function (x) { return x.checked && x.replies.some(function (p) { return p.role === '요청자' && p.isNew; }); }).length;
    return { status: 'success', allowed: true, unread: unread, items: items };
  });
}

/** 선생님: 확인 표시 — req: { row } 또는 { all: true } (확인 안 한 것 모두) / req.undo 이면 확인 지움 */
function markFeatureRequest(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    if (!featureIsAdmin_(auth)) throw reportErr_('개선요청은 전교 선생님(관리자)만 확인할 수 있습니다.');
    return withLock_(function () {
      var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_FEATURE);
      if (!sheet || sheet.getLastRow() < 2) return { status: 'success' };
      featureEnsureCheckHeader_(sheet);
      var now = Utilities.formatDate(new Date(), getConfig()['시간대'] || 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
      if (req.all) {
        var rng = sheet.getRange(2, FEATURE_CHECK_COL, sheet.getLastRow() - 1, 1);
        rng.setValues(rng.getValues().map(function (r) { return [String(r[0]).trim() === '' ? now : r[0]]; }));
        featureMarkRead_(null, '요청자', now);
      } else {
        var row = parseInt(req.row, 10);
        if (!(row >= 2 && row <= sheet.getLastRow())) throw reportErr_('요청 줄을 찾지 못했습니다. 새로고침해 주세요.');
        sheet.getRange(row, FEATURE_CHECK_COL).setValue(req.undo ? '' : now);
        var idc = featureCols_(sheet, false).id, id = idc ? String(sheet.getRange(row, idc).getValue()).trim() : '';
        if (id && !req.undo) { var one = {}; one[id] = true; featureMarkRead_(one, '요청자', now); }
      }
      return { status: 'success' };
    });
  });
}

/**
 * 답글 쓰기 — 전교 선생님 또는 요청한 본인만
 * req = { id, text, state } / 요청ID가 없는 예전 요청은 { row, at, text, state } (선생님만, 이때 요청ID를 만들어 붙임)
 */
function replyFeatureRequest(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken), admin = featureIsAdmin_(auth);
    var text = String(req.text || '').trim();
    if (!text) throw reportErr_('답글 내용을 써 주세요.');
    if (text.length > FEATURE_REPLY_MAX) throw reportErr_('답글은 ' + FEATURE_REPLY_MAX + '자까지 쓸 수 있어요.');
    var state = admin ? String(req.state || '답변') : '';
    if (admin && FEATURE_STATES.indexOf(state) === -1) throw reportErr_('답글 상태를 다시 골라 주세요.');
    return withLock_(function () {
      var ss = SpreadsheetApp.getActive(), sheet = ss.getSheetByName(SHEET_FEATURE);
      var miss = reportErr_('요청을 찾지 못했습니다. 새로고침해 주세요.');
      if (!sheet || sheet.getLastRow() < 2) throw miss;
      var tz = getTimeZone_(), fmt = featureFmt_(tz), id = String(req.id || '').trim(), row = 0;
      var col = featureCols_(sheet, admin);
      if (id) {
        if (!col.id) throw miss;
        var ids = sheet.getRange(2, col.id, sheet.getLastRow() - 1, 1).getValues();
        for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === id) { row = i + 2; break; }
      } else if (admin) {
        row = parseInt(req.row, 10) || 0;
        // 그사이 시트의 줄이 바뀌었으면 엉뚱한 요청에 붙지 않게 제출일시로 한 번 더 확인
        if (row < 2 || row > sheet.getLastRow() || fmt(sheet.getRange(row, 1).getValue()) !== String(req.at || '')) throw miss;
        id = String(sheet.getRange(row, col.id).getValue()).trim();
        if (!id) { id = featureNewId_(); sheet.getRange(row, col.id).setValue(id); }
      }
      if (!row) throw miss;
      var owner = col.email ? String(sheet.getRange(row, col.email).getValue()).trim().toLowerCase() : '';
      if (!admin && (!owner || owner !== email)) throw miss;   // 남의 요청이면 있는지조차 알리지 않음

      var rs = ss.getSheetByName(SHEET_FEATURE_REPLY) || ss.insertSheet(SHEET_FEATURE_REPLY);
      if (rs.getLastRow() === 0) {
        rs.getRange(1, 1, 1, HEADERS_FEATURE_REPLY.length).setValues([HEADERS_FEATURE_REPLY]).setFontWeight('bold');
        rs.setFrozenRows(1);
      }
      var name = admin ? '선생님' : String(sheet.getRange(row, 4).getValue());
      // 내용 앞의 ' 는 시트가 글자 그대로 받게 하는 표시 (=로 시작해도 수식이 되지 않음, 칸에는 보이지 않음)
      rs.getRange(rs.getLastRow() + 1, 1, 1, HEADERS_FEATURE_REPLY.length)
        .setValues([[new Date(), id, admin ? '선생님' : '요청자', "'" + name, state, "'" + text, email, '']]);
      if (admin) {
        var now = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'), one = {};
        featureEnsureCheckHeader_(sheet);
        var chk = sheet.getRange(row, FEATURE_CHECK_COL);
        if (String(chk.getValue()).trim() === '') chk.setValue(now);
        one[id] = true; featureMarkRead_(one, '요청자', now);
      }
      return { status: 'success' };
    });
  });
}

/** 요청자: 내 요청에 달린 선생님 답글을 읽음으로 */
function readFeatureReplies(auth) {
  return reportGuard_(function () {
    var mine = featureMine_(reportVerify_(auth && auth.idToken));
    if (!mine.unread) return { status: 'success' };
    var ids = {};
    mine.mine.forEach(function (x) { ids[x.id] = true; });
    return withLock_(function () {
      featureMarkRead_(ids, '선생님', Utilities.formatDate(new Date(), getTimeZone_(), 'yyyy-MM-dd HH:mm'));
      return { status: 'success' };
    });
  });
}
