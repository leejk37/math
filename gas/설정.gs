/**
 * 설정.gs
 * 학교마다 다른 값은 코드에 적지 않고 모두 '설정' 시트에서 읽습니다.
 * 코드에서는 항상 getConfig() 하나로 읽습니다.
 */

var CONFIG_SHEET = '설정';

// [항목, 기본값, 설명]  — 설치.gs의 설치 함수가 이 목록으로 '설정' 시트를 만듭니다.
var CONFIG_DEFAULTS = [
  ['학교명', '', '학생 화면 제목 등에 표시됩니다 (예: ○○초등학교)'],
  ['학교도메인', '', '학교 구글 계정 도메인 (예: school.es.kr) — 이후 계정 로그인 기능에서 사용'],
  ['학년도', String(new Date().getFullYear()), '기록 구분용'],
  ['관리자이메일', '', '이 앱을 관리하는 교사 이메일'],
  ['기능개선_알림메일', '', '🔧 기능개선요구가 들어오면 메일을 받을 주소(쉼표로 여러 명). 비우면 관리자이메일로 보냄'],
  ['관리자비밀번호', '', '🔒 선생님 메뉴(기록 삭제·지원대상검색) 비밀번호 — 꼭 채우세요. 화면 코드(GitHub)에는 들어가지 않습니다'],
  ['웹앱주소', '', '배포 후 받은 웹 앱 URL (…/exec). GitHub 화면의 config.js에도 같은 주소를 넣습니다'],
  ['시간대', 'Asia/Seoul', '오늘 날짜 계산 기준']
];

/** '설정' 시트 값을 { 항목: 값 } 형태로 돌려줍니다. 5분간 캐시합니다. */
function getConfig() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('CONFIG');
  if (cached) return JSON.parse(cached);

  var config = {};
  CONFIG_DEFAULTS.forEach(function (r) { config[r[0]] = r[1]; });

  var sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG_SHEET);
  if (sheet && sheet.getLastRow() > 1) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
    values.forEach(function (r) {
      var key = String(r[0]).trim();
      if (key) config[key] = String(r[1]).trim();
    });
  }

  cache.put('CONFIG', JSON.stringify(config), 300);
  return config;
}

function clearConfigCache() {
  CacheService.getScriptCache().remove('CONFIG');
}

/** '설정' 시트를 고치면 캐시를 바로 지워서 새 값이 즉시 반영되게 합니다. (단순 트리거) */
function onEdit(e) {
  try {
    if (e && e.range && e.range.getSheet().getName() === CONFIG_SHEET) clearConfigCache();
  } catch (err) { /* 무시 */ }
}

function getTimeZone_() {
  return getConfig()['시간대'] || Session.getScriptTimeZone() || 'Asia/Seoul';
}

/** 화면(GitHub)에 보내도 되는 값만 골라서 돌려줍니다. 비밀번호는 절대 포함하지 않습니다. */
function getPublicConfig() {
  var c = getConfig();
  return { schoolName: c['학교명'] || '', schoolYear: c['학년도'] || '' };
}

/** 선생님 비밀번호 확인 (화면의 🔒 선생님 메뉴에서 호출) */
function checkAdmin(password) {
  return { ok: isAdminPassword_(password) };
}

function isAdminPassword_(password) {
  var saved = getConfig()['관리자비밀번호'];
  return !!saved && String(password || '') === saved;
}