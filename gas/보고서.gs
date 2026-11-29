/**
 * 보고서.gs — 진단분석보고서 (선생님 전용)
 *
 * 화면: GitHub 저장소의 report.html
 * 흐름: 화면에서 구글 로그인(Firebase) → 로그인 증표(ID 토큰)를 서버로 보냄
 *       → 서버가 구글에 증표가 진짜인지 물어 이메일을 알아냄
 *       → '교사학급' 탭에서 그 이메일이 볼 수 있는 학년·반을 찾음 → 범위 안의 자료만 돌려줌
 *
 * 0번(담임이 학생 입장에서 시험해 보는 번호)의 기록은 보고서 계산에서 뺍니다.
 *
 * ★ 평균은 언제나 "단계별"로만 냅니다. 여러 단계를 합친 평균은 만들지 않습니다.
 *   - 학생 한 명의 단계 평균 = 그 학생이 그 단계를 푼 모든 시도(예: 3회)의 점수 평균
 *   - 학급의 단계 평균      = 그 단계를 푼 학생들의 '단계 평균'을 다시 평균
 *   - 도달·노력·보충 판정도 단계마다 따로 합니다(설정 시트 보고서_판정기준).
 *
 * 학교마다 다른 값은 '설정' 시트에서 읽습니다.
 *   - Firebase웹API키 : 화면 config.js의 FIREBASE.apiKey와 같은 값 (증표 확인용)
 *   - 보고서_도달기준 / 보고서_보충기준 : 점수 기준 (기본 80 / 60)
 *   - 보고서_판정기준 : 평균(그 단계 모든 시도의 평균, 기본) 또는 최근(마지막 시도)
 *
 * '교사학급' 탭 (이메일 | 역할 | 학년 | 반)
 *   - 역할 '전교' : 모든 학년·반 (학년·반 칸 비움)
 *   - 역할 '학년' : 적은 학년의 모든 반 (반 칸 비움)
 *   - 역할 '담임' : 적은 학년·반만
 *   - 한 사람이 여러 줄을 가질 수 있습니다(여러 학년을 맡은 전담교사 등).
 *   - '설정' 시트의 관리자이메일은 따로 적지 않아도 '전교'로 봅니다.
 */

var SHEET_TEACHERS = '교사학급';
var HEADERS_TEACHERS = ['이메일', '역할', '학년', '반'];

var REPORT_CONFIG_DEFAULTS = [
  ['Firebase웹API키', '', '진단분석보고서 로그인 확인용 — GitHub 화면 config.js의 FIREBASE.apiKey와 같은 값'],
  ['보고서_도달기준', '80', '진단분석보고서: 이 점수 이상이면 "도달"'],
  ['보고서_보충기준', '60', '진단분석보고서: 이 점수 미만이면 "보충 필요" (그 사이는 "노력 중")'],
  ['보고서_판정기준', '평균', '진단분석보고서: 단계 도달 판정에 쓸 점수 — 평균(그 단계 모든 시도의 평균) 또는 최근(마지막 시도)']
];

// ------------------------------------------------------------
// 설치: 설치.gs의 설치 함수가 이 함수를 부릅니다. 여러 번 실행해도 안전합니다.
// ------------------------------------------------------------
function 보고서설치_(ss, report) {
  ensureSheet_(ss, SHEET_TEACHERS, HEADERS_TEACHERS,
    '← 진단분석보고서를 볼 선생님. 역할: 전교(학년·반 비움) / 학년(반 비움) / 담임. 한 사람이 여러 줄 가능', report);

  var cfg = ss.getSheetByName(CONFIG_SHEET);
  if (cfg) {
    var keys = cfg.getLastRow() > 1
      ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); })
      : [];
    var add = REPORT_CONFIG_DEFAULTS.filter(function (r) { return keys.indexOf(r[0]) === -1; });
    if (add.length) {
      cfg.getRange(cfg.getLastRow() + 1, 1, add.length, 3).setValues(add);
      report.push('• 설정 시트에 보고서 항목을 추가했습니다: ' + add.map(function (r) { return r[0]; }).join(', '));
    }
  }
  clearConfigCache();
  if (!getConfig()['Firebase웹API키']) report.push('• 설정 시트의 Firebase웹API키가 비어 있습니다 (보고서 로그인에 필요)');
  var t = ss.getSheetByName(SHEET_TEACHERS);
  if (t && t.getLastRow() < 2) report.push('• 교사학급 시트에 보고서를 볼 선생님을 적어 주세요');
}

