/**
 * 전교현황.gs — 🚦 전교 연산 현황판 (선생님 전용, 2026-12-20)
 *
 * 화면: GitHub 저장소의 board.html — 전교생 이름 옆에 신호등(그린·앰버·레드) 3개
 *       [단계 진단] [100칸 계산] [구구단]
 *
 * ★ 서버 부담을 줄이려고 화면이 열릴 때마다 계산하지 않습니다.
 *   1) 전교현황계산()이 1시간마다(시간 트리거) 기록 시트를 한 번 읽어 판정한 뒤
 *      '전교현황'(학생 한 줄) · '전교현황_단계'(학생×영역×단계 한 줄) 두 탭에 표로 저장합니다.
 *   2) 화면은 getSchoolBoard로 '전교현황' 탭만 읽어 보여 줍니다.
 *   - 트리거는 전교 선생님이 현황판을 처음 열 때 저절로 만들어집니다.
 *     편집기에서 전교현황_자동계산켜기()를 한 번 실행해도 됩니다.
 *
 * 판정 규칙 (값은 '설정' 탭에서 고침 — 아래 BOARD_CONFIG_DEFAULTS)
 *   학년·학기별 도달 단계: 아래 BOARD_REQ 표. 지금 학기보다 앞 학기 단계는 「필수」, 지금 학기 단계는 「이번 학기」
 *   단계 통과: 그 단계 점수(최고점, 설정으로 최근·평균 가능)가 통과점수(기본 80) 이상
 *              같은 영역의 더 높은 단계를 통과했으면 아래 단계도 통과로 인정(「통과(상위)」)
 *   단계 진단 신호: 🔴 필수 단계를 풀었는데 통과 못 함 / 🟠 이번 학기 단계가 남았거나, 필수 단계 중 안 푼 단계가 있음
 *                   🟢 필수·이번 학기 단계 모두 통과 / ⚪ 단계 진단 기록 없음
 *                   - 필수 영역 가운데 기록이 하나도 없는 영역은 「미진단」으로 따로 적고 신호에는 넣지 않음
 *                     (이 시스템이 3·4학년부터 쓰여서, 아래 학년 영역 기록이 없는 학생이 많기 때문)
 *   100칸 신호: 덧셈(9단계)·뺄셈(12단계)은 2학년 1학기, 곱셈(3단계)·나눗셈(6단계)은 3학년 1학기 도달
 *               100칸 단계를 정답률(100칸기준 탭, 기본 95%) 이상, 시간 반평균+30초 안에 풀면 통과
 *   구구단 신호: 2학년 2학기 도달. 단마다 최근 9문항이 모두 정답이면 그 단 통과, 2~9단 모두 통과면 🟢
 *   0번(담임이 학생 입장에서 시험해 보는 번호)은 빼고 계산합니다.
 *
 * 필요한 다른 파일: 보고서.gs(reportVerify_·reportScopeOf_·reportAllowed_·reportGuard_·reportErr_·reportReadSheet_),
 *   기록.gs(getStudentList·normGrade_), 설정.gs(getConfig·clearConfigCache·getTimeZone_·CONFIG_SHEET),
 *   백칸.gs(hundredStages_)
 */

var SHEET_BOARD = '전교현황';
var SHEET_BOARD_DB = '전교현황_단계';
var HEADERS_BOARD = ['학년', '반', '번호', '이름', '단계 진단', '100칸', '구구단', '필수 미통과', '이번 학기 남은 단계', '미진단 영역',
  '마지막 학습일', '상세'];
var HEADERS_BOARD_DB = ['학년', '반', '번호', '이름', '영역', '단계', '구분', '판정', '점수', '최고점', '최근점', '시도', '마지막 학습일'];
var BOARD_HANDLER = '전교현황계산';
var BOARD_PROP_AT = 'BOARD_AT';

