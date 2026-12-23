/**
 * API.gs
 * GitHub Pages 화면이 호출하는 창구입니다.
 *  - 화면은 { action: '함수이름', args: [...], adminPassword: '...' } 를 text/plain POST로 보냅니다.
 *  - 서버는 항상 { ok: true, result: ... } 또는 { ok: false, error: '쉬운 말 오류' } JSON으로 답합니다.
 */

// 코드를 고칠 때마다 날짜를 바꿔 두면, 웹앱 주소를 브라우저에서 열어 배포 버전을 확인할 수 있습니다.
var API_VERSION = '2026-12-23 개선요청 답글(replyFeatureRequest·readFeatureReplies)';

// 화면에서 부를 수 있는 함수 목록 (여기 없는 이름은 거절)
var PUBLIC_ACTIONS = {
  getPublicConfig: getPublicConfig,
  checkAdmin: checkAdmin,
  getStudentList: getStudentList,
  submitDiagnostic: submitDiagnostic,
  submitFeatureRequest: submitFeatureRequest,
  submitHelpRequest: submitHelpRequest,
  markHelpRequest: markHelpRequest,
  getWebDashboardData: getWebDashboardData,
  getStudentDashboardData: getStudentDashboardData,
  // 진단분석보고서 (보고서.gs) — 구글 로그인으로 선생님을 확인한 뒤, 볼 수 있는 학급만 돌려줌
  getReportScope: getReportScope,
  getReportLevels: getReportLevels,
  getReportData: getReportData,
  // 구글 로그인한 학생·담임의 학년·반 자동 선택 (계정.gs)
  whoAmI: whoAmI,
  // KMA형 단원평가 결과 저장 (단원평가.gs) → '단원평가' 시트
  submitUnitTest: submitUnitTest
};

/**
 * 다른 .gs 파일에 있는 화면용 함수들
 *  - Apps Script 안에 그 함수가 있으면 자동으로 위 목록에 들어가고, 없으면 조용히 건너뜁니다.
 *  - 그래서 이 API.gs를 통째로 다시 붙여 넣어도 아래 기능들이 빠지지 않습니다.
 *  - 새 기능 함수를 만들면 여기에 이름만 한 줄 추가하세요.
 */
var OPTIONAL_ACTIONS = [
  // 포인트.gs — 연산 포인트 화면(points.html)
  'getMyMathPoints', 'getClassMathPoints', 'getStudentMathPoints', 'giveMathGift', 'cancelMathGift', 
  // 학생기록.gs — 100칸 계산(100/index.html), 말로 푸는 구구단(gugudan.html), 실시간 현황판(live.html)
  'getHundredClass', 'getHundredStatus', 'submitHundred', 'submitGugudan', 'importGugudanLive',
  //보고서유창성.gs - 진단분석보고서의 구구단.100칸계산 
  'getFluencyReport',
  // 풀이기록.gs — points.html의 '🧾 내 풀이 기록' (학생 본인 / 선생님이 고른 학생)
  'getMyAttempts', 'getStudentAttempts',
  // 과제메일.gs — 실시간 현황판(live.html)의 '📧 과제 보내기' (선생님 로그인, 2026-11-27)
  'sendSlowTasks',
  // 기능개선.gs — 첫 화면 🔧 개선요청: 전교 선생님용 목록·확인 (2026-12-02)
  'getFeatureRequests', 'markFeatureRequest',
  // 기능개선.gs — 개선요청 답글: 전교 선생님과 요청한 본인 (2026-12-23)
  'replyFeatureRequest', 'readFeatureReplies',
  // 과제.gs — 곱셈·나눗셈 기준 미달 학생에게 앱 안에서 저절로 과제 (현황판 '📝 과제 기준', 첫 화면 '📌 오늘의 과제', 2026-12-08)
  'getMyTasks', 'getTaskSetup', 'saveTaskRule', 'cancelAppTask',
  // 전교현황.gs — 🚦 전교 연산 현황판(board.html): 1시간마다 계산해 둔 표를 읽음 (선생님 로그인, 2026-12-20)
  'getSchoolBoard',
  // 전교현황.gs — 🚦 나의 신호등(my.html): 로그인한 학생 본인 줄만 (2026-12-20)
  'getMyBoard',
  // 메시지함.gs — 실시간 현황판 💬 메시지를 학생 계정 메시지함·학교 메일로 (선생님 로그인, 2026-12-20)
  'getInboxKeys', 'sendMsgMail'
];
// 요청이 들어올 때 한 번 채움 (이때는 모든 .gs 파일이 다 읽힌 뒤라 파일 순서와 상관없음)
function addOptionalActions_() {
  OPTIONAL_ACTIONS.forEach(function (name) {
    if (!PUBLIC_ACTIONS[name] && typeof globalThis[name] === 'function') PUBLIC_ACTIONS[name] = globalThis[name];
  });
}

