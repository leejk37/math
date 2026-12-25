/**
 * 포인트.gs — 연산진단 포인트 · 뱃지 · 선물 (스마트스포츠 앱의 보상 방식과 같은 틀)
 *
 * ★ 포인트는 언제나 "단계별"로 판정합니다. 여러 단계를 합친 평균은 쓰지 않습니다.
 *   - 단계 도달 : 그 단계를 '포인트_도달시도수'(기본 3)회 이상 푼 뒤, 판정 점수가 도달 기준 이상이 된 첫 번째 때
 *                 판정 점수 = 보고서.gs와 같은 기준(설정 시트 보고서_판정기준: 평균=그 단계 모든 시도 평균, 최근=마지막 시도)
 *   - 완주      : 그 단계를 처음으로 '포인트_도달시도수'회째 풀었을 때
 *   - 만점      : 그 단계에서 처음 100점을 받았을 때
 *   - 성장      : 그 단계에서 처음으로 첫 시도보다 높은 점수를 받았을 때
 *   - 도달 5단계마다 : 도달한 단계가 5개, 10개, 15개 … 가 될 때마다
 *   같은 단계를 몇 번 다시 풀어도 위 포인트는 단계마다 한 번씩만 받습니다(쉬운 단계 반복으로 포인트 쌓기 방지).
 *   - 80점 이상 : 단계 진단에서 80점 이상 받을 때마다 (2026-12-02부터, 설정 탭 포인트_80점_시작일)
 *   풀이 시간·도움 요청은 포인트에 넣지 않습니다(빨리 풀기 경쟁, 도움 요청 꺼림 방지).
 *
 * 포인트는 기록 탭(종합평가결과·100칸계산·구구단)에서 계산하고, 계산된 포인트는 '수학포인트내역' 탭(통장)에 한 줄씩 쌓습니다(포인트내역.gs).
 *   → 한 번 통장에 적힌 포인트는 규칙 점수를 바꾸거나 기록 줄을 지워도 그대로 남습니다. 새 규칙은 앞으로 받는 포인트부터.
 *   → 모은 포인트 = 통장에 적힌 포인트 + 아직 통장에 적히지 않은 새 포인트
 * 선물로 쓴 포인트만 '수학선물교환' 탭에 한 줄씩 남깁니다. 선물은 선생님만 줄 수 있습니다.
 *
 * 탭 (포인트.gs의 포인트설치 함수가 만듭니다. 여러 번 실행해도 안전)
 *   - 수학포인트규칙 : 항목 | 포인트 | 설명      ← 포인트 숫자만 고치면 됩니다. 0이면 그 포인트를 주지 않음
 *   - 수학선물목록   : 선물 | 포인트 | 설명 | 사용  ← 사용 칸에 X를 적으면 목록에서 숨김
 *   - 수학선물교환   : 교환ID | 일시 | 학년 | 반 | 번호 | 이름 | 선물 | 포인트 | 선생님 | 취소
 * 설정 탭 항목
 *   - 포인트_도달시도수 : 단계 도달을 판정하기 전에 풀어야 하는 횟수 (기본 3)
 *   - 포인트_시작일     : 이 날짜(yyyy-MM-dd)부터 받은 포인트만 셈. 비우면 처음 기록부터(소급)
 *
 * 0번(담임이 학생 입장에서 시험해 보는 번호)은 계산하지 않습니다.
 * 100칸 계산(백칸.gs)·구구단(학생기록.gs의 gugudanBuild_) 포인트와 오늘의 훈련 완료·연속 훈련도 같은 지갑에 합쳐 계산합니다.
 * (2026-11-11 바꿈: 매일 훈련형 — 통과·기록경신·마스터·오늘의 훈련 완료·연속 5·10·20일)
 * (2026-11-19 추가: mpSummary_가 '오늘 모은 포인트'(today)도 셈 — 화면 points.html의 '오늘' 칸)
 * (2026-11-19 빠르게: ① 포인트 화면을 열 때는 통장에 쓰지 않음 — 통장은 통합포인트.gs의 10분 자동 실행과
 *   포인트내역.gs의 저녁 자동 실행이 적음. 모은 포인트 = 통장 + 아직 안 적힌 새 포인트라서 화면 숫자는 같음
 *   ② 종합평가결과 탭은 포인트 계산에 쓰는 앞쪽 칸(제출일시~점수)만 읽음 — mpReadResultsLite_)
 * 필요한 다른 파일: 보고서.gs(reportVerify_·reportScopeOf_·reportAllowed_·reportGuard_·reportErr_·reportBasis_·parseLevel_),
 *                   계정.gs(findStudentByEmail_), 기록.gs(getStudentList·colIdx_·normGrade_), API.gs(withLock_)
 */

var SHEET_MP_RULES = '수학포인트규칙';
var SHEET_MP_GIFTS = '수학선물목록';
var SHEET_MP_SPEND = '수학선물교환';
var HEADERS_MP_RULES = ['항목', '포인트', '설명'];
var HEADERS_MP_GIFTS = ['선물', '포인트', '설명', '사용'];
var HEADERS_MP_SPEND = ['교환ID', '일시', '학년', '반', '번호', '이름', '선물', '포인트', '선생님', '취소'];