var BOARD_CONFIG_DEFAULTS = [
  ['현황판_학기', '', '🚦 전교 현황판: 지금 학기(1 또는 2). 비우면 저절로(3~8월 1학기, 그 밖 2학기)'],
  ['현황판_통과점수', '80', '🚦 전교 현황판: 단계 진단에서 이 점수 이상이면 그 단계 통과'],
  ['현황판_판정', '최고', '🚦 전교 현황판: 단계 점수로 쓸 값 — 최고(가장 높은 점수) · 최근(마지막 시도) · 평균'],
  ['현황판_100칸기준', '반평균+30', '🚦 전교 현황판: 100칸 통과 시간 — 반평균+30(반 평균 시간+30초 안) 또는 목표시간(100칸기준 탭)'],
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
// 100칸: [계산, 판정에 쓰는 100칸 단계, 학년, 학기]
var BOARD_H100 = [['덧셈', '9단계: 덧셈 100칸', 2, 1], ['뺄셈', '12단계: 뺄셈 100칸', 2, 1],
  ['곱셈', '3단계: 곱셈 100칸', 3, 1], ['나눗셈', '6단계: 나눗셈 100칸', 3, 1]];
var BOARD_GUGU = [2, 2];   // 구구단 도달: 2학년 2학기

// ------------------------------------------------------------
// 트리거가 부르는 계산 (편집기에서 직접 실행해도 됨)
// ------------------------------------------------------------
function 전교현황계산() {
  var t0 = Date.now();
  boardEnsureConfig_();
  var cfg = getConfig(), tz = getTimeZone_();
  var std = {};
  try { std = hundredStages_().map; } catch (e) { /* 백칸.gs가 없으면 기본값 */ }
  var out = boardBuild_({
    roster: getStudentList(),
    results: reportReadSheet_(SHEET_RESULTS),
    h100: reportReadSheet_('100칸계산'),
    gugu: reportReadSheet_('구구단'),
    sem: boardSemester_(cfg, new Date()),
    reach: Number(cfg['현황판_통과점수']) || Number(cfg['보고서_도달기준']) || 80,
    basis: String(cfg['현황판_판정'] || '최고').trim(),
    h100Mode: String(cfg['현황판_100칸기준'] || '반평균+30').trim(),
    h100Std: std,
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
    at: at, ms: Date.now(), sem: out.sem, sec: Math.round((Date.now() - t0) / 1000), students: out.rows.length }));
  Logger.log('전교현황 계산 완료: 학생 ' + out.rows.length + '명, 단계 표 ' + out.db.length + '줄, ' + Math.round((Date.now() - t0) / 1000) + '초');
  return out.rows.length;
}

/** 1시간마다 저절로 계산하게 트리거를 만듦 (여러 번 실행해도 하나만 남음) */
function 전교현황_자동계산켜기() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === BOARD_HANDLER) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(BOARD_HANDLER).timeBased().everyHours(1).create();
  전교현황계산();
  return '전교현황: 1시간마다 저절로 계산합니다.';
}

function boardHasTrigger_() {
  var cache = CacheService.getScriptCache();
  if (cache.get('BOARD_TRIGGER')) return true;
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === BOARD_HANDLER; });
  if (has) cache.put('BOARD_TRIGGER', '1', 21600);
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

/** 지금 학기: 설정값(1·2)이 있으면 그 값, 없으면 3~8월 1학기, 그 밖 2학기 */
function boardSemester_(cfg, now) {
  var v = parseInt(cfg['현황판_학기'], 10);
  if (v === 1 || v === 2) return v;
  var m = now.getMonth() + 1;
  return (m >= 3 && m <= 8) ? 1 : 2;
}

function boardWrite_(ss, name, headers, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  var all = [headers].concat(rows);
  sh.getRange(1, 1, all.length, headers.length).setValues(all);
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
      try { if (!boardHasTrigger_()) 전교현황_자동계산켜기(); meta = JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null'); }
      catch (e) { /* 트리거를 못 만들어도 화면은 보여 줌 */ }
    }
    var stale = !meta || Date.now() - (meta.ms || 0) > 5 * 60 * 1000;
    if (!sh || sh.getLastRow() < 2 || (opts.refresh && scope.all && stale)) {
      전교현황계산();
      meta = JSON.parse(props.getProperty(BOARD_PROP_AT) || 'null');
      sh = SpreadsheetApp.getActive().getSheetByName(SHEET_BOARD);
    }

    var data = sh.getDataRange().getValues(), h = data[0], students = [];
    function at(name) { return h.indexOf(name); }
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (!reportAllowed_(scope, r[at('학년')], r[at('반')])) continue;
      var d = null;
      try { d = JSON.parse(r[at('상세')] || 'null'); } catch (e) { d = null; }
      students.push({ g: String(r[at('학년')]), c: String(r[at('반')]), n: String(r[at('번호')]), name: String(r[at('이름')]),
        diag: r[at('단계 진단')], h100: r[at('100칸')], gugu: r[at('구구단')],
        gap: String(r[at('필수 미통과')] || ''), todo: String(r[at('이번 학기 남은 단계')] || ''),
        none: String(r[at('미진단 영역')] || ''), last: String(r[at('마지막 학습일')] || ''), d: d });
    }
    var cfg = getConfig();
    return { status: 'success', email: email, all: scope.all, meta: meta, students: students,
      rules: { reach: Number(cfg['현황판_통과점수']) || Number(cfg['보고서_도달기준']) || 80,
        basis: String(cfg['현황판_판정'] || '최고'), h100: String(cfg['현황판_100칸기준'] || '반평균+30'),
        guguN: Number(cfg['현황판_구구단문항']) || 9 },
      req: BOARD_REQ, h100Req: BOARD_H100, guguReq: BOARD_GUGU,
      schoolName: cfg['학교명'] || '' };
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
/** [['곱셈',4],['곱셈',5],['곱셈',6],['나눗셈',11]] → '곱셈 4~6, 나눗셈 11' */
function boardRanges_(list) {
  var out = [], i = 0;
  while (i < list.length) {
    var a = list[i][0], s = list[i][1], e = s;
    while (i + 1 < list.length && list[i + 1][0] === a && list[i + 1][1] === e + 1) { e++; i++; }
    out.push(a + ' ' + (s === e ? s : s + '~' + e));
    i++;
  }
  return out.join(', ');
}
function boardT_(v) { var t = v instanceof Date ? v.getTime() : new Date(v).getTime(); return isNaN(t) ? 0 : t; }

