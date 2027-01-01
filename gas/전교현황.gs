/**
 * 전교현황.gs — 🚦 전교 연산 현황판 (선생님 전용, 2026-12-20)
 *
 * 화면: GitHub 저장소의 board.html — 전교생 이름 옆에 신호등(그린·앰버·레드) 3개
 *       [단계 진단] [100칸 계산] [구구단]
 *
 * ★ 서버 부담을 줄이려고 화면이 열릴 때마다 계산하지 않습니다.
 *   1) 전교현황자동계산()이 10분마다(시간 트리거, 2026-12-29. 그 전에는 1시간) 새 기록이 있는지 보고,
 *      있으면(없어도 1시간에 한 번은) 전교현황계산()이 기록 시트를 한 번 읽어 판정한 뒤
 *      '전교현황'(학생 한 줄) · '전교현황_단계'(학생×영역×단계 한 줄) 두 탭에 표로 저장합니다.
 *   2) 화면은 getSchoolBoard로 '전교현황' 탭만 읽어 보여 줍니다.
 *   - 트리거는 전교 선생님이 현황판을 처음 열 때 저절로 만들어집니다.
 *     편집기에서 전교현황_자동계산켜기()를 한 번 실행해도 됩니다.
 *
 * 판정 규칙 (값은 '설정' 탭에서 고침 — 아래 BOARD_CONFIG_DEFAULTS)
 *   학년·학기별 도달 단계: 아래 BOARD_REQ 표. 지금 학기보다 앞 학기 단계는 「필수」, 지금 학기 단계는 「이번 학기」
 *   단계 색 (2026-12-20 바꿈 — 푼 단계만 판정):
 *     🟢 그 단계에서 통과점수(80) 이상이 3번 이상 = 그 단계를 이해함
 *     🔴 최근 5번 평균이 60점 미만 / 🟠 그 밖
 *     유창성: 그 단계의 「잘 푼 시간」(80점 이상 가운데 가장 빠른 3번 평균)이 반평균의 130%(적어도 +15초)보다 느리면 한 칸 내림
 *             (반에서 그 단계를 푼 학생이 5명 미만이면 같은 학년 평균과 비교)
 *   자기 학년보다 높은 학년의 단계(단계 코드 첫 숫자로 앎)를 푼 기록은 넣지 않음 (2026-12-20)
 *   단계 진단 신호 (2026-12-20 바꿈): 이 학년(1·2학기) 단계가 모두 그린이면 🟢
 *     - 이 학년 단계를 모두 통과했다면 아래 학년·학기를 이해한 것으로 봄 → 아래 학년 단계는 신호에 넣지 않음
 *     - 🔴 이 학년 단계 가운데 레드가 있음 / 🟠 그 밖 / ⚪ 단계 진단 기록 없음
 *     - 「이 학년 남은 단계」: 그린이 아닌 이 학년 단계, 「이 학년 레드 단계」: 레드인 이 학년 단계
 *   예습 (2026-12-29): 아래 BOARD_PREVIEW — 정한 기간에 윗학년 단계를 「예습」으로 더함. 예습 단계도 모두 그린이어야 학생 신호 그린
 *     예습 시작일부터 예습 단계를 푼 기록은 윗학년 단계여도 판정에 넣음. 기간이 끝나면 저절로 빠짐
 *   100칸 신호: 덧셈(9단계)·뺄셈(12단계)은 1학년 2학기((몇)+(몇)·(십몇)−(몇)을 배우는 때, 2026-12-23), 곱셈(3단계)은 2학년 2학기(곱셈구구를 배우는 때, 2026-12-23), 나눗셈(6단계)은 3학년 1학기 도달
 *               100칸 단계를 정답률(100칸기준 탭, 기본 95%) 이상, 목표시간(100칸기준 탭, 100칸 180초) 안에 풀면 통과 (2026-12-27, 그 전에는 반평균+30초). 풀었지만 못 넘으면 앰버
 *   구구단 신호: 2학년 2학기 도달. 단마다 최근 9문항이 모두 정답이면 그 단 통과, 2~9단 모두 통과면 🟢
 *   문항 수를 늘린 단계 (2026-12-25): 아래 BOARD_QN — 문항 수가 다른 예전 기록은 시간을 견줄 수 없어 판정·반 평균에서 뺌(마지막 학습일에는 넣음)
 *   시작일 (2026-12-22): 설정 '현황판_시작일' 전 기록은 판정·반 평균에서 뺌(비우면 모두 넣음). 마지막 학습일은 모든 기록에서 셈
 *   0번(담임이 학생 입장에서 시험해 보는 번호)은 빼고 계산합니다.
 *
 * 필요한 다른 파일: 보고서.gs(reportVerify_·reportScopeOf_·reportAllowed_·reportGuard_·reportErr_·reportReadSheet_),
 *   기록.gs(getStudentList·normGrade_), 설정.gs(getConfig·clearConfigCache·getTimeZone_·CONFIG_SHEET),
 *   백칸.gs(hundredStages_)
 */

var SHEET_BOARD = '전교현황';
var SHEET_BOARD_DB = '전교현황_단계';
var HEADERS_BOARD = ['학년', '반', '번호', '이름', '단계 진단', '100칸', '구구단', '이 학년 레드 단계', '이 학년 남은 단계', '미진단 영역',
  '마지막 학습일', '상세'];
var HEADERS_BOARD_DB = ['학년', '반', '번호', '이름', '영역', '단계', '구분', '판정', '80점 이상 횟수', '최근 5회 평균',
  '내 잘 푼 시간(초)', '반 평균 시간(초)', '시도', '마지막 학습일'];
var BOARD_HANDLER = '전교현황자동계산';   // 10분 트리거가 부르는 함수
var BOARD_HANDLER_OLD = '전교현황계산';   // 2026-12-29 전의 1시간 트리거가 부르던 함수
var BOARD_EVERY_MIN = 10;                 // 자동 계산 간격(분): 1·5·10·15·30만 됨. 바꾸면 전교현황_자동계산켜기()를 다시 실행
var BOARD_PROP_AT = 'BOARD_AT';