// ------------------------------------------------------------
// 로그인 확인
// ------------------------------------------------------------
function reportVerify_(idToken) {
  idToken = String(idToken || '');
  if (idToken.length < 100) throw reportErr_('로그인이 필요합니다. 선생님 로그인을 눌러 주세요.');

  var cache = CacheService.getScriptCache();
  var ckey = 'RT_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).slice(0, 40);
  var email = cache.get(ckey);

  if (!email) {
    var key = getConfig()['Firebase웹API키'];
    if (!key) throw reportErr_('설정 시트의 Firebase웹API키가 비어 있습니다. 관리자에게 알려 주세요.');
    var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(key), {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ idToken: idToken })
    });
    if (res.getResponseCode() !== 200) throw reportErr_('로그인이 만료되었습니다. 다시 로그인해 주세요.');
    var u = (JSON.parse(res.getContentText()).users || [])[0];
    if (!u || !u.email || !u.emailVerified) throw reportErr_('확인된 구글 계정으로 로그인해 주세요.');
    email = String(u.email).trim().toLowerCase();
    cache.put(ckey, email, 1800); // 증표 유효시간(1시간) 안에서 30분만 기억
  }
  return email;
}

/** 이 이메일이 볼 수 있는 범위: { all: true } 또는 { grades: {4:true}, classes: {'4|해반':true} } */
function reportScopeOf_(email) {
  var scope = { all: false, grades: {}, classes: {}, roles: [] };
  var admin = String(getConfig()['관리자이메일'] || '').trim().toLowerCase();
  if (admin && admin === email) { scope.all = true; scope.roles.push('전교'); }

  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_TEACHERS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
      if (String(r[0]).trim().toLowerCase() !== email) return;
      var role = String(r[1]).trim(), g = normGrade_(r[2]), c = String(r[3]).trim();
      if (role === '전교') scope.all = true;
      else if (role === '학년' && g) scope.grades[g] = true;
      else if (role === '담임' && g && c) scope.classes[g + '|' + c] = true;
      else return;
      if (scope.roles.indexOf(role) === -1) scope.roles.push(role);
    });
  }
  if (!scope.all && !Object.keys(scope.grades).length && !Object.keys(scope.classes).length) {
    throw reportErr_(email + ' 계정은 보고서를 볼 수 있는 선생님으로 등록되어 있지 않습니다. 관리자에게 교사학급 시트 등록을 요청해 주세요.');
  }
  return scope;
}

function reportAllowed_(scope, grade, classNum) {
  grade = normGrade_(grade); classNum = String(classNum).trim();
  return scope.all || !!scope.grades[grade] || !!scope.classes[grade + '|' + classNum];
}

function reportErr_(msg) { var e = new Error(msg); e.userMessage = msg; return e; }

/** 오류를 화면에 그대로 보여 줄 수 있는 쉬운 말로 돌려줌 (그 밖의 오류는 doPost가 처리) */
function reportGuard_(fn) {
  try { return fn(); }
  catch (e) { if (e && e.userMessage) return { status: 'error', message: e.userMessage }; throw e; }
}

/** 설정 시트의 판정기준 읽기 — '최근'이라고 적었을 때만 마지막 시도, 그 밖에는 평균 */
function reportBasis_(cfg) {
  return String(cfg['보고서_판정기준'] || '').trim() === '최근' ? '최근' : '평균';
}

// ------------------------------------------------------------
// 화면에서 부르는 함수 (API.gs의 PUBLIC_ACTIONS에 등록)
// ------------------------------------------------------------

/** 로그인한 선생님이 볼 수 있는 학급 목록 */
function getReportScope(auth) {
  return reportGuard_(function () {
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    var list = getStudentList(), classes = [];
    Object.keys(list).sort(function (a, b) { return a - b; }).forEach(function (g) {
      Object.keys(list[g]).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).forEach(function (c) {
        if (reportAllowed_(scope, g, c)) classes.push({ grade: g, classNum: c, count: Object.keys(list[g][c]).filter(function (n) { return n !== '0'; }).length });
      });
    });
    var cfg = getConfig();
    return { status: 'success', email: email, roles: scope.roles, classes: classes,
      schoolName: cfg['학교명'] || '', schoolYear: cfg['학년도'] || '',
      reach: Number(cfg['보고서_도달기준']) || 80, support: Number(cfg['보고서_보충기준']) || 60,
      basis: reportBasis_(cfg) };
  });
}