var MP_RULE_DEFAULTS = [
  ['80점 이상', 1, '단계 진단에서 80점 이상 받을 때마다 (설정 탭 포인트_80점_시작일부터, 2026-12-02 추가)'],
  ['단계 도달', 10, '한 단계를 정한 횟수(기본 3회) 이상 풀고, 판정 점수가 도달 기준 이상이 된 첫 번째 때 (단계마다 한 번)'],
  ['완주', 3, '한 단계를 정한 횟수(기본 3회)만큼 처음 다 풀었을 때 (단계마다 한 번)'],
  ['만점', 3, '그 단계에서 처음 100점을 받았을 때 (단계마다 한 번)'],
  ['성장', 2, '그 단계에서 처음으로 첫 시도보다 높은 점수를 받았을 때 (단계마다 한 번)'],
  ['도달 5단계마다', 10, '도달한 단계가 5개·10개·15개… 될 때마다'],
  // ── 매일 훈련 (100칸 계산: 백칸.gs, 구구단: 학생기록.gs) ── 통과·기록경신은 × 단계 배율(작은 단계 1 · 중간 2 · 큰 단계 4)
  ['100칸 통과', 1, '100칸 계산: 100칸을 점수 기준 이상, 목표시간 안에 풀 때마다 (같은 계산은 하루 3번까지, × 4). 1학년은 덧셈·뺄셈 25칸 (× 1)'],
  ['100칸 기록경신', 2, '100칸 계산: 처음 3번 뒤, 점수 기준 이상으로 내 최고기록보다 빨리 풀었을 때 (계산마다 하루 한 번, 100칸은 × 4, 1학년 25칸은 × 1)'],
  ['100칸 마스터', 10, '100칸 계산: 한 단계를 서로 다른 3일에 통과했을 때 (단계마다 한 번)'],
  ['구구단 통과', 1, '구구단: 정답률 95% 이상 + 3초 안에 맞힌 문항 90% 이상일 때마다 (같은 단계 하루 3번까지, × 배율 20문항 1 · 40문항 2 · 72문항 4)'],
  ['구구단 기록경신', 2, '구구단: 처음 3번 뒤, 정답률 95% 이상으로 정답 반응시간(중앙값)이 내 최고기록보다 빠를 때 (단계마다 하루 한 번, × 배율)'],
  ['구구단 마스터', 10, '구구단: 한 단계(20·40·72문항)를 서로 다른 3일에 통과했을 때 (단계마다 한 번)'],
  ['오늘의 훈련 완료', 3, '하루에 100칸 덧셈·뺄셈·곱셈·나눗셈을 한 번씩 통과하고 구구단도 정한 횟수만큼 통과했을 때 (2학년은 곱셈까지, 1학년은 구구단 없이 덧셈·뺄셈 25칸만)'],
  ['연속 5일', 10, '오늘의 훈련 완료가 5일 이어졌을 때 (토·일은 건너뜀)'],
  ['연속 10일', 20, '오늘의 훈련 완료가 10일 이어졌을 때'],
  ['연속 20일', 40, '오늘의 훈련 완료가 20일 이어졌을 때 (그 뒤 20일마다 다시)']
];

// 2026-12-26에 바뀐 설명: 규칙 탭에 예전 설명이 그대로 있으면 새 설명으로 보여 줌 (선생님이 직접 고친 설명은 그대로)
var MP_OLD_DESC = [
  '100칸 계산: 점수 기준 이상, 목표시간 안에 풀 때마다 (같은 단계 하루 3번까지, × 배율 25칸 1 · 50칸 2 · 100칸 4)',
  '100칸 계산: 처음 3번 뒤, 점수 기준 이상으로 내 최고기록보다 빨리 풀었을 때 (단계마다 하루 한 번, × 배율)',
  '하루에 정한 훈련을 모두 통과했을 때 (설정 탭 포인트_오늘완료_구구단 · 포인트_오늘완료_100칸)'
];

var MP_GIFT_DEFAULTS = [
  ['칭찬 도장 한 칸', 20, '예시입니다. 학급에 맞게 고쳐 쓰세요', 'O'],
  ['원하는 자리에 하루 앉기', 50, '예시', 'O'],
  ['급식 먼저 먹기', 80, '예시', 'O'],
  ['선생님과 보드게임 한 판', 120, '예시', 'O']
];

var MP_CONFIG_DEFAULTS = [
  ['포인트_도달시도수', '3', '연산진단 포인트: 단계 도달을 판정하기 전에 그 단계를 풀어야 하는 횟수'],
  ['포인트_시작일', '', '연산진단 포인트: 이 날짜(예: 2026-11-10)부터 받은 포인트만 셈. 비우면 처음 기록부터 모두 셈'],
  ['포인트_80점_시작일', '2026-12-02', "'80점 이상' 포인트: 이 날짜부터 80점 이상 받은 기록만 셈 (비우면 2026-12-02)"],
  ['포인트_하루통과횟수', '3', '매일 훈련: 같은 단계를 하루에 몇 번까지 통과 포인트를 줄지 (100칸·구구단)'],
  ['포인트_오늘완료_구구단', '2', '오늘의 훈련 완료: 하루에 구구단을 몇 번 통과해야 하는지 (20문항 이상)'],
  ['포인트_오늘완료_100칸', '모든단계', '오늘의 훈련 완료: 100칸 조건 — 모든단계·연산별(100칸 덧·뺄·곱·나 각 1번, 1학년은 덧·뺄 25칸, 2학년은 곱셈까지) · 아무단계(1번)']
];