var BOARD_CONFIG_DEFAULTS = [
  ['현황판_학기', '', '🚦 전교 현황판: 지금 학기(1 또는 2). 비우면 저절로(3~8월 1학기, 그 밖 2학기)'],
  ['현황판_시작일', '2026-11-01', '🚦 전교 현황판: 이 날짜(예: 2026-11-01)부터의 기록만 신호등에 넣음. 비우면 처음 기록부터 모두 넣음'],
  ['현황판_통과점수', '80', '🚦 전교 현황판: 단계 진단에서 이 점수 이상을 「이해」로 셈'],
  ['현황판_이해횟수', '3', '🚦 전교 현황판: 한 단계에서 통과점수 이상이 이 횟수 이상이면 그린'],
  ['현황판_앰버점수', '60', '🚦 전교 현황판: 최근 5회 평균이 이 점수 미만이면 레드, 이상이면 앰버'],
  ['현황판_유창성비율', '130', '🚦 전교 현황판: 그 단계의 「잘 푼 시간」(80점 이상 가운데 가장 빠른 3번 평균)이 반평균의 이 %보다 느리면 한 칸 내림(그린→앰버, 앰버→레드)'],
  ['현황판_유창성최소초', '15', '🚦 전교 현황판: 짧은 단계를 위한 최소 여유 — 반평균+이 초까지는 느려도 봐줌'],
  ['현황판_100칸기준', '목표시간', '🚦 전교 현황판: 100칸 통과 시간 — 반평균+30(반 평균 시간+30초 안) 또는 목표시간(100칸기준 탭)'],
  ['현황판_제외학급', '2-2반', '🚦 전교 현황판: 보이지 않게 뺄 학급 — 학년-반, 쉼표로 여러 개 (예: 2-2반, 6-달반)'],
  ['현황판_구구단문항', '9', '🚦 전교 현황판: 단마다 최근 몇 문항이 모두 정답이면 그 단 통과']
];

/**
 * 학년·학기별 도달 단계: [영역, 학년, 학기, 시작 단계, 끝 단계]
 * (단계 번호는 index.html curriculumData의 번호. 단계를 바꾸면 여기도 함께 고침)
 */
var BOARD_REQ = [
  ['덧셈', 1, 1, 1, 2], ['덧셈', 1, 2, 3, 6], ['덧셈', 2, 1, 7, 9], ['덧셈', 3, 1, 10, 11],
  ['뺄셈', 1, 1, 1, 2], ['뺄셈', 1, 2, 3, 5], ['뺄셈', 2, 1, 6, 9], ['뺄셈', 3, 1, 10, 12],
  ['곱셈', 3, 1, 1, 3], ['곱셈', 3, 2, 4, 10], ['곱셈', 4, 1, 11, 12],
  ['나눗셈', 3, 2, 1, 9], ['나눗셈', 4, 1, 10, 13],
  ['3학년 분수·소수', 3, 1, 2, 9], ['3학년 분수·소수', 3, 2, 10, 16],   // 1단계(원을 똑같이 나누기)는 기록이 남지 않아 뺌
  ['4학년 분수·소수', 4, 2, 1, 15],
  ['혼합계산', 5, 1, 1, 5],
  ['5학년 분수', 5, 1, 1, 16], ['5학년 분수', 5, 2, 17, 22],
  ['5학년 소수', 5, 2, 1, 7],
  ['수의 범위·어림', 5, 2, 1, 7],
  ['6학년 분수', 6, 1, 1, 5], ['6학년 분수', 6, 2, 6, 11],
  ['6학년 소수', 6, 1, 1, 7], ['6학년 소수', 6, 2, 8, 13]
];
// 예습 단계: 이 기간에만 그 학년이 풀어야 할 단계에 윗학년 단계를 더함 (2026-12-29, 4학년 겨울방학)
//   grade = 예습하는 학년, from~to = 기간(마지막 날 포함), req = [영역, 배우는 학년, 배우는 학기, 시작 단계, 끝 단계]
var BOARD_PREVIEW = [
  { grade: 4, from: '2026-12-29', to: '2027-02-28', req: [['혼합계산', 5, 1, 1, 5]] }   // 2026-12-31: 우선 혼합계산만. 분수를 다시 넣으려면 ['5학년 분수', 5, 1, 1, 16] 추가
];
/** 오늘(yyyy-MM-dd) 적용되는 예습 단계만: [[영역, 예습하는 학년, 배우는 학기, 시작, 끝, 배우는 학년, 시작일]] */
function boardPreview_(today) {
  var out = [];
  BOARD_PREVIEW.forEach(function (p) {
    if (!today || today < p.from || today > p.to) return;
    p.req.forEach(function (q) { out.push([q[0], p.grade, q[2], q[3], q[4], q[1], p.from]); });
  });
  return out;
}
// 문항 수를 늘린 단계: '영역|단계' → 지금 문항 수. O·X가 이보다 적은 기록(늘리기 전 기록)은 판정에 넣지 않음
var BOARD_QN = { '뺄셈|4': 10 };   // 2026-12-25: 5문제 → 10문제 (계산 5 + 빼는 수 □ 5)
// 100칸: [계산, 판정에 쓰는 100칸 단계, 학년, 학기]
var BOARD_H100 = [['덧셈', '9단계: 덧셈 100칸', 1, 2], ['뺄셈', '12단계: 뺄셈 100칸', 1, 2],
  ['곱셈', '3단계: 곱셈 100칸', 2, 2], ['나눗셈', '6단계: 나눗셈 100칸', 3, 1]];
var BOARD_H100_G1 = { '덧셈': '7단계: 덧셈 25칸', '뺄셈': '10단계: 뺄셈 25칸' };   // 1학년은 25칸으로 판정 (화면에도 25칸만 보임, 2026-12-23)
var BOARD_GUGU = [2, 2];   // 구구단 도달: 2학년 2학기