/** 한 학급에서 실제로 기록이 있는 영역·단계 목록 (화면의 범위 선택용) */
function getReportLevels(auth, grade, classNum) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 보고서를 볼 권한이 없습니다.');
    var data = reportReadSheet_(SHEET_RESULTS);
    return { status: 'success', ops: listReportLevels_(data, grade, classNum) };
  });
}

/** 보고서 자료 */
function getReportData(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급의 보고서를 볼 권한이 없습니다.');
    if (!req.operation) throw reportErr_('영역을 골라 주세요.');

    var cfg = getConfig(), tz = getTimeZone_();
    var list = getStudentList();
    var g = list[normGrade_(req.grade)] || {};
    var roster = g[String(req.classNum).trim()] || {};

    var out = buildReport_({
      results: reportReadSheet_(SHEET_RESULTS),
      help: reportReadSheet_(SHEET_HELP),
      roster: roster,
      grade: req.grade, classNum: req.classNum, operation: req.operation,
      levels: Array.isArray(req.levels) ? req.levels : [],
      from: req.from || '', to: req.to || '',
      reach: Number(cfg['보고서_도달기준']) || 80,
      support: Number(cfg['보고서_보충기준']) || 60,
      basis: reportBasis_(cfg),
      dayOf: function (d) {
        var t = d instanceof Date ? d : new Date(d);
        return isNaN(t.getTime()) ? '' : Utilities.formatDate(t, tz, 'yyyy-MM-dd');
      }
    });
    out.status = 'success';
    out.meta = { email: email, schoolName: cfg['학교명'] || '', schoolYear: cfg['학년도'] || '',
      made: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') };
    return out;
  });
}

function reportReadSheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 1) return [];
  return sh.getDataRange().getValues();
}

// ------------------------------------------------------------
// 아래는 시트·구글 서비스를 쓰지 않는 계산 부분 (그대로 떼어 시험할 수 있음)
// ------------------------------------------------------------

/** 단계 이름에서 교육과정 코드 읽기: '7단계(3167): 분수와 소수' → { no: 7, code: '3167', unit: '3-1-6' } */
function parseLevel_(text) {
  var s = String(text || '');
  var no = parseInt(s.split('단계')[0], 10) || 0;
  var m = s.match(/\((\d)(\d)(\d)(\d)\)/);
  return { no: no, code: m ? m[1] + m[2] + m[3] + m[4] : '', unit: m ? m[1] + '-' + m[2] + '-' + m[3] : '' };
}

function listReportLevels_(data, grade, classNum) {
  if (!data || data.length < 2) return [];
  var h = data[0];
  var gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
  var opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6);
  var G = normGrade_(grade), C = String(classNum).trim(), ops = {};
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[gIdx]) !== G || String(r[cIdx]).trim() !== C) continue;
    var op = String(r[opIdx]).trim(), lv = String(r[lvIdx]).trim();
    if (!op || !lv) continue;
    if (!ops[op]) ops[op] = {};
    if (!ops[op][lv]) ops[op][lv] = { level: lv, rows: 0, students: {} };
    ops[op][lv].rows++;
    ops[op][lv].students[String(r[numIdx]).trim()] = true;
  }
  return Object.keys(ops).map(function (op) {
    var levels = Object.keys(ops[op]).map(function (lv) {
      var x = ops[op][lv], p = parseLevel_(lv);
      return { level: lv, no: p.no, code: p.code, unit: p.unit, rows: x.rows, students: Object.keys(x.students).length };
    }).sort(function (a, b) { return a.no - b.no; });
    return { operation: op, levels: levels };
  }).sort(function (a, b) { return a.operation.localeCompare(b.operation, 'ko'); });
}