// 선생님 비밀번호가 맞아야 실행되는 함수 목록
var ADMIN_ACTIONS = {
  searchStudentsByTarget: searchStudentsByTarget,
  deleteSpecificRecords: deleteSpecificRecords,
  // 기록삭제.gs — 구구단·100칸 계산 기록 삭제 (2026-11-24)
  deleteDrillRecords: deleteDrillRecords
};

function doGet(e) {
  // 주소창에서 웹앱 주소를 열었을 때 "작동 중"인지 확인하는 용도
  // version과 actions를 보면 지금 배포된 코드가 최신인지 바로 알 수 있습니다.
  // missing: OPTIONAL_ACTIONS 가운데 Apps Script에 함수가 없어 빠진 이름 (비어 있어야 정상)
  addOptionalActions_();
  return json_({ ok: true, app: '수학 연산 진단 시스템 API', version: API_VERSION,
    school: getConfig()['학교명'] || '', actions: Object.keys(PUBLIC_ACTIONS),
    missing: OPTIONAL_ACTIONS.filter(function (n) { return !PUBLIC_ACTIONS[n]; }) });
}

function doPost(e) {
  var req = {};
  try {
    addOptionalActions_();
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = req.action;
    var args = Array.isArray(req.args) ? req.args : [];

    if (PUBLIC_ACTIONS.hasOwnProperty(action)) {
      // 기록·포인트가 쌓이는 저장은 로그인한 본인(또는 맡은 학급 선생님)만 — 계정.gs의 learnCheck_
      if (LEARN_GUARDED.indexOf(action) !== -1) {
        var why = learnCheck_(req.idToken, args[0]);
        if (why) return json_({ ok: false, error: why, needLogin: true });
      }
      return json_({ ok: true, result: PUBLIC_ACTIONS[action].apply(null, args) });
    }
    if (ADMIN_ACTIONS.hasOwnProperty(action)) {
      if (!isAdminPassword_(req.adminPassword)) {
        return json_({ ok: false, error: '선생님 비밀번호가 맞지 않습니다.' });
      }
      return json_({ ok: true, result: ADMIN_ACTIONS[action].apply(null, args) });
    }
    if (OPTIONAL_ACTIONS.indexOf(action) !== -1) {
      return json_({ ok: false, error: '서버에 이 기능 파일이 아직 설치되지 않았습니다: ' + action });
    }
    return json_({ ok: false, error: '알 수 없는 요청입니다: ' + action });
  } catch (err) {
    logError_(req.action || 'doPost', err, req);
    if (String(err && err.message) === LOCK_BUSY) {
      return json_({ ok: false, error: '친구들이 한꺼번에 저장하고 있어요. 10초쯤 뒤에 다시 저장을 눌러 주세요.' });
    }
    return json_({ ok: false, error: '서버에서 문제가 생겼습니다. 잠시 후 다시 해 보세요.' });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function logError_(where, err, req) {
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_ERRORS);
    if (!sh) return;
    var safeReq = JSON.parse(JSON.stringify(req || {}));
    delete safeReq.adminPassword; // 비밀번호는 기록하지 않음
    delete safeReq.idToken; // 학습 저장의 로그인 증표도 기록하지 않음
    // 로그인 증표(보고서·포인트의 idToken)도 기록하지 않음
    if (Array.isArray(safeReq.args)) safeReq.args = safeReq.args.map(function (a) { return a && a.idToken ? { idToken: '(생략)' } : a; });
    sh.appendRow([new Date(), where, String(err && err.stack || err), JSON.stringify(safeReq).slice(0, 2000)]);
  } catch (e) { /* 오류 기록 실패는 무시 */ }
}

/**
 * 여러 학생이 동시에 저장할 때 한 명씩 차례로 처리합니다.
 *  - 차례를 최대 30초까지 기다리고, 그래도 안 되면 LOCK_BUSY 오류 (학생 화면에 쉬운 말로 안내)
 *  - 저장을 시트에 확정(flush)한 뒤 다음 사람에게 넘깁니다. (확정 없이 넘기면 두 저장이 같은 줄에 겹칠 수 있음)
 */
var LOCK_BUSY = 'LOCK_BUSY';
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error(LOCK_BUSY);
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}