// ------------------------------------------------------------
// 트리거가 부르는 계산 (편집기에서 직접 실행해도 됨)
// ------------------------------------------------------------
function 전교현황계산(e) {
  // 예전 1시간 트리거가 불렀으면 10분 트리거로 바꿔 놓음 (한 번만 일어남)
  if (e && e.triggerUid) { try { boardSetTrigger_(); } catch (err) { Logger.log('10분 트리거로 바꾸지 못함: ' + err); } }
  var t0 = Date.now();
  var cnt = boardCounts_();   // 읽기 전에 셈 → 계산하는 동안 들어온 기록은 다음 번에 새 기록으로 잡힘
  boardEnsureConfig_();
  var cfg = getConfig(), tz = getTimeZone_();
  var std = {}, today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  try { std = hundredStages_().map; } catch (e) { /* 백칸.gs가 없으면 기본값 */ }
  var out = boardBuild_({
    roster: boardExclude_(getStudentList(), cfg['현황판_제외학급']),
    results: reportReadSheet_(SHEET_RESULTS),
    h100: reportReadSheet_('100칸계산'),
    gugu: reportReadSheet_('구구단'),
    sem: boardSemester_(cfg, new Date()),
    from: boardFrom_(cfg['현황판_시작일'], tz),
    preview: boardPreview_(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd')),
    reach: Number(cfg['현황판_통과점수']) || Number(cfg['보고서_도달기준']) || 80,
    times: Number(cfg['현황판_이해횟수']) || 3,
    amberScore: Number(cfg['현황판_앰버점수']) || 60,
    ratio: Number(cfg['현황판_유창성비율']) || 130, minSec: cfg['현황판_유창성최소초'] === '' || cfg['현황판_유창성최소초'] == null ? 15 : Number(cfg['현황판_유창성최소초']) || 0,
    h100Mode: String(cfg['현황판_100칸기준'] || '반평균+30').trim(),
    h100Std: std,
    h100Cut: typeof hundredClassCut_ === 'function' ? function (g, c) { return hundredClassCut_(g, c, today); } : null,   // 학급별 100칸 통과 시간 (백칸.gs, 2027-01-01)
    guguN: Number(cfg['현황판_구구단문항']) || 9,
    dayOf: function (d) {
      var t = d instanceof Date ? d : new Date(d);
      return isNaN(t.getTime()) ? '' : Utilities.formatDate(t, tz, 'yyyy-MM-dd');
    }
  });

  var ss = SpreadsheetApp.getActive();
  boardWrite_(ss, SHEET_BOARD, HEADERS_BOARD, out.rows);
  boardWrite_(ss, SHEET_BOARD_DB, HEADERS_BOARD_DB, out.db);
  var at = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
  PropertiesService.getScriptProperties().setProperty(BOARD_PROP_AT, JSON.stringify({
    at: at, ms: Date.now(), cnt: cnt, sem: out.sem, from: boardFrom_(cfg['현황판_시작일'], tz), sec: Math.round((Date.now() - t0) / 1000), students: out.rows.length }));
  Logger.log('전교현황 계산 완료: 학생 ' + out.rows.length + '명, 단계 표 ' + out.db.length + '줄, ' + Math.round((Date.now() - t0) / 1000) + '초');
  return out.rows.length;
}

/** 기록 시트 세 개의 줄 수 (새 기록이 들어왔는지 가볍게 알아보는 값) */
function boardCounts_() {
  var ss = SpreadsheetApp.getActive();
  return [SHEET_RESULTS, '100칸계산', '구구단'].map(function (name) {
    var sh = ss.getSheetByName(name);
    return sh ? sh.getLastRow() : 0;
  }).join('|');
}

/** 10분 트리거가 부름: 새 기록이 있거나 마지막 계산이 1시간쯤 지났을 때만 계산. 아니면 확인한 시각만 고침 */
function 전교현황자동계산() {
  var props = PropertiesService.getScriptProperties();
  var meta = JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null');
  if (meta && meta.cnt === boardCounts_() && Date.now() - (meta.ms || 0) < 55 * 60 * 1000) {
    meta.at = Utilities.formatDate(new Date(), getTimeZone_(), 'yyyy-MM-dd HH:mm');
    props.setProperty(BOARD_PROP_AT, JSON.stringify(meta));
    return;
  }
  전교현황계산();
}

/** 10분 트리거를 만들고 예전 트리거는 지움 (여러 번 실행해도 하나만 남음) */
function boardSetTrigger_() {
  var old = ScriptApp.getProjectTriggers().filter(function (t) {
    return [BOARD_HANDLER, BOARD_HANDLER_OLD].indexOf(t.getHandlerFunction()) !== -1;
  });
  ScriptApp.newTrigger(BOARD_HANDLER).timeBased().everyMinutes(BOARD_EVERY_MIN).create();
  old.forEach(function (t) { ScriptApp.deleteTrigger(t); });   // 새것을 만든 뒤에 지움 → 만들기에 실패해도 예전 것이 남음
}

/** 10분마다 저절로 계산하게 함 (편집기에서 직접 실행해도 됨) */
function 전교현황_자동계산켜기() {
  boardSetTrigger_();
  전교현황계산();
  return '전교현황: ' + BOARD_EVERY_MIN + '분마다 저절로 계산합니다.';
}

function boardHasTrigger_() {
  var cache = CacheService.getScriptCache();
  if (cache.get('BOARD_TRIGGER_10')) return true;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === BOARD_HANDLER; });
  if (has) cache.put('BOARD_TRIGGER_10', '1', 21600);
  return has;
}

function boardEnsureConfig_() {
  var cfg = SpreadsheetApp.getActive().getSheetByName(CONFIG_SHEET);
  if (!cfg) return;
  var keys = cfg.getLastRow() > 1
    ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var add = BOARD_CONFIG_DEFAULTS.filter(function (r) { return keys.indexOf(r[0]) === -1; });
  if (add.length) {
    cfg.getRange(cfg.getLastRow() + 1, 1, add.length, 3).setValues(add);
    clearConfigCache();
  }
}

/** 설정 '현황판_제외학급'(예: '2-2반, 6-달반')에 적은 학급을 명단에서 뺌 ('2-2'처럼 '반'을 빼고 적어도 됨) */
function boardExclude_(roster, text) {
  String(text || '').split(/[,，]/).forEach(function (t) {
    var m = t.trim().match(/^(\d+)\s*(?:학년)?\s*-\s*(.+)$/);
    if (!m || !roster[m[1]]) return;
    var c = m[2].trim();
    [c, c + '반', c.replace(/반$/, '')].forEach(function (x) { delete roster[m[1]][x]; });
    if (!Object.keys(roster[m[1]]).length) delete roster[m[1]];
  });
  return roster;
}