// 뱃지: 누적 기준이라 선물을 받아도 사라지지 않음
var MP_BADGES = [
  { id: 'reach1', icon: '🌱', name: '첫 도달', desc: '처음으로 한 단계에 도달', key: 'reach', n: 1 },
  { id: 'reach5', icon: '🌿', name: '5단계 도달', desc: '도달한 단계 5개', key: 'reach', n: 5 },
  { id: 'reach10', icon: '🌳', name: '10단계 도달', desc: '도달한 단계 10개', key: 'reach', n: 10 },
  { id: 'reach20', icon: '⛰️', name: '20단계 도달', desc: '도달한 단계 20개', key: 'reach', n: 20 },
  { id: 'reach40', icon: '🚀', name: '40단계 도달', desc: '도달한 단계 40개', key: 'reach', n: 40 },
  { id: 'done10', icon: '🔁', name: '끈기', desc: '완주한 단계 10개', key: 'done', n: 10 },
  { id: 'perfect3', icon: '💯', name: '만점 3', desc: '만점을 받은 단계 3개', key: 'perfect', n: 3 },
  { id: 'perfect10', icon: '👑', name: '만점 10', desc: '만점을 받은 단계 10개', key: 'perfect', n: 10 },
  { id: 'grow5', icon: '📈', name: '성장 5', desc: '첫 시도보다 점수가 오른 단계 5개', key: 'grow', n: 5 },
  { id: 'h1', icon: '💯', name: '100칸 첫 도달', desc: '100칸 계산 한 단계 도달', key: 'h100reach', n: 1 },
  { id: 'h6', icon: '⚡', name: '100칸 6단계', desc: '100칸 계산 6단계 도달', key: 'h100reach', n: 6 },
  { id: 'hm4', icon: '🎯', name: '100칸 마스터 4', desc: '100칸 계산 4단계 마스터', key: 'h100master', n: 4 },
  { id: 'hm12', icon: '🏅', name: '100칸 마스터 12', desc: '100칸 계산 12단계 모두 마스터', key: 'h100master', n: 12 },
  { id: 'gm3', icon: '✖️', name: '구구단 마스터', desc: '구구단 20·40·72문항 모두 마스터', key: 'guguMaster', n: 3 },
  { id: 'st5', icon: '🔥', name: '5일 연속', desc: '오늘의 훈련 완료 5일 연속', key: 'streak', n: 5 },
  { id: 'st20', icon: '☄️', name: '20일 연속', desc: '오늘의 훈련 완료 20일 연속', key: 'streak', n: 20 },
  { id: 'pt100', icon: '⭐', name: '100포인트', desc: '모은 포인트 100', key: 'earned', n: 100 },
  { id: 'pt300', icon: '🌟', name: '300포인트', desc: '모은 포인트 300', key: 'earned', n: 300 },
  { id: 'pt600', icon: '🏆', name: '600포인트', desc: '모은 포인트 600', key: 'earned', n: 600 }
];

// ------------------------------------------------------------
// 설치: Apps Script 편집기에서 포인트.gs의 포인트설치 함수를 한 번 실행합니다.
// ------------------------------------------------------------
function 포인트설치() {
  var ss = SpreadsheetApp.getActive(), report = [];
  mpEnsureSheet_(ss, SHEET_MP_RULES, HEADERS_MP_RULES, MP_RULE_DEFAULTS, report);
  mpEnsureSheet_(ss, SHEET_MP_GIFTS, HEADERS_MP_GIFTS, MP_GIFT_DEFAULTS, report);
  mpEnsureSheet_(ss, SHEET_MP_SPEND, HEADERS_MP_SPEND, null, report);
  mpEnsureSheet_(ss, SHEET_MP_LEDGER, HEADERS_MP_LEDGER, null, report); // 수학포인트내역 (포인트내역.gs)
  hundredInstall_(ss, report); // 100칸계산 · 100칸기준 탭 (백칸.gs)

  // 규칙 탭: 새로 생긴 항목만 아래에 붙임 (선생님이 고친 숫자는 그대로)
  var rs = ss.getSheetByName(SHEET_MP_RULES);
  var have = rs.getLastRow() > 1 ? rs.getRange(2, 1, rs.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var addR = MP_RULE_DEFAULTS.filter(function (r) { return have.indexOf(r[0]) === -1; });
  if (have.length && addR.length) { rs.getRange(rs.getLastRow() + 1, 1, addR.length, 3).setValues(addR); report.push('• 수학포인트규칙 탭에 항목을 추가했습니다: ' + addR.map(function (r) { return r[0]; }).join(', ')); }

  var cfg = ss.getSheetByName(CONFIG_SHEET);
  if (cfg) {
    var keys = cfg.getLastRow() > 1 ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
    var add = MP_CONFIG_DEFAULTS.filter(function (r) { return keys.indexOf(r[0]) === -1; });
    if (add.length) { cfg.getRange(cfg.getLastRow() + 1, 1, add.length, 3).setValues(add); report.push('• 설정 탭에 항목을 추가했습니다: ' + add.map(function (r) { return r[0]; }).join(', ')); }
  }
  clearConfigCache();
  var msg = '포인트 설치 완료\n\n' + (report.join('\n') || '• 이미 모두 설치되어 있습니다.');
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}

function mpEnsureSheet_(ss, name, headers, rows, report) {
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); report.push('• ' + name + ' 탭을 새로 만들었습니다.'); }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (rows && rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  return sh;
}