function buildReport_(o) {
  var reach = o.reach, support = o.support;
  var basis = o.basis === '최근' ? '최근' : '평균';
  var G = normGrade_(o.grade), C = String(o.classNum).trim(), OP = String(o.operation).trim();
  var want = {};
  (o.levels || []).forEach(function (l) { want[String(l).trim()] = true; });
  var anyLevel = !Object.keys(want).length;
  function inDays(day) { return (!o.from || day >= o.from) && (!o.to || day <= o.to); }
  function band(score) { return score >= reach ? 'reach' : (score < support ? 'support' : 'effort'); }
  function avg(arr) { return arr.length ? Math.round(arr.reduce(function (s, v) { return s + v; }, 0) / arr.length) : null; }
  function byNum(a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || String(a).localeCompare(String(b)); }

  var roster = o.roster || {};
  var rosterNums = Object.keys(roster).filter(function (n) { return n !== '0'; }).sort(byNum);

  // 1) 결과 줄 고르기
  var levels = {}; // level → { info, att: { num: [ {t, day, score, sec, qs} ] } }
  var names = {};
  var data = o.results || [];
  if (data.length > 1) {
    var h = data[0];
    var dIdx = colIdx_(h, '제출일시', 0), gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
    var nIdx = colIdx_(h, '이름', 4), opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6);
    var scIdx = colIdx_(h, '점수', 7), tIdx = colIdx_(h, '소요시간(초)', 9), q1 = colIdx_(h, 'Q1', 10);
    for (var i = 1; i < data.length; i++) {
      var r = data[i];
      if (normGrade_(r[gIdx]) !== G || String(r[cIdx]).trim() !== C || String(r[opIdx]).trim() !== OP) continue;
      var lv = String(r[lvIdx]).trim();
      if (!lv || (!anyLevel && !want[lv])) continue;
      var day = o.dayOf(r[dIdx]);
      if (!day || !inDays(day)) continue;
      var num = String(r[numIdx]).trim();
      if (!num || num === '0') continue; // 0번 = 담임이 학생 입장에서 시험해 보는 번호 → 보고서에서 제외
      if (!names[num]) names[num] = String(r[nIdx]).trim();
      var qs = [];
      for (var q = 0; q < 10; q++) {
        var v = String(r[q1 + q] == null ? '' : r[q1 + q]).trim().toUpperCase();
        qs.push(v === 'O' || v === 'X' ? v : '');
      }
      while (qs.length && !qs[qs.length - 1]) qs.pop();
      var t = r[dIdx] instanceof Date ? r[dIdx].getTime() : new Date(r[dIdx]).getTime();
      if (!levels[lv]) levels[lv] = { info: parseLevel_(lv), att: {} };
      if (!levels[lv].att[num]) levels[lv].att[num] = [];
      levels[lv].att[num].push({ t: t || 0, day: day, score: Number(r[scIdx]) || 0, sec: Number(r[tIdx]) || 0, qs: qs });
    }
  }

  // 2) 도움 요청
  var helps = {}; // level → { q: {unknown, check} , total }
  var hd = o.help || [];
  if (hd.length > 1) {
    var hh = hd[0];
    var hD = colIdx_(hh, '요청일시', 0), hG = colIdx_(hh, '학년', 1), hC = colIdx_(hh, '반', 2), hO = colIdx_(hh, '영역', 5);
    var hL = colIdx_(hh, '단계', 6), hQ = colIdx_(hh, '문제', 7), hT = colIdx_(hh, '유형', 8), hS = colIdx_(hh, '처리', 9);
    for (var j = 1; j < hd.length; j++) {
      var x = hd[j];
      if (normGrade_(x[hG]) !== G || String(x[hC]).trim() !== C || String(x[hO]).trim() !== OP) continue;
      if (String(x[hS]).trim() === '취소') continue;
      var hl = String(x[hL]).trim();
      if (!levels[hl] && (!anyLevel && !want[hl])) continue;
      var hday = o.dayOf(x[hD]);
      if (!hday || !inDays(hday)) continue;
      if (!helps[hl]) helps[hl] = { total: 0, unknown: 0, check: 0, byQ: {} };
      var qn = parseInt(x[hQ], 10) || 0, isUnknown = String(x[hT]).indexOf('모르') !== -1;
      helps[hl].total++;
      helps[hl][isUnknown ? 'unknown' : 'check']++;
      helps[hl].byQ[qn] = (helps[hl].byQ[qn] || 0) + 1;
    }
  }

  // 3) 단계별 분석 — 모든 평균은 이 단계 안에서만 냄
  var levelNames = Object.keys(levels).sort(function (a, b) { return levels[a].info.no - levels[b].info.no; });
  var stu = {}; // num → { levels: [] }
  var allDays = [];
  var levelOut = levelNames.map(function (lv) {
    var L = levels[lv], nums = Object.keys(L.att).sort(byNum);
    var means = [], firsts = [], lasts = [], secs = [], tries = [];
    var dist = { reach: [], effort: [], support: [] };
    var nQ = 0, qOk = [], qN = [];
    nums.forEach(function (n) {
      var a = L.att[n].sort(function (p, q) { return p.t - q.t; });
      var f = a[0], l = a[a.length - 1];
      var scores = a.map(function (z) { return z.score; });
      var mean = avg(scores);                         // 이 학생의 이 단계 평균 (모든 시도)
      var judge = basis === '최근' ? l.score : mean;  // 도달 판정에 쓰는 점수
      var b = band(judge);
      a.forEach(function (z) { allDays.push(z.day); });
      means.push(mean); firsts.push(f.score); lasts.push(l.score);
      secs.push(avg(a.map(function (z) { return z.sec; })));
      tries.push(a.length);
      dist[b].push(n);
      nQ = Math.max(nQ, l.qs.length);
      l.qs.forEach(function (m, k) {
        if (!m) return;
        qN[k] = (qN[k] || 0) + 1;
        if (m === 'O') qOk[k] = (qOk[k] || 0) + 1;
      });
      if (!stu[n]) stu[n] = { levels: [] };
      stu[n].levels.push({ level: lv, no: L.info.no, code: L.info.code,
        avg: mean, judge: judge, scores: scores, first: f.score, latest: l.score,
        best: Math.max.apply(null, scores), tries: a.length, band: b,
        wrong: l.qs.map(function (m, k) { return m === 'X' ? k + 1 : 0; }).filter(Boolean), lastDay: l.day });
    });
    var items = [];
    for (var k = 0; k < nQ; k++) {
      var n2 = qN[k] || 0;
      items.push({ q: k + 1, n: n2, rate: n2 ? Math.round((qOk[k] || 0) * 100 / n2) : null,
        help: (helps[lv] && helps[lv].byQ[k + 1]) || 0 });
    }
    var tested = nums.length;
    var reachRate = tested ? Math.round(dist.reach.length * 100 / tested) : 0;
    var action;
    if (!tested) action = { kind: 'none', text: '기록 없음' };
    else if (reachRate < 50) action = { kind: 'reteach', text: '학급 전체 재지도' };
    else if (dist.support.length) action = { kind: 'group', text: '보충이 필요한 학생 소그룹 지도' };
    else if (dist.effort.length) action = { kind: 'check', text: '노력 중인 학생 개별 확인' };
    else action = { kind: 'next', text: '도달 — 다음 단계 진행' };
    return {
      level: lv, no: L.info.no, code: L.info.code, unit: L.info.unit,
      enrolled: rosterNums.length, tested: tested,
      notTested: rosterNums.filter(function (n) { return !L.att[n]; }),
      avg: avg(means),             // 이 단계의 학급 평균 = 학생별 단계 평균의 평균
      firstAvg: avg(firsts), latestAvg: avg(lasts), avgSec: avg(secs),
      avgTries: tries.length ? Math.round(tries.reduce(function (s, v) { return s + v; }, 0) * 10 / tries.length) / 10 : 0,
      reachRate: reachRate, dist: dist, items: items,
      help: helps[lv] ? { total: helps[lv].total, unknown: helps[lv].unknown, check: helps[lv].check } : { total: 0, unknown: 0, check: 0 },
      action: action
    };
  });

  // 4) 학생별 — 단계마다 따로 보고, 여러 단계를 합친 평균은 만들지 않음
  var allNums = rosterNums.slice();
  Object.keys(stu).forEach(function (n) { if (allNums.indexOf(n) === -1) allNums.push(n); });
  allNums.sort(byNum);
  var students = allNums.map(function (n) {
    var s = stu[n] || { levels: [] };
    var lv = s.levels.sort(function (a, b) { return a.no - b.no; });
    var need = lv.filter(function (x) { return x.band === 'support'; });
    var effort = lv.filter(function (x) { return x.band === 'effort'; });
    var startAt = need[0] || effort[0] || null;
    var advice;
    if (!lv.length) advice = '선택한 범위의 진단 기록이 없습니다. 진단을 먼저 실시해 주세요.';
    else if (need.length) advice = need[0].no + '단계(' + basis + ' ' + need[0].judge + '점)부터 다시 지도하고, 같은 단계를 다시 진단해 확인합니다.';
    else if (effort.length) advice = effort[0].no + '단계(' + basis + ' ' + effort[0].judge + '점) 오답 문항을 함께 확인하고 다시 풀어 봅니다.';
    else advice = '진단한 단계에 모두 도달했습니다. 다음 단계나 심화 문제로 넘어갑니다.';
    var missing = levelOut.filter(function (L) { return !L.dist.reach.concat(L.dist.effort, L.dist.support).some(function (x) { return x === n; }); })
      .map(function (L) { return L.no; });
    if (lv.length && missing.length) advice += ' (' + missing.join('·') + '단계는 아직 진단하지 않음)';
    return {
      num: n, name: roster[n] || names[n] || '', inRoster: !!roster[n],
      tested: lv.length,
      reach: lv.filter(function (x) { return x.band === 'reach'; }).length,
      needs: need.map(function (x) { return x.no; }), efforts: effort.map(function (x) { return x.no; }),
      startAt: startAt ? startAt.no : null, missing: missing, advice: advice, levels: lv
    };
  });

  // 5) 학급 요약과 처방 (요약은 개수만 셈 — 단계를 합친 평균 없음)
  var testedStudents = students.filter(function (s) { return s.tested; }).length;
  var pairs = 0, notReached = 0;
  levelOut.forEach(function (L) { pairs += L.tested; notReached += L.dist.effort.length + L.dist.support.length; });
  var weak = levelOut.filter(function (L) { return L.tested; }).slice().sort(function (a, b) { return a.avg - b.avg || a.no - b.no; });
  var hotItems = [];
  levelOut.forEach(function (L) {
    L.items.forEach(function (it) {
      if (it.n >= 3 && it.rate !== null && it.rate < 60) hotItems.push({ level: L.level, no: L.no, q: it.q, rate: it.rate, n: it.n, help: it.help });
    });
  });
  hotItems.sort(function (a, b) { return a.rate - b.rate || a.no - b.no || a.q - b.q; });

  // 보충 묶음: 단계별로 보충 필요 학생
  var groups = levelOut.filter(function (L) { return L.dist.support.length; }).map(function (L) {
    return { level: L.level, no: L.no, nums: L.dist.support };
  });

  allDays.sort();
  return {
    scope: { grade: G, classNum: C, operation: OP, from: o.from || '', to: o.to || '',
      firstDay: allDays[0] || '', lastDay: allDays[allDays.length - 1] || '', reach: reach, support: support, basis: basis },
    summary: {
      enrolled: rosterNums.length, testedStudents: testedStudents, levels: levelOut.length,
      attempts: levelOut.reduce(function (s, L) { return s + Object.keys(levels[L.level].att).reduce(function (t, n) { return t + levels[L.level].att[n].length; }, 0); }, 0),
      pairs: pairs, notReached: notReached,
      reteachLevels: levelOut.filter(function (L) { return L.action.kind === 'reteach'; }).length,
      helpTotal: levelOut.reduce(function (s, L) { return s + L.help.total; }, 0)
    },
    levels: levelOut,
    weak: weak.slice(0, 3).map(function (L) { return { level: L.level, no: L.no, avg: L.avg, reachRate: L.reachRate }; }),
    hotItems: hotItems.slice(0, 8),
    groups: groups,
    students: students
  };
}

// ------------------------------------------------------------
// 권한 허락용: Apps Script 편집기에서 보고서.gs의 권한확인 함수를 한 번 실행하면
// '외부 서비스에 연결' 권한을 묻는 창이 뜹니다. (로그인 증표 확인에 필요)
// ------------------------------------------------------------
function 권한확인() {
  var code = UrlFetchApp.fetch('https://www.googleapis.com/discovery/v1/apis', { muteHttpExceptions: true }).getResponseCode();
  var msg = '외부 서비스 연결 권한이 허락되었습니다. (응답 ' + code + ')\n보고서 화면을 새로고침해 보세요.';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}