/** 설정 '현황판_시작일' → 'yyyy-MM-dd' (비었거나 날짜가 아니면 '' = 모든 기록). 시트가 날짜로 바꾼 값(Sun Nov 01 2026 …)도 읽음 */
function boardFrom_(v, tz) {
  var s = String(v == null ? '' : v).trim(), m = s.match(/^(\d{4})\s*[-.\/]\s*(\d{1,2})\s*[-.\/]\s*(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  var d = s ? new Date(s) : null;
  return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : '';
}

/** 지금 학기: 설정값(1·2)이 있으면 그 값, 없으면 3~8월 1학기, 그 밖 2학기 */
function boardSemester_(cfg, now) {
  var v = parseInt(cfg['현황판_학기'], 10);
  if (v === 1 || v === 2) return v;
  var m = now.getMonth() + 1;
  return (m >= 3 && m <= 8) ? 1 : 2;
}

/** 마지막 학습일 → '2026년 12월 22일 14시 5분 9초'. 시각 없이 날짜만 저장된 값(0시 0분 0초)은 날짜까지만 */
function boardLastText_(v, tz) {
  if (!v) return '';
  var d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  var dateOnly = Utilities.formatDate(d, tz, 'HHmmss') === '000000';
  return Utilities.formatDate(d, tz, dateOnly ? "yyyy'년' M'월' d'일'" : "yyyy'년' M'월' d'일' H'시' m'분' s'초'");
}

function boardWrite_(ss, name, headers, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var all = [headers].concat(rows), before = sh.getLastRow();
  sh.getRange(1, 1, all.length, headers.length).setValues(all);   // 먼저 덮어쓰고 남는 줄만 지움 → 쓰는 동안 화면이 빈 표를 읽지 않게
  if (before > all.length) sh.getRange(all.length + 1, 1, before - all.length, headers.length).clearContent();
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sh.setFrozenRows(1);
}

// ------------------------------------------------------------
// 화면에서 부르는 함수 (API.gs OPTIONAL_ACTIONS에 등록)
// ------------------------------------------------------------
/** opts = { refresh: true } 이면 (전교 선생님, 마지막 계산 5분 뒤부터) 지금 다시 계산 */
function getSchoolBoard(auth, opts) {
  return reportGuard_(function () {
    opts = opts || {};
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    var props = PropertiesService.getScriptProperties();
    var meta = JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null');
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOARD);

    if (scope.all) {
      try { if (!boardHasTrigger_()) boardSetTrigger_(); }
      catch (e) { /* 트리거를 못 만들어도 화면은 보여 줌 */ }
    }
    var stale = !meta || Date.now() - (meta.ms || 0) > 5 * 60 * 1000;
    var recomputed = false;
    if (!sh || sh.getLastRow() < 2 || (opts.refresh && scope.all && stale)) {
      전교현황계산();
      recomputed = true;
      meta = JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null');
      sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOARD);
    }

    var data = sh.getDataRange().getValues(), h = data[0], students = [], tz = getTimeZone_();
    function at(name) { return h.indexOf(name); }
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (!reportAllowed_(scope, r[at('학년')], r[at('반')])) continue;
      var d = null;
      try { d = JSON.parse(r[at('상세')] || 'null'); } catch (e) { d = null; }
      students.push({ g: String(r[at('학년')]), c: String(r[at('반')]), n: String(r[at('번호')]), name: String(r[at('이름')]),
        diag: r[at('단계 진단')], h100: r[at('100칸')], gugu: r[at('구구단')],
        gap: String(r[at('이 학년 레드 단계')] || ''), todo: String(r[at('이 학년 남은 단계')] || ''),
        none: String(r[at('미진단 영역')] || ''), last: boardLastText_(r[at('마지막 학습일')], tz), d: d });
    }
    var cfg = getConfig();
    // refresh: 'done'(방금 다시 계산) · 'recent'(마지막 계산 5분 안이라 건너뜀, waitSec 뒤 가능) · ''(새로 고침 요청 아님)
    var refresh = !opts.refresh ? '' : recomputed ? 'done' : 'recent';
    var waitSec = refresh === 'recent' && meta ? Math.max(0, Math.round((meta.ms + 5 * 60 * 1000 - Date.now()) / 1000)) : 0;
    return { status: 'success', email: email, all: scope.all, meta: meta, students: students, refresh: refresh, waitSec: waitSec,
      rules: { reach: Number(cfg['현황판_통과점수']) || Number(cfg['보고서_도달기준']) || 80,
        times: Number(cfg['현황판_이해횟수']) || 3, amber: Number(cfg['현황판_앰버점수']) || 60,
        ratio: Number(cfg['현황판_유창성비율']) || 130, minSec: cfg['현황판_유창성최소초'] === '' || cfg['현황판_유창성최소초'] == null ? 15 : Number(cfg['현황판_유창성최소초']) || 0, h100: String(cfg['현황판_100칸기준'] || '반평균+30'),
        guguN: Number(cfg['현황판_구구단문항']) || 9 },
      req: BOARD_REQ, preview: boardPreview_(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd')), h100Req: BOARD_H100, guguReq: BOARD_GUGU,
      schoolName: cfg['학교명'] || '' };
  });
}

/**
 * 🚦 나의 신호등(my.html) — 로그인한 학생 본인의 줄만 돌려줌 (2026-12-20)
 *  - 학생: 학생명부 이메일로 찾은 본인만. 다른 학생 이름·색은 보내지 않음
 *  - 선생님: req.k = '학년|반|번호' 로 맡은 학급 학생의 「학생 화면」을 미리 볼 수 있음
 *  - 표는 전교현황계산이 10분마다(새 기록이 있을 때) 만든 '전교현황' 탭을 읽기만 함
 */