// ------------------------------------------------------------
// 시트 읽기
// ------------------------------------------------------------
function mpRules_() {
  var rules = {};
  MP_RULE_DEFAULTS.forEach(function (r) { rules[r[0]] = { pts: r[1], desc: r[2] }; });
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_RULES);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
      var k = String(r[0]).trim();
      if (!rules[k]) return; // 모르는 항목 이름은 무시 (이름을 바꾸면 기본값으로 계산)
      var v = Number(r[1]);
      if (String(r[1]).trim() !== '' && !isNaN(v)) rules[k].pts = Math.max(0, Math.round(v));
      if (String(r[2]).trim() && MP_OLD_DESC.indexOf(String(r[2]).trim()) === -1) rules[k].desc = String(r[2]).trim();
    });
  }
  return rules;
}

function mpGifts_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_GIFTS);
  var rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues() : MP_GIFT_DEFAULTS;
  return rows.filter(function (r) { return String(r[0]).trim() && Number(r[1]) > 0 && String(r[3]).trim().toUpperCase() !== 'X'; })
    .map(function (r) { return { name: String(r[0]).trim(), pts: Math.round(Number(r[1])), desc: String(r[2] || '').trim() }; })
    .sort(function (a, b) { return a.pts - b.pts; });
}

/** 선물로 쓴 포인트: { '4|해반|7': { spent: 50, list: [...] } } */
function mpSpending_(grade, classNum) {
  var out = {};
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_SPEND);
  if (!sh || sh.getLastRow() < 2) return out;
  var G = normGrade_(grade), C = String(classNum).trim(), tz = getTimeZone_();
  sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS_MP_SPEND.length).getValues().forEach(function (r) {
    if (normGrade_(r[2]) !== G || String(r[3]).trim() !== C) return;
    var key = String(r[4]).trim(), cancelled = !!String(r[9]).trim();
    if (!out[key]) out[key] = { spent: 0, list: [] };
    if (!cancelled) out[key].spent += Number(r[7]) || 0;
    out[key].list.push({ id: String(r[0]), day: r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd HH:mm') : String(r[1]),
      gift: String(r[6]), pts: Number(r[7]) || 0, teacher: String(r[8]), cancelled: cancelled });
  });
  Object.keys(out).forEach(function (k) { out[k].list.reverse(); });
  return out;
}

function mpOptions_() {
  var cfg = getConfig(), tz = getTimeZone_();
  return {
    rules: mpRules_(),
    reach: Number(cfg['보고서_도달기준']) || 80,
    basis: reportBasis_(cfg),
    minTries: Math.max(1, parseInt(cfg['포인트_도달시도수'], 10) || 3),
    from: mpDayText_(cfg['포인트_시작일'], tz),
    from80: mpDayText_(cfg['포인트_80점_시작일'], tz) || '2026-12-02',
    dailyCap: Math.max(1, parseInt(cfg['포인트_하루통과횟수'], 10) || 3),
    guguNeed: Math.max(0, parseInt(cfg['포인트_오늘완료_구구단'], 10) || 0),
    hundredMode: String(cfg['포인트_오늘완료_100칸'] || '모든단계').trim(),
    month: Utilities.formatDate(new Date(), tz, 'yyyy-MM'),
    dayOf: function (d) {
      var t = d instanceof Date ? d : new Date(d);
      return isNaN(t.getTime()) ? '' : Utilities.formatDate(t, tz, 'yyyy-MM-dd');
    }
  };
}

/** 설정 칸의 날짜를 'yyyy-MM-dd' 글자로 (시트가 날짜로 바꿔 저장해도 맞게 읽음) */
function mpDayText_(v, tz) {
  if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  return String(v || '').trim();
}

function mpReadSheet_(name) {
  try { return reportReadSheet_(name) || []; } catch (e) { return []; }
}

/**
 * 종합평가결과 탭을 포인트 계산에 쓰는 칸까지만 읽기 (2026-11-19)
 * mathPointsBuild_는 제출일시·학년·반·번호·이름·영역·단계·점수만 씀 → 그 가운데 가장 오른쪽 칸까지만 읽음 (Q1~·풀이방법은 읽지 않음)
 */
function mpReadResultsLite_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
  if (!sh || sh.getLastRow() < 1) return [];
  var lastCol = sh.getLastColumn();
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var need = [colIdx_(head, '제출일시', 0), colIdx_(head, '학년', 1), colIdx_(head, '반', 2), colIdx_(head, '번호', 3),
    colIdx_(head, '이름', 4), colIdx_(head, '영역', 5), colIdx_(head, '단계', 6), colIdx_(head, '점수', 7)];
  var width = Math.min(lastCol, Math.max.apply(null, need) + 1);
  return sh.getRange(1, 1, sh.getLastRow(), width).getValues();
}

/** 단계 진단 + 100칸 계산 + 구구단 포인트를 학생별로 합치고, 오늘의 훈련 완료·연속 훈련을 더함 */
function mpBuildAll_(grade, classNum, onlyNum, o) {
  var calc = mathPointsBuild_({ results: mpReadResultsLite_(), grade: grade, classNum: classNum, onlyNum: onlyNum,
    rules: o.rules, reach: o.reach, basis: o.basis, minTries: o.minTries, from: o.from, from80: o.from80, dayOf: o.dayOf });
  var stagesH = hundredStages_();
  var hund = hundredBuild_({ rows: mpReadSheet_(SHEET_H100), grade: grade, classNum: classNum, onlyNum: onlyNum,
    stages: stagesH.map, rules: o.rules, from: o.from, dayOf: o.dayOf, dailyCap: o.dailyCap });
  var gugu = gugudanBuild_({ rows: mpReadSheet_(SR_SHEET_GUGU), grade: grade, classNum: classNum, onlyNum: onlyNum,
    rules: o.rules, from: o.from, dayOf: o.dayOf, dailyCap: o.dailyCap });
  function ensure(n, name) {
    if (!calc[n]) calc[n] = { name: name, events: [], levels: [], counts: { reach: 0, done: 0, perfect: 0, grow: 0 } };
    return calc[n];
  }
  Object.keys(hund).forEach(function (n) {
    var h = hund[n], c = ensure(n, h.name);
    c.events = c.events.concat(h.events);
    c.hundred = Object.keys(h.stages).map(function (k) { return h.stages[k]; }).sort(function (a, b) { return a.no - b.no; });
    c.counts.h100reach = h.counts.h100reach;
    c.counts.h100master = h.counts.h100master;
  });
  Object.keys(gugu).forEach(function (n) {
    var g = gugu[n], c = ensure(n, g.name);
    c.events = c.events.concat(g.events);
    c.gugudan = Object.keys(g.stages).map(function (k) { return g.stages[k]; }).sort(function (a, b) { return a.no - b.no; });
    c.counts.guguMaster = g.counts.guguMaster;
  });
  var allStages = stagesH.list.map(function (s) { return s.name; });
  Object.keys(calc).forEach(function (n) {
    var r = mpDailyBuild_((hund[n] || {}).passDays || {}, (gugu[n] || {}).passDays || {}, o, allStages, hundredOpsOf_(normGrade_(grade)), String(normGrade_(grade)) === '1');
    calc[n].events = calc[n].events.concat(r.events);
    calc[n].counts.streak = r.maxStreak;
    calc[n].daily = { days: r.days, streak: r.streak, maxStreak: r.maxStreak };
  });
  return calc;
}

// ------------------------------------------------------------
// 오늘의 훈련 완료 · 연속 훈련 (시트를 쓰지 않는 계산 — 그대로 떼어 시험할 수 있음)
// hp: 100칸 { day: { t, stages:{}, ops:{} } }, gp: 구구단 { day: { t, n } }
// o: { rules, guguNeed, hundredMode('모든단계'|'연산별'|'아무단계') }, allStages: 100칸 12단계 이름
// 연속: 완료한 날 다음 평일(월~금)에 또 완료하면 이어짐. 토·일은 건너뜀, 평일 하루라도 빠지면 다시 1일부터
// ------------------------------------------------------------
var MP_OPS4 = ['덧셈', '뺄셈', '곱셈', '나눗셈'];

// ops: 2026-12-26부터 필요한 계산(학년마다 다름, hundredOpsOf_) — 25·50칸을 빼서 '모든단계'도 계산마다 한 번이면 됨
// noGugu: true면 2026-12-26부터 구구단 조건을 뺌 (1학년은 구구단을 배우지 않음)
function mpDailyBuild_(hp, gp, o, allStages, ops, noGugu) {
  function pts(k) { return o.rules[k] ? o.rules[k].pts : 0; }
  function hundredOk(d) {
    var x = hp[d]; if (!x) return false;
    if (o.hundredMode === '아무단계') return Object.keys(x.stages).length > 0;
    if (ops && d >= H100_BIG_FROM) return ops.every(function (op) { return x.ops[op]; });
    if (o.hundredMode === '연산별') return MP_OPS4.every(function (op) { return x.ops[op]; });
    return allStages.every(function (s) { return x.stages[s]; });
  }
  function guguOk(d) { return (noGugu && d >= H100_BIG_FROM) || o.guguNeed <= 0 || ((gp[d] && gp[d].n) || 0) >= o.guguNeed; }
  function nextWeekday(d) {
    var t = new Date(d + 'T12:00:00Z');
    do { t.setUTCDate(t.getUTCDate() + 1); } while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
    return t.toISOString().slice(0, 10);
  }
  var days = {}; Object.keys(hp).forEach(function (d) { days[d] = 1; }); Object.keys(gp).forEach(function (d) { days[d] = 1; });
  var done = Object.keys(days).sort().filter(function (d) { return hundredOk(d) && guguOk(d); });
  var events = [], streak = 0, maxStreak = 0, prev = null;
  done.forEach(function (d) {
    var t = Math.max((hp[d] && hp[d].t) || 0, (gp[d] && gp[d].t) || 0);
    streak = (prev && nextWeekday(prev) === d) ? streak + 1 : 1;
    prev = d; maxStreak = Math.max(maxStreak, streak);
    function add(kind, label) { var p = pts(kind); if (p > 0) events.push({ t: t, day: d, op: '매일 훈련', level: label, no: 0, kind: kind, pts: p }); }
    add('오늘의 훈련 완료', '오늘의 훈련 완료');
    if (streak === 5) add('연속 5일', '5일 연속 훈련');
    else if (streak === 10) add('연속 10일', '10일 연속 훈련');
    else if (streak >= 20 && streak % 20 === 0) add('연속 20일', streak + '일 연속 훈련');
  });
  // 지금 이어지고 있는 연속 일수 (마지막 완료일 다음 평일이 아직 안 지났으면 유지)
  return { events: events, days: done.length, streak: streak, maxStreak: maxStreak, lastDay: prev };
}