/**
 * o = { roster, results, h100, gugu (시트 값 2차원 배열), sem, reach, basis, h100Mode, h100Std, guguN, dayOf }
 * 돌려줌 { sem, rows: 전교현황 줄들, db: 전교현황_단계 줄들 }
 */
function boardBuild_(o) {
  var reach = o.reach || 80, basis = o.basis || '최고', guguN = o.guguN || 9, SEM = o.sem || 1;
  var last = {};   // 학생 열쇠 → 마지막 학습일
  function seen(k, day) { if (day && (!last[k] || day > last[k])) last[k] = day; }

  // 1) 단계 진단 기록 → 학생 → 영역 → 단계 { best, last, sum, n, t, day }
  var diag = {};
  if (o.results && o.results.length > 1) {
    var h = o.results[0].map(String);
    var cAt = boardCol_(h, ['제출일시'], 0), cG = boardCol_(h, ['학년'], 1), cC = boardCol_(h, ['반'], 2), cN = boardCol_(h, ['번호'], 3),
      cOp = boardCol_(h, ['영역'], 5), cLv = boardCol_(h, ['단계'], 6), cSc = boardCol_(h, ['점수'], 7);
    for (var i = 1; i < o.results.length; i++) {
      var r = o.results[i];
      var n = String(r[cN]).trim(); if (!n || n === '0') continue;
      var no = parseInt(String(r[cLv]).split('단계')[0], 10), op = String(r[cOp]).trim(), sc = Number(r[cSc]);
      if (!no || !op || isNaN(sc)) continue;
      var k = boardKey_(normGrade_(r[cG]), String(r[cC]).trim(), n), t = boardT_(r[cAt]), day = o.dayOf(r[cAt]);
      var st = ((diag[k] = diag[k] || {})[op] = diag[k][op] || {});
      var x = st[no] = st[no] || { best: -1, last: null, sum: 0, n: 0, t: -1, day: '' };
      x.best = Math.max(x.best, sc); x.sum += sc; x.n++;
      if (t >= x.t) { x.t = t; x.last = sc; x.day = day; }
      seen(k, day);
    }
  }
  function scoreOf(x) { return basis === '최근' ? x.last : basis === '평균' ? Math.round(x.sum / x.n) : x.best; }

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
      var qk = boardKey_(g, c, qn);
      ((h100[qk] = h100[qk] || {})[stg] = h100[qk][stg] || []).push({ score: qsc, sec: sec, op: String(q[aOp]).trim() });
      var ck = g + '|' + c + '|' + stg;
      ((perStu[ck] = perStu[ck] || {})[qn] = perStu[ck][qn] || []).push(sec);
      seen(qk, o.dayOf(q[a0]));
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
      var wk = boardKey_(normGrade_(w[bG]), String(w[bC]).trim(), wn);
      (gugu[wk] = gugu[wk] || []).push({ t: boardT_(w[b0]), dans: dans });
      seen(wk, o.dayOf(w[b0]));
    }
  }

  // 4) 학생마다 판정
  var rows = [], db = [], roster = o.roster || {};
  Object.keys(roster).sort(boardNum_).forEach(function (G) {
    Object.keys(roster[G]).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).forEach(function (C) {
      Object.keys(roster[G][C]).filter(function (n) { return n !== '0'; }).sort(boardNum_).forEach(function (N) {
        var name = roster[G][C][N], k = boardKey_(G, C, N), GS = (parseInt(G, 10) || 0) * 10 + SEM;
        var mine = diag[k] || {};
        function base(x) { return [G, C, N, name].concat(x); }

        // 4-1) 단계 진단
        var areas = [], gaps = [], todo = [], noRec = [], anyFail = false, anyAmber = false, anyDone = Object.keys(mine).length > 0;
        var byArea = {};
        BOARD_REQ.forEach(function (q) {
          var rs = q[1] * 10 + q[2]; if (rs > GS) return;
          var kind = rs < GS ? '필수' : '이번 학기';
          var A = byArea[q[0]] = byArea[q[0]] || { area: q[0], stages: [] };
          for (var s = q[3]; s <= q[4]; s++) A.stages.push({ no: s, kind: kind });
        });
        Object.keys(byArea).forEach(function (an) {
          var A = byArea[an], st = mine[an] || {}, touched = Object.keys(st).length > 0;
          var top = 0;   // 통과한 가장 높은 단계
          Object.keys(st).forEach(function (no) { if (scoreOf(st[no]) >= reach) top = Math.max(top, Number(no)); });
          if (!touched && A.stages.some(function (x) { return x.kind === '필수'; })) noRec.push(an);
          var out = { area: an, s: [] };
          A.stages.forEach(function (x) {
            var rec = st[x.no], sc = rec ? scoreOf(rec) : null, state;
            if (rec && sc >= reach) state = '통과';
            else if (top > x.no) state = '통과(상위)';
            else if (rec) state = '미통과';
            else state = '미응시';
            if (!touched && x.kind === '필수') state = '미진단';
            var label = [an, x.no];
            if (x.kind === '필수' && state === '미통과') { anyFail = true; gaps.push(label); }
            if (x.kind === '필수' && state === '미응시') anyAmber = true;
            if (x.kind === '이번 학기' && (state === '미통과' || state === '미응시')) { anyAmber = true; todo.push(label); }
            out.s.push([x.no, x.kind === '필수' ? 0 : 1, state, sc, rec ? rec.n : 0]);
            db.push(base([an, x.no, x.kind, state, sc == null ? '' : sc, rec ? rec.best : '', rec ? rec.last : '', rec ? rec.n : 0, rec ? rec.day : '']));
          });
          areas.push(out);
        });
        var diagLamp = !Object.keys(byArea).length ? BOARD_NA : !anyDone ? BOARD_GRAY : anyFail ? BOARD_RED : anyAmber ? BOARD_AMBER : BOARD_GREEN;

        // 4-2) 100칸
        var hs = h100[k] || {}, hOut = [], hApplicable = false, hFail = false, hAmber = false, hAny = Object.keys(hs).length > 0;
        BOARD_H100.forEach(function (q) {
          var rs = q[2] * 10 + q[3]; if (rs > GS) return;
          hApplicable = true;
          var kind = rs < GS ? '필수' : '이번 학기';
          var std = (o.h100Std || {})[q[1]] || {};
          var rate = Number(std.rate) || 95;
          var avg = clsSec[G + '|' + C + '|' + q[1]];
          var limit = useAvg ? (avg != null ? Math.round(avg + plus) : null) : (Number(std.target) || null);
          var list = hs[q[1]] || [];
          var tried = Object.keys(hs).some(function (sn) { return (hs[sn][0] || {}).op === q[0]; });
          var best = null;
          list.forEach(function (x) { if (x.score >= rate && (!best || x.sec < best.sec)) best = x; });
          var pass = !!(best && limit != null && best.sec <= limit);
          var state = pass ? '통과' : tried ? '미통과' : '미응시';
          if (kind === '필수' && state === '미통과') hFail = true;
          if (state !== '통과' && (kind === '이번 학기' || state === '미응시')) hAmber = true;
          hOut.push([q[0], kind === '필수' ? 0 : 1, state, best ? best.sec : null, limit, list.length]);
          db.push(base(['100칸 계산', q[0], kind, state, best ? best.sec : '', '', '', list.length, '']));
        });
        var hLamp = !hApplicable ? BOARD_NA : !hAny ? BOARD_GRAY : hFail ? BOARD_RED : hAmber ? BOARD_AMBER : BOARD_GREEN;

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
            db.push(base(['구구단', d + '단', gKind, gs, tot ? ok + '/' + tot : '', '', '', tot, '']));
          }
          gOut = { kind: gKind, d: dOut };
          gLamp = !gRec.length ? BOARD_GRAY : gFail ? BOARD_RED : gAmber ? BOARD_AMBER : BOARD_GREEN;
        }

        rows.push(base([diagLamp, hLamp, gLamp, boardRanges_(gaps), boardRanges_(todo), noRec.join(', '), last[k] || '',
          JSON.stringify({ a: areas, h: hOut, gg: gOut })]));
      });
    });
  });
  return { sem: SEM, rows: rows, db: db };
}