function getMyBoard(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken);
    var who = learnWho_(email), g, c, n, asTeacher = false;
    if (who.role === 'student') { g = who.grade; c = who.classNum; n = who.num; }
    else if (who.role === 'teacher') {
      var p = String(req.k || '').split('|');
      if (p.length !== 3) throw reportErr_('선생님은 전교 현황판에서 학생을 눌러 「학생 화면으로 보기」로 들어와 주세요.');
      g = normGrade_(p[0]); c = p[1].trim(); n = p[2].trim();
      if (!(who.all || who.grades[g] || who.classes[g + '|' + c])) throw reportErr_('맡은 학급 학생만 볼 수 있습니다.');
      asTeacher = true;
    } else throw reportErr_(email + ' 계정은 학생명부에 없어요. 담임 선생님께 알려 주세요.');

    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOARD);
    if (!sh || sh.getLastRow() < 2) throw reportErr_('아직 신호등 계산이 되지 않았어요. 잠시 뒤에 다시 열어 주세요.');
    var data = sh.getDataRange().getValues(), h = data[0], row = null, tz = getTimeZone_();
    function at(name) { return h.indexOf(name); }
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (normGrade_(r[at('학년')]) === g && String(r[at('반')]).trim() === c && String(r[at('번호')]).trim() === n) { row = r; break; }
    }
    if (!row) throw reportErr_('신호등 표에서 찾지 못했어요. 다음 계산(10분마다) 뒤에 다시 열어 주세요.');
    var d = null;
    try { d = JSON.parse(row[at('상세')] || 'null'); } catch (e) { d = null; }
    var cfg = getConfig(), props = PropertiesService.getScriptProperties();
    return { status: 'success', asTeacher: asTeacher,
      me: { g: g, c: c, n: n, name: String(row[at('이름')]), diag: row[at('단계 진단')], h100: row[at('100칸')], gugu: row[at('구구단')],
        last: boardLastText_(row[at('마지막 학습일')], tz), d: d },
      meta: JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null'),
      rules: { reach: Number(cfg['현황판_통과점수']) || Number(cfg['보고서_도달기준']) || 80,
        times: Number(cfg['현황판_이해횟수']) || 3, amber: Number(cfg['현황판_앰버점수']) || 60,
        ratio: Number(cfg['현황판_유창성비율']) || 130, minSec: cfg['현황판_유창성최소초'] === '' || cfg['현황판_유창성최소초'] == null ? 15 : Number(cfg['현황판_유창성최소초']) || 0,
        guguN: Number(cfg['현황판_구구단문항']) || 9, h100: String(cfg['현황판_100칸기준'] || '반평균+30') } };
  });
}

// ------------------------------------------------------------
// 아래는 시트·구글 서비스를 쓰지 않는 계산 (그대로 떼어 시험할 수 있음)
// ------------------------------------------------------------
var BOARD_RED = '레드', BOARD_AMBER = '앰버', BOARD_GREEN = '그린', BOARD_GRAY = '기록없음', BOARD_NA = '해당없음';

function boardCol_(h, names, fb) {
  for (var i = 0; i < names.length; i++) { var k = h.indexOf(names[i]); if (k !== -1) return k; }
  return fb;
}
function boardKey_(g, c, n) { return g + '|' + c + '|' + n; }
function boardNum_(a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || String(a).localeCompare(String(b), 'ko'); }
/** 영역 이름은 한 번만, 이어진 단계는 1-4로 묶음: [['나눗셈',11],['4학년 분수·소수',2],['4학년 분수·소수',5],['4학년 분수·소수',6]] → '나눗셈 11 / 4학년 분수·소수 2, 5-6' */
function boardRanges_(list) {
  var names = [], by = {};
  list.forEach(function (q) {
    if (!by[q[0]]) { by[q[0]] = []; names.push(q[0]); }
    by[q[0]].push(q[1]);
  });
  return names.map(function (a) {
    var nos = by[a].sort(function (x, y) { return x - y; }), out = [];
    for (var i = 0; i < nos.length; i++) {
      var s = nos[i], e = s;
      while (i + 1 < nos.length && nos[i + 1] === e + 1) { e++; i++; }
      out.push(s === e ? s : s + '-' + e);
    }
    return a + ' ' + out.join(', ');
  }).join(' / ');
}
function boardT_(v) { var t = v instanceof Date ? v.getTime() : new Date(v).getTime(); return isNaN(t) ? 0 : t; }

/**
 * o = { roster, results, h100, gugu (시트 값 2차원 배열), sem, preview(boardPreview_ 결과), from('yyyy-MM-dd' 또는 ''), reach, times, amberScore, ratio, minSec, h100Mode, h100Std, guguN, dayOf }
 * 돌려줌 { sem, rows: 전교현황 줄들, db: 전교현황_단계 줄들 }
 */