// ------------------------------------------------------------
// 화면에서 부르는 함수 (API.gs의 PUBLIC_ACTIONS에 등록)
// ------------------------------------------------------------

/** 로그인한 학생 본인의 포인트. 선생님 계정이면 role: 'teacher'만 돌려줌 */
function getMyMathPoints(auth) {
  return reportGuard_(function () {
    var email = reportVerify_(auth && auth.idToken);
    var domain = String(getConfig()['학교도메인'] || '').trim().toLowerCase().replace(/^@/, '');
    var st = (!domain || email.slice(-(domain.length + 1)) === '@' + domain) ? findStudentByEmail_(email) : null;
    if (!st) {
      try { reportScopeOf_(email); return { status: 'success', role: 'teacher', email: email }; }
      catch (e) { throw reportErr_(email + ' 계정은 학생명부에 없습니다. 선생님께 학생명부 이메일 칸 등록을 부탁해 주세요.'); }
    }
    var one = mpStudentDetail_(st.grade, st.classNum, st.num, st.name);
    one.status = 'success'; one.role = 'student'; one.email = email;
    return one;
  });
}

/** 선생님: 한 반의 학생별 포인트 목록 (통장에는 쓰지 않음 — 2026-11-19) */
function getClassMathPoints(auth, grade, classNum) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 포인트를 볼 권한이 없습니다.');
    var o = mpOptions_();
    var roster = (getStudentList()[normGrade_(grade)] || {})[String(classNum).trim()] || {};
    var calc = mpBuildAll_(grade, classNum, null, o);
    var emails = mpRosterEmails_(grade, classNum);
    var led = mpLedgerIndex_();
    var spend = mpSpending_(grade, classNum);
    var nums = Object.keys(roster).filter(function (n) { return n !== '0'; });
    Object.keys(calc).forEach(function (n) { if (nums.indexOf(n) === -1) nums.push(n); });
    nums.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
    var students = nums.map(function (n) {
      var s = mpSummary_(calc[n], spend[n], o.month, mpLedgerFor_(led, grade, classNum, n, emails[n]), { g: grade, c: classNum, n: n });
      return { num: n, name: roster[n] || (calc[n] && calc[n].name) || '', earned: s.earned, spent: s.spent, left: s.left,
        month: s.month, today: s.today, reach: s.counts.reach, perfect: s.counts.perfect, badges: s.badges.filter(function (b) { return b.got; }).length,
        streak: (calc[n] && calc[n].daily && calc[n].daily.streak) || 0 };
    });
    return { status: 'success', grade: normGrade_(grade), classNum: String(classNum).trim(), students: students,
      gifts: mpGifts_(), badgeTotal: MP_BADGES.length, rules: mpRuleList_(o), minTries: o.minTries };
  });
}

/** 선생님: 학생 한 명 자세히 */
function getStudentMathPoints(auth, grade, classNum, num) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 포인트를 볼 권한이 없습니다.');
    var roster = (getStudentList()[normGrade_(grade)] || {})[String(classNum).trim()] || {};
    var one = mpStudentDetail_(grade, classNum, num, roster[String(num)] || '');
    one.status = 'success';
    return one;
  });
}

/** 선생님: 선물 주기 (포인트 차감) — req: { grade, classNum, num, gift } */
function giveMathGift(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급에 선물을 줄 권한이 없습니다.');
    var gift = mpGifts_().filter(function (g) { return g.name === String(req.gift || ''); })[0];
    if (!gift) throw reportErr_('선물 목록에 없는 선물입니다. 화면을 새로 고쳐 주세요.');
    var num = String(req.num || '').trim();
    if (!num || num === '0') throw reportErr_('학생을 골라 주세요.');
    var roster = (getStudentList()[normGrade_(req.grade)] || {})[String(req.classNum).trim()] || {};

    return withLock_(function () {
      MP_LOCKED = true;   // 잠금 안: 통장 적기가 잠금을 다시 기다리지 않게
      var one = mpStudentDetail_(req.grade, req.classNum, num, roster[num] || '');
      if (one.left < gift.pts) throw reportErr_((one.name || num + '번') + ' 학생의 남은 포인트(' + one.left + ')가 ' + gift.name + '(' + gift.pts + ')보다 적습니다.');
      var ss = SpreadsheetApp.getActive();
      var sh = mpEnsureSheet_(ss, SHEET_MP_SPEND, HEADERS_MP_SPEND, null, []);
      sh.appendRow([Utilities.getUuid().slice(0, 8), new Date(), normGrade_(req.grade), String(req.classNum).trim(), num,
        one.name, gift.name, gift.pts, email, '']);
      mpLedgerSync_(req.grade, req.classNum, null, Object.assign({}, roster), mpRosterEmails_(req.grade, req.classNum));   // 통장에 −포인트
      return { status: 'success', message: (one.name || num + '번') + ' 학생에게 ' + gift.name + '을(를) 주었습니다. (−' + gift.pts + ')',
        left: one.left - gift.pts };
    });
  });
}

/** 선생님: 선물 주기 취소 — req: { grade, classNum, id } (줄을 지우지 않고 취소 칸에 표시) */
function cancelMathGift(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급의 선물을 취소할 권한이 없습니다.');
    return withLock_(function () {
      MP_LOCKED = true;
      var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_MP_SPEND);
      if (!sh || sh.getLastRow() < 2) throw reportErr_('취소할 기록이 없습니다.');
      var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) !== String(req.id)) continue;
        var row = sh.getRange(i + 2, 1, 1, HEADERS_MP_SPEND.length).getValues()[0];
        if (normGrade_(row[2]) !== normGrade_(req.grade) || String(row[3]).trim() !== String(req.classNum).trim()) break;
        sh.getRange(i + 2, 10).setValue('취소 ' + Utilities.formatDate(new Date(), getTimeZone_(), 'yyyy-MM-dd HH:mm') + ' ' + email);
        var roster = (getStudentList()[normGrade_(req.grade)] || {})[String(req.classNum).trim()] || {};
        mpLedgerSync_(req.grade, req.classNum, null, Object.assign({}, roster), mpRosterEmails_(req.grade, req.classNum));   // 통장에 +포인트
        return { status: 'success', message: row[6] + ' 선물을 취소하고 ' + row[7] + '포인트를 돌려주었습니다.' };
      }
      throw reportErr_('취소할 기록을 찾지 못했습니다.');
    });
  });
}

// ------------------------------------------------------------
// 학생 한 명 자세히 (학생 본인 화면과 선생님 화면이 함께 씀)
// 2026-11-19: 화면을 열 때 통장에 쓰지 않음(잠금 기다림·쓰기 시간 없어짐). 통장은 통합포인트.gs 10분 자동 실행과 저녁 자동 실행이 적음
// ------------------------------------------------------------
function mpStudentDetail_(grade, classNum, num, name) {
  var o = mpOptions_();
  num = String(num).trim();
  var calc = mpBuildAll_(grade, classNum, num, o);
  var emails = mpRosterEmails_(grade, classNum);
  var led = mpLedgerFor_(mpLedgerIndex_(), grade, classNum, num, emails[num]);
  var me = calc[num], sp = mpSpending_(grade, classNum)[num];
  var s = mpSummary_(me, sp, o.month, led, { g: grade, c: classNum, n: num });
  var gifts = mpGifts_();
  var next = gifts.filter(function (g) { return g.pts > s.left; })[0] || null;
  var cfg = getConfig();
  return {
    grade: normGrade_(grade), classNum: String(classNum).trim(), num: num, name: name || (me && me.name) || '',
    earned: s.earned, spent: s.spent, left: s.left, month: s.month, today: s.today, counts: s.counts, badges: s.badges,
    events: me ? me.events.slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 40) : [],
    levels: me ? me.levels : [],
    hundred: (me && me.hundred) || [],
    gugudan: (me && me.gugudan) || [],
    daily: (me && me.daily) || { days: 0, streak: 0, maxStreak: 0 },
    gifts: gifts, next: next ? { name: next.name, pts: next.pts, need: next.pts - s.left } : null,
    giftLog: sp ? sp.list : [],
    rules: mpRuleList_(o), minTries: o.minTries, reach: o.reach, basis: o.basis,
    schoolName: cfg['학교명'] || ''
  };
}

function mpRuleList_(o) {
  return MP_RULE_DEFAULTS.map(function (r) { return { name: r[0], pts: o.rules[r[0]].pts, desc: o.rules[r[0]].desc }; });
}

/**
 * led: 통장(수학포인트내역)에 적힌 이 학생의 줄 { 고유키: { day, pts } }, id: { g, c, n }
 * 모은 포인트 = 통장에 적힌 포인트(적힌 그때의 점수 그대로) + 아직 통장에 없는 새 포인트
 * 이번 달(month)·오늘(today)도 같은 방법으로 셈 — 포인트가 생긴 날(발생일) 기준
 */
function mpSummary_(me, sp, month, led, id) {
  var earned = 0, monthPts = 0, todayPts = 0;
  var today = Utilities.formatDate(new Date(), getTimeZone_(), 'yyyy-MM-dd');
  var counts = { reach: 0, done: 0, perfect: 0, grow: 0, h100reach: 0, h100master: 0, guguMaster: 0, streak: 0, earned: 0 };
  led = led || {};
  Object.keys(led).forEach(function (k) {
    var x = led[k]; earned += x.pts;
    if (String(x.day).slice(0, 7) === month) monthPts += x.pts;
    if (String(x.day).slice(0, 10) === today) todayPts += x.pts;
  });
  if (me) {
    me.events.forEach(function (e) {
      if (id && led[mpEventKey_(id.g, id.c, id.n, e)]) return;   // 이미 통장에 있음
      earned += e.pts; if (e.day.slice(0, 7) === month) monthPts += e.pts;
      if (e.day === today) todayPts += e.pts;
    });
    counts.reach = me.counts.reach; counts.done = me.counts.done; counts.perfect = me.counts.perfect; counts.grow = me.counts.grow;
    counts.h100reach = me.counts.h100reach || 0;
    counts.h100master = me.counts.h100master || 0;
    counts.guguMaster = me.counts.guguMaster || 0;
    counts.streak = me.counts.streak || 0;
  }
  counts.earned = earned;
  var spent = sp ? sp.spent : 0;
  var badges = MP_BADGES.map(function (b) {
    return { id: b.id, icon: b.icon, name: b.name, desc: b.desc, got: counts[b.key] >= b.n, have: counts[b.key], need: b.n };
  });
  return { earned: earned, spent: spent, left: earned - spent, month: monthPts, today: todayPts, counts: counts, badges: badges };
}