function boardBuild_(o) {
  var reach = o.reach || 80, guguN = o.guguN || 9, SEM = o.sem || 1;
  var last = {};   // 학생 열쇠 → 마지막 학습 일시(밀리초)
  var from = o.from || '';
  var preview = o.preview || [];
  function isPreview(G, op, no, day) {   // 예습 시작일부터 푼 기록만 (그 전에 시험 삼아 푼 기록은 넣지 않음)
    return preview.some(function (p) { return String(p[1]) === String(G) && p[0] === op && no >= p[3] && no <= p[4] && day >= p[6]; });
  }
  /** 시작일 전 기록인가 (날짜를 못 읽은 기록도 시작일이 있으면 뺌) */
  function old(day) { return !!from && (!day || day < from); }
  function seen(k, t) { if (t && (!last[k] || t > last[k])) last[k] = t; }

  // 1) 단계 진단 기록 → 학생 → 영역 → 단계 { tries: [{ t, score, sec }], day }
  //    반 평균 시간: 학년|반|영역|단계 → 학생마다 평균 시간을 먼저 내고 다시 평균 (학년 평균도 같은 방식)
  var diag = {}, secBy = {};
  if (o.results && o.results.length > 1) {
    var h = o.results[0].map(String);
    var cAt = boardCol_(h, ['제출일시'], 0), cG = boardCol_(h, ['학년'], 1), cC = boardCol_(h, ['반'], 2), cN = boardCol_(h, ['번호'], 3),
      cOp = boardCol_(h, ['영역'], 5), cLv = boardCol_(h, ['단계'], 6), cSc = boardCol_(h, ['점수'], 7), cSec = boardCol_(h, ['소요시간(초)'], 9), cQ1 = boardCol_(h, ['Q1'], 10);
    for (var i = 1; i < o.results.length; i++) {
      var r = o.results[i];
      var n = String(r[cN]).trim(); if (!n || n === '0') continue;
      var no = parseInt(String(r[cLv]).split('단계')[0], 10), op = String(r[cOp]).trim(), sc = Number(r[cSc]);
      if (!no || !op || isNaN(sc)) continue;
      var G0 = normGrade_(r[cG]), C0 = String(r[cC]).trim();
      // 자기 학년보다 높은 학년 단계(단계 코드 첫 숫자 = 학년, 예: 4134 → 4학년)를 푼 기록은 판정·반 평균에서 뺌 (예습 단계는 넣음)
      var cg = String(r[cLv]).match(/\((\d)\d{3}\)/);
      if (cg && Number(cg[1]) > (parseInt(G0, 10) || 9) && !isPreview(G0, op, no, o.dayOf(r[cAt]))) continue;
      var k = boardKey_(G0, C0, n), t = boardT_(r[cAt]), day = o.dayOf(r[cAt]), sec = Number(r[cSec]);
      seen(k, t);
      if (old(day)) continue;
      var qn = BOARD_QN[op + '|' + no];
      if (qn && r.slice(cQ1, cQ1 + 10).filter(function (v) { return /^[OX]$/i.test(String(v == null ? '' : v).trim()); }).length < qn) continue;
      var st = ((diag[k] = diag[k] || {})[op] = diag[k][op] || {});
      var x = st[no] = st[no] || { tries: [], day: '', t: -1 };
      x.tries.push({ t: t, score: sc, sec: sec > 0 ? sec : null });
      if (t >= x.t) { x.t = t; x.day = day; }
      if (sec > 0) {
        [G0 + '|' + C0 + '|' + op + '|' + no, G0 + '|*|' + op + '|' + no].forEach(function (sk) {
          ((secBy[sk] = secBy[sk] || {})[k] = secBy[sk][k] || []).push({ sec: sec, score: sc });
        });
      }
    }
  }
  /** 학생 한 명의 「잘 푼 시간」: 통과점수 이상 시도 가운데 가장 빠른 3번의 평균 (통과점수 이상이 없으면 모든 시도 가운데 가장 빠른 3번)
   *  — 연습해서 빨라진 학생이 예전 느린 기록 때문에 계속 느리게 잡히지 않게 (2026-12-20) */
  function best3(list) {
    var good = list.filter(function (q) { return q.sec > 0 && q.score >= reach; });
    if (!good.length) good = list.filter(function (q) { return q.sec > 0; });
    if (!good.length) return null;
    var xs = good.map(function (q) { return q.sec; }).sort(function (a, b) { return a - b; }).slice(0, 3);
    return xs.reduce(function (p, v) { return p + v; }, 0) / xs.length;
  }
  var clsAvg = {};   // 학년|반|영역|단계 → { avg: 학생마다 「잘 푼 시간」의 평균, n }
  Object.keys(secBy).forEach(function (sk) {
    var vals = Object.keys(secBy[sk]).map(function (kk) { return best3(secBy[sk][kk]); }).filter(function (v) { return v != null; });
    if (vals.length) clsAvg[sk] = { avg: vals.reduce(function (p, v) { return p + v; }, 0) / vals.length, n: vals.length };
  });
  var times = o.times || 3, amberScore = o.amberScore || 60, MIN_CLS = 5;
  var ratio = o.ratio || 130, minSec = o.minSec == null ? 15 : o.minSec;
  var RANK = {}; RANK[BOARD_GREEN] = 1; RANK[BOARD_AMBER] = 2; RANK[BOARD_RED] = 3;
  /** 한 단계의 색: 80점 이상 3번 → 그린 / 최근 5번 평균 60점 미만 → 레드 / 그 밖 앰버
   *  내 「잘 푼 시간」이 반평균의 130%(적어도 반평균+15초)보다 느리면 한 칸 내림
   *  (반에서 그 단계를 푼 학생이 5명 미만이면 학년 평균) */
  function stageInfo(x, G, C, op, no) {
    var tr = x.tries.slice().sort(function (a, b) { return a.t - b.t; });
    var n80 = tr.filter(function (q) { return q.score >= reach; }).length;
    var rec = tr.slice(-5), ravg = Math.round(rec.reduce(function (p, q) { return p + q.score; }, 0) / rec.length);
    var color = n80 >= times ? BOARD_GREEN : ravg < amberScore ? BOARD_RED : BOARD_AMBER;
    var b3 = best3(tr), my = b3 == null ? null : Math.round(b3);
    var ca = clsAvg[G + '|' + C + '|' + op + '|' + no];
    if (!ca || ca.n < MIN_CLS) ca = clsAvg[G + '|*|' + op + '|' + no] || ca;
    var avg = ca ? Math.round(ca.avg) : null;
    var limit = avg == null ? null : Math.round(Math.max(avg * ratio / 100, avg + minSec));
    var slow = my != null && limit != null && my > limit;
    if (slow && color === BOARD_GREEN) color = BOARD_AMBER;
    else if (slow && color === BOARD_AMBER) color = BOARD_RED;
    return { color: color, n80: n80, ravg: ravg, my: my, avg: avg, limit: limit, slow: slow, tries: tr.length, t: x.t, day: x.day };
  }

  // 2) 100칸 기록 → 학생 → 단계 이름 → [{ score, sec, t }], 반 평균 시간
  var h100 = {}, clsSec = {};
  if (o.h100 && o.h100.length > 1) {
    var hh = o.h100[0].map(String);
    var a0 = boardCol_(hh, ['제출일시'], 0), aG = boardCol_(hh, ['학년'], 1), aC = boardCol_(hh, ['반'], 2), aN = boardCol_(hh, ['번호'], 3),
      aSt = boardCol_(hh, ['단계'], 5), aOp = boardCol_(hh, ['종류'], 6), aSc = boardCol_(hh, ['점수'], 9), aSec = boardCol_(hh, ['소요시간(초)'], 10);
    var perStu = {};   // 반|단계 → 번호 → [초]
    for (var j = 1; j < o.h100.length; j++) {
      var q = o.h100[j];
      var qn = String(q[aN]).trim(); if (!qn || qn === '0') continue;
      var g = normGrade_(q[aG]), c = String(q[aC]).trim(), stg = String(q[aSt]).trim(), sec = Number(q[aSec]), qsc = Number(q[aSc]);
      if (!stg || !(sec > 0)) continue;
      var qk = boardKey_(g, c, qn), qday = o.dayOf(q[a0]);
      seen(qk, boardT_(q[a0]));
      if (old(qday)) continue;
      ((h100[qk] = h100[qk] || {})[stg] = h100[qk][stg] || []).push({ score: qsc, sec: sec, op: String(q[aOp]).trim() });
      var ck = g + '|' + c + '|' + stg;
      ((perStu[ck] = perStu[ck] || {})[qn] = perStu[ck][qn] || []).push(sec);
    }
    Object.keys(perStu).forEach(function (ck) {
      var means = Object.keys(perStu[ck]).map(function (n) { var a = perStu[ck][n]; return a.reduce(function (s, v) { return s + v; }, 0) / a.length; });
      clsSec[ck] = means.reduce(function (s, v) { return s + v; }, 0) / means.length;
    });
  }
  var plus = (String(o.h100Mode || '').match(/반평균\s*\+\s*(\d+)/) || [])[1];
  var useAvg = String(o.h100Mode || '반평균+30').indexOf('반평균') === 0;
  plus = plus ? Number(plus) : 30;

  // 3) 구구단 기록 → 학생 → [{ t, dans: { 단: [맞힘, 문항] } }]
  var gugu = {};
  if (o.gugu && o.gugu.length > 1) {
    var gh = o.gugu[0].map(String);
    var b0 = boardCol_(gh, ['제출일시'], 0), bG = boardCol_(gh, ['학년'], 1), bC = boardCol_(gh, ['반'], 2), bN = boardCol_(gh, ['번호'], 3),
      bD = boardCol_(gh, ['단별결과'], 12);
    for (var m = 1; m < o.gugu.length; m++) {
      var w = o.gugu[m];
      var wn = String(w[bN]).trim(); if (!wn || wn === '0') continue;
      var dans = {}, mm, re = /(\d)단\s*(\d+)\s*\/\s*(\d+)/g, txt = String(w[bD] || '');
      while ((mm = re.exec(txt))) dans[mm[1]] = [Number(mm[2]), Number(mm[3])];
      if (!Object.keys(dans).length) continue;
      var wk = boardKey_(normGrade_(w[bG]), String(w[bC]).trim(), wn), wday = o.dayOf(w[b0]);
      seen(wk, boardT_(w[b0]));
      if (old(wday)) continue;
      (gugu[wk] = gugu[wk] || []).push({ t: boardT_(w[b0]), dans: dans });
    }
  }

  // 4) 학생마다 판정
  var rows = [], db = [], roster = o.roster || {};
  Object.keys(roster).sort(boardNum_).forEach(function (G) {
    Object.keys(roster[G]).sort(function (a, b) {   // 반 순서: 해반 → 달반 → 그 밖
      var x = ['해반', '달반'].indexOf(a), y = ['해반', '달반'].indexOf(b);
      return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b, 'ko');
    }).forEach(function (C) {
      Object.keys(roster[G][C]).filter(function (n) { return n !== '0'; }).sort(boardNum_).forEach(function (N) {
        var name = roster[G][C][N], k = boardKey_(G, C, N), GS = (parseInt(G, 10) || 0) * 10 + SEM;
        var mine = diag[k] || {};
        function base(x) { return [G, C, N, name].concat(x); }

        // 4-1) 단계 진단 (2026-12-20 바꿈) — 이 학년(1·2학기)의 모든 단계가 그린이어야 학생 신호 그린
        //   이 학년 단계를 모두 통과했다면 아래 학년·학기 내용을 이해한 것으로 봄 → 아래 학년 단계는 신호에 넣지 않고 상세에만 보임
        //   🔴 이 학년 단계 가운데 레드가 있음 / 🟠 그 밖(그린이 아닌 단계·안 푼 단계가 남음) / ⚪ 단계 진단 기록 없음
        var info = {}, solved = [];
        Object.keys(mine).forEach(function (op) {
          Object.keys(mine[op]).forEach(function (no) {
            var z = info[op + '|' + no] = stageInfo(mine[op][no], G, C, op, Number(no));
            solved.push({ op: op, no: Number(no), z: z });
          });
        });
        solved.sort(function (a, b) { return b.z.t - a.z.t; });
        var recent3 = solved.slice(0, 3);   // 상세 화면의 ★ 표시용

        var Gn = parseInt(G, 10) || 0;
        var byArea = {}, reqd = {}, gaps = [], todo = [], noRec = [], areas = [];
        var gradeAll = 0, gradeGreen = 0, gradeRed = false;
        BOARD_REQ.forEach(function (q) {
          if (q[1] > Gn) return;
          var kind = q[1] < Gn ? '아래 학년' : q[2] === SEM ? '이번 학기' : '이번 학년';
          var A = byArea[q[0]] = byArea[q[0]] || { stages: [] };
          for (var s = q[3]; s <= q[4]; s++) { A.stages.push({ no: s, kind: kind, gs: q[1] * 10 + q[2] }); reqd[q[0] + '|' + s] = kind; }
        });
        preview.forEach(function (p) {
          if (p[1] !== Gn) return;
          var A = byArea[p[0]] = byArea[p[0]] || { stages: [] };
          for (var s = p[3]; s <= p[4]; s++) { A.stages.push({ no: s, kind: '예습', gs: p[5] * 10 + p[2] }); reqd[p[0] + '|' + s] = '예습'; }
        });
        // 정해진 단계가 아니어도 푼 단계(아래 학년 다른 영역 등)는 상세에 보임
        solved.forEach(function (s) {
          if (reqd[s.op + '|' + s.no]) return;
          (byArea[s.op] = byArea[s.op] || { stages: [] }).stages.push({ no: s.no, kind: '그 밖' });
        });
        var KIND_NO = { '아래 학년': 0, '이번 학년': 1, '이번 학기': 2, '그 밖': 3, '예습': 4 };
        Object.keys(byArea).forEach(function (an) {
          var A = byArea[an], touched = !!mine[an];
          A.stages.sort(function (a, b) { return a.no - b.no; });
          if (!touched && A.stages.some(function (x) { return x.kind === '아래 학년'; })) noRec.push(an);
          var out = { area: an, s: [] };
          A.stages.forEach(function (x) {
            var z = info[an + '|' + x.no], state = z ? z.color : '미응시';
            if (x.kind === '이번 학년' || x.kind === '이번 학기' || x.kind === '예습') {
              gradeAll++;
              if (state === BOARD_GREEN) gradeGreen++;
              else todo.push([an, x.no]);
              if (state === BOARD_RED) { gradeRed = true; gaps.push([an, x.no]); }
            }
            var isRecent = recent3.some(function (s) { return s.op === an && s.no === x.no; });
            out.s.push([x.no, KIND_NO[x.kind], state,
              z ? z.n80 : 0, z ? z.ravg : null, z ? z.my : null, z ? z.avg : null, z ? z.tries : 0, isRecent ? 1 : 0, z ? z.limit : null, x.gs || null]);   // 마지막: 학년·학기(예: 41 = 4학년 1학기)
            db.push(base([an, x.no, x.kind, state, z ? z.n80 : '', z ? z.ravg : '', z ? z.my || '' : '', z ? z.avg || '' : '',
              z ? z.tries : 0, z ? z.day : '']));
          });
          areas.push(out);
        });
        var diagLamp = !gradeAll ? BOARD_NA : !solved.length ? BOARD_GRAY
          : gradeGreen === gradeAll ? BOARD_GREEN : gradeRed ? BOARD_RED : BOARD_AMBER;

        // 4-2) 100칸
        var hs = h100[k] || {}, hOut = [], hApplicable = false, hAmber = false, hAny = Object.keys(hs).length > 0;
        BOARD_H100.forEach(function (q) {
          var rs = q[2] * 10 + q[3]; if (rs > GS) return;
          hApplicable = true;
          var stgName = G === '1' ? BOARD_H100_G1[q[0]] || q[1] : q[1];
          var kind = rs < GS ? '필수' : '이번 학기';
          var std = (o.h100Std || {})[stgName] || {};
          var rate = Number(std.rate) || 95;
          var avg = clsSec[G + '|' + C + '|' + stgName];
          var limit = useAvg ? (avg != null ? Math.round(avg + plus) : null) : (Number(std.target) || null);
          var cut = o.h100Cut && /100칸/.test(stgName) ? o.h100Cut(G, C) : null;   // 학급별로 따로 정한 시간이 있으면 그 시간 (4학년 해반, 날짜마다 저절로 바뀜)
          if (cut) limit = cut;
          var list = hs[stgName] || [];
          var tried = Object.keys(hs).some(function (sn) { return (hs[sn][0] || {}).op === q[0]; });
          var best = null;
          list.forEach(function (x) { if (x.score >= rate && (!best || x.sec < best.sec)) best = x; });
          var pass = !!(best && limit != null && best.sec <= limit);
          var state = pass ? '통과' : tried ? '미통과' : '미응시';
          if (state !== '통과') hAmber = true;   // 2026-12-27: 풀었지만 못 넘은 것도 레드가 아니라 앰버
          // 내 신호등에 보일 칸 수별 결과 (2026-12-24): [칸수, 점수, 시간(초), 푼 횟수, 정답률 기준을 넘었나]
          //   정답률 기준을 넘은 기록 가운데 가장 빠른 것, 없으면 점수가 가장 높은 것
          var sizes = [];
          Object.keys(hs).forEach(function (sn) {
            var ms = sn.match(/단계:\s*(\S+)\s*(\d+)칸/);
            if (!ms || ms[1] !== q[0]) return;
            var need = Number(((o.h100Std || {})[sn] || {}).rate) || 95, top = null;
            hs[sn].forEach(function (x) {
              if (!(x.score >= 0)) return;
              if (!top) { top = x; return; }
              var a = x.score >= need, b = top.score >= need;
              if (a !== b ? a : a ? x.sec < top.sec : x.score > top.score || (x.score === top.score && x.sec < top.sec)) top = x;
            });
            if (top) sizes.push([Number(ms[2]), top.score, top.sec, hs[sn].length, top.score >= need ? 1 : 0]);
          });
          sizes.sort(function (a, b) { return a[0] - b[0]; });
          hOut.push([q[0], kind === '필수' ? 0 : 1, state, best ? best.sec : null, limit, list.length, sizes, rate]);
          db.push(base(['100칸 계산', q[0], kind, state, '', '', best ? best.sec : '', limit == null ? '' : limit, list.length, '']));
        });
        var hLamp = !hApplicable ? BOARD_NA : !hAny ? BOARD_GRAY : hAmber ? BOARD_AMBER : BOARD_GREEN;

        // 4-3) 구구단
        var gRec = (gugu[k] || []).slice().sort(function (a, b) { return b.t - a.t; });
        var gRs = BOARD_GUGU[0] * 10 + BOARD_GUGU[1], gOut = null, gLamp = BOARD_NA;
        if (gRs <= GS) {
          var gKind = gRs < GS ? '필수' : '이번 학기';
          var gFail = false, gAmber = false, dOut = {};
          for (var d = 2; d <= 9; d++) {
            var ok = 0, tot = 0;
            for (var y = 0; y < gRec.length && tot < guguN; y++) {
              var v = gRec[y].dans[d]; if (!v) continue;
              ok += v[0]; tot += v[1];
            }
            var gs = !tot ? '미응시' : ok < tot ? '미통과' : tot >= guguN ? '통과' : '진행 중';
            if (gs === '미통과' && gKind === '필수') gFail = true;
            if (gs !== '통과') gAmber = true;
            dOut[d] = [ok, tot, gs];
            db.push(base(['구구단', d + '단', gKind, gs, tot ? ok + '/' + tot : '', '', '', '', tot, '']));
          }
          gOut = { kind: gKind, d: dOut };
          gLamp = !gRec.length ? BOARD_GRAY : gFail ? BOARD_RED : gAmber ? BOARD_AMBER : BOARD_GREEN;
        }

        rows.push(base([diagLamp, hLamp, gLamp, boardRanges_(gaps), boardRanges_(todo), noRec.join(', '), last[k] ? new Date(last[k]) : '',
          JSON.stringify({ a: areas, h: hOut, gg: gOut, r: recent3.map(function (s) { return [s.op, s.no, s.z.color]; }) })]));
      });
    });
  });
  return { sem: SEM, rows: rows, db: db };
}