// ------------------------------------------------------------
// 아래는 시트·구글 서비스를 쓰지 않는 계산 부분 (그대로 떼어 시험할 수 있음)
// o: { results, grade, classNum, onlyNum?, rules, reach, basis, minTries, from, dayOf }
// 돌려줌: { 번호: { name, events: [{t, day, op, level, no, kind, pts}], levels: [...], counts } }
// ------------------------------------------------------------
function mathPointsBuild_(o) {
  var data = o.results || [], out = {};
  if (data.length < 2) return out;
  var h = data[0];
  var dIdx = colIdx_(h, '제출일시', 0), gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
  var nIdx = colIdx_(h, '이름', 4), opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6), scIdx = colIdx_(h, '점수', 7);
  var G = normGrade_(o.grade), C = String(o.classNum).trim(), only = o.onlyNum != null ? String(o.onlyNum).trim() : null;
  var rules = o.rules, minTries = o.minTries || 3, from = o.from || '';
  function pts(name) { return rules[name] ? rules[name].pts : 0; }

  // 1) 학생 → 영역|단계 → 시도 목록
  var by = {};
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[gIdx]) !== G || String(r[cIdx]).trim() !== C) continue;
    var num = String(r[numIdx]).trim();
    if (!num || num === '0' || (only !== null && num !== only)) continue;
    var op = String(r[opIdx]).trim(), lv = String(r[lvIdx]).trim();
    if (!op || !lv) continue;
    var day = o.dayOf(r[dIdx]);
    if (!day) continue;
    var t = r[dIdx] instanceof Date ? r[dIdx].getTime() : new Date(r[dIdx]).getTime();
    if (!by[num]) by[num] = { name: String(r[nIdx]).trim(), lv: {} };
    var key = op + '|' + lv;
    if (!by[num].lv[key]) by[num].lv[key] = { op: op, level: lv, att: [] };
    by[num].lv[key].att.push({ t: t || 0, i: i, day: day, score: Number(r[scIdx]) || 0 });
  }

  // 2) 단계마다 시간 순서로 따라가며 포인트 판정
  Object.keys(by).forEach(function (num) {
    var S = by[num], events = [], levels = [], reachEvents = [];
    var counts = { reach: 0, done: 0, perfect: 0, grow: 0 };
    // 시작일 이후의 일만 포인트·뱃지 개수에 넣음 (시작일 전의 일은 '이미 한 일'로만 기억)
    function inRange(a) { return !from || a.day >= from; }
    function give(a, x, kind, countKey) {
      if (!inRange(a)) return 0;
      if (countKey) counts[countKey]++;
      var p = pts(kind);
      if (p > 0) { events.push({ t: a.t, day: a.day, op: x.op, level: x.level, no: x.no, kind: kind, pts: p }); return p; }
      return 0;
    }
    Object.keys(S.lv).forEach(function (key) {
      var L = S.lv[key], info = parseLevel_(L.level);
      L.no = info.no;
      var a = L.att.sort(function (p, q) { return p.t - q.t || p.i - q.i; });
      var sum = 0, first = a[0].score, reached = null, perfect = false, grew = false, done = false, got = 0;
      a.forEach(function (z, k) {
        sum += z.score;
        var n = k + 1, mean = Math.round(sum / n);
        // 80점 이상: 받을 때마다 (단계마다 한 번이 아님) — 포인트_80점_시작일부터
        if (z.score >= 80 && (!o.from80 || z.day >= o.from80)) got += give(z, L, '80점 이상');
        if (!done && n >= minTries) { done = true; got += give(z, L, '완주', 'done'); }
        if (!perfect && z.score >= 100) { perfect = true; got += give(z, L, '만점', 'perfect'); }
        if (!grew && k > 0 && z.score > first) { grew = true; got += give(z, L, '성장', 'grow'); }
        var judge = o.basis === '최근' ? z.score : mean;
        if (!reached && n >= minTries && judge >= o.reach) {
          reached = z.day; got += give(z, L, '단계 도달', 'reach');
          if (inRange(z)) reachEvents.push(z);
        }
      });
      var scores = a.map(function (z) { return z.score; });
      levels.push({ op: L.op, level: L.level, no: info.no, code: info.code, tries: a.length, scores: scores.slice(-6),
        avg: Math.round(sum / a.length), best: Math.max.apply(null, scores), reached: reached,
        needMore: reached ? 0 : Math.max(0, minTries - a.length), pts: got, lastDay: a[a.length - 1].day });
    });
    // 도달 5단계마다 (도달한 순서대로)
    reachEvents.sort(function (p, q) { return p.t - q.t; }).forEach(function (z, k) {
      if ((k + 1) % 5 === 0) give(z, { op: '', level: '도달 ' + (k + 1) + '단계', no: 0 }, '도달 5단계마다');
    });
    levels.sort(function (p, q) { return p.op.localeCompare(q.op, 'ko') || p.no - q.no; });
    out[num] = { name: S.name, events: events, levels: levels, counts: counts };
  });
  return out;
}
