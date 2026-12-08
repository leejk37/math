/**
 * 과제.gs — 곱셈·나눗셈 기준 미달 학생에게 앱 안에서 저절로 과제 내기 (2026-12-08)
 *
 * 선생님(실시간 현황판 live.html의 '📝 과제 기준')
 *  - 반마다, 단계마다 기준을 정합니다: 평균 점수(예: 80점 이상), 시간(정한 시간 예: 3분 / 반평균 + 몇 초), 통과 횟수(예: 2번)
 *  - 기준은 '과제기준' 탭에, 과제는 '앱과제' 탭에 쌓입니다. 탭이 없으면 저절로 만듭니다.
 *
 * 저절로 과제 내기 (submitDiagnostic이 저장한 뒤 taskAfterSubmit_을 부름)
 *  - 그날 그 단계에서 학생이 푼 모든 기록의 평균 점수가 기준보다 낮거나, 평균 시간이 기준 시간보다 길면 과제가 생깁니다.
 *    (둘 중 하나라도 못 미치면) — 한 학생이 제출할 때 같은 반의 오늘 기록을 모두 다시 봅니다.
 *  - 반평균 방식은 오늘 그 단계를 푼 학생이 TASK_AVG_MIN명 이상일 때만 판단합니다(처음 몇 명만으로 평균을 내지 않게).
 *  - 과제를 받은 뒤, 한 번에 '점수 기준 이상이면서 기준 시간 안'으로 푼 풀이가 통과 횟수만큼 쌓이면 과제가 끝납니다.
 *    기준 시간은 과제가 생길 때의 값으로 고정합니다(반평균이 바뀌어도 목표가 흔들리지 않게).
 *  - 과제를 끝낸 날에는 끝낸 뒤의 기록만으로 다시 평균을 냅니다(끝내자마자 아침 기록 때문에 또 과제가 생기지 않게).
 *
 * 학생(index.html): getMyTasks로 진행 중인 과제와 오늘 끝낸 과제를 받아 첫 화면에 보여 줍니다.
 * 처음 설치: API.gs의 OPTIONAL_ACTIONS에 'getMyTasks', 'getTaskSetup', 'saveTaskRule', 'cancelAppTask'
 */

var TASK_RULE_SHEET = '과제기준';
var TASK_RULE_HEADERS = ['학년', '반', '영역', '단계코드', '단계', '점수기준', '시간방식', '시간(초)', '통과횟수', '켬', '정한선생님', '정한일시'];
var APP_TASK_SHEET = '앱과제';
var APP_TASK_HEADERS = ['과제ID', '생긴일시', '학년', '반', '번호', '이름', '영역', '단계코드', '단계', '점수기준', '시간기준(초)',
  '통과횟수', '통과한횟수', '상태', '끝난일시', '생긴까닭'];
var TASK_OPS = ['곱셈', '나눗셈'];          // 과제 기준을 정할 수 있는 영역
var TASK_AVG_MIN = 3;                      // 반평균 방식: 오늘 그 단계를 푼 학생이 이만큼은 있어야 판단
var TASK_SCAN_ROWS = 3000;                 // 오늘 기록을 찾을 때 종합평가결과 맨 아래에서 읽는 줄 수

// ------------------------------------------------------------
// 공통
// ------------------------------------------------------------
/** 단계 글자에서 단계 코드: '13단계(4136): …' → '4136' (베트남어 화면 'Bước 12 (4132): …'도 같음) */
function taskCode_(level) { var m = /\((\d{3,5})\)/.exec(String(level || '')); return m ? m[1] : ''; }
/** 단계 짧은 이름: '13단계(4136): …' → '13단계' */
function taskStageName_(level) { var s = String(level || ''), m = /^(\d+)단계/.exec(s); return m ? m[1] + '단계' : s.split(':')[0].trim(); }
function taskTime_(v) { var d = v instanceof Date ? v : new Date(v); return isNaN(d) ? 0 : d.getTime(); }
function taskSheetOf_(name, headers) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function taskRows_(name, headers) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues();
}
function taskMmss_(s) { s = Math.round(Number(s) || 0); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

/** 과제기준 → [{ row, g, c, op, code, stage, score, mode, sec, need, on }] */
function taskRules_() {
  return taskRows_(TASK_RULE_SHEET, TASK_RULE_HEADERS).map(function (r, i) {
    return { row: i + 2, g: normGrade_(r[0]), c: String(r[1]).trim(), op: String(r[2]).trim(), code: String(r[3]).trim(),
      stage: String(r[4]).trim(), score: Number(r[5]) || 0, mode: String(r[6]).trim() === '반평균' ? '반평균' : '정한시간',
      sec: Number(r[7]) || 0, need: Math.max(1, Number(r[8]) || 1), on: String(r[9]).trim() !== '끔' };
  });
}
/** 앱과제 → [{ row, id, at, g, c, num, name, op, code, stage, score, sec, need, done, state, end, why }] */
function taskList_() {
  return taskRows_(APP_TASK_SHEET, APP_TASK_HEADERS).map(function (r, i) {
    return { row: i + 2, id: String(r[0]), at: taskTime_(r[1]), g: normGrade_(r[2]), c: String(r[3]).trim(), num: String(r[4]).trim(),
      name: String(r[5]), op: String(r[6]), code: String(r[7]).trim(), stage: String(r[8]), score: Number(r[9]) || 0,
      sec: Number(r[10]) || 0, need: Number(r[11]) || 1, done: Number(r[12]) || 0, state: String(r[13]).trim(),
      end: taskTime_(r[14]), why: String(r[15] || '') };
  });
}
function taskPublic_(t) {
  return { id: t.id, at: t.at, num: t.num, name: t.name, op: t.op, code: t.code, stage: t.stage, score: t.score, sec: t.sec,
    need: t.need, done: t.done, state: t.state, end: t.end, why: t.why };
}

/** 종합평가결과에서 오늘 이 반·영역·단계코드 기록 → [{ num, name, at, score, sec }] (맨 아래부터 오늘 것만) */
function taskTodayRecords_(g, c, op, code) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
  if (!sh || sh.getLastRow() < 2) return [];
  var last = sh.getLastRow(), n = Math.min(TASK_SCAN_ROWS, last - 1);
  var rows = sh.getRange(last - n + 1, 1, n, 10).getValues();
  var today = srDay_(new Date()), out = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    if (srDay_(r[0]) !== today) { if (r[0] instanceof Date) break; continue; }
    if (normGrade_(r[1]) !== g || String(r[2]).trim() !== c || String(r[5]).trim() !== op || taskCode_(r[6]) !== code) continue;
    var num = String(r[3]).trim();
    if (!num || num === '0') continue;   // 0번(선생님 시험)은 빼기
    out.push({ num: num, name: String(r[4]), at: taskTime_(r[0]), score: Number(r[7]) || 0, sec: Number(r[9]) || 0 });
  }
  return out.reverse();
}

/** 오늘 기록을 학생별로 묶어 평균 (since[번호] 뒤 기록만) → { 번호: { name, n, score, sec } } */
function taskAverages_(recs, since) {
  var by = {};
  recs.forEach(function (x) {
    if (since && since[x.num] && x.at <= since[x.num]) return;
    var b = by[x.num] || (by[x.num] = { name: x.name, n: 0, s: 0, t: 0 });
    b.n++; b.s += x.score; b.t += x.sec; b.name = x.name;
  });
  Object.keys(by).forEach(function (k) { var b = by[k]; b.score = b.s / b.n; b.sec = b.t / b.n; });
  return by;
}

/** 기준 시간(초): 정한 시간이면 그 값, 반평균이면 학생별 평균 시간의 평균 + 초 (학생이 모자라면 0 = 아직 판단 안 함) */
function taskLimit_(rule, avgs) {
  if (rule.mode !== '반평균') return rule.sec;
  var ks = Object.keys(avgs);
  if (ks.length < TASK_AVG_MIN) return 0;
  var sum = ks.reduce(function (a, k) { return a + avgs[k].sec; }, 0);
  return Math.round(sum / ks.length + rule.sec);
}

// ------------------------------------------------------------
// 제출할 때 (기록.gs의 submitDiagnostic이 잠금 안에서 부름) — 여기서 난 오류는 저장을 막지 않음
// ------------------------------------------------------------
function taskAfterSubmit_(data) {
  try {
    var g = normGrade_(data.grade), c = String(data.classNum).trim(), op = String(data.operation || '').trim();
    var code = taskCode_(data.level), num = String(data.studentNum).trim();
    if (TASK_OPS.indexOf(op) === -1 || !code || !num || num === '0') return;
    var rule = taskRules_().filter(function (r) { return r.on && r.g === g && r.c === c && r.op === op && r.code === code; })[0];
    if (!rule) return;

    var sh = taskSheetOf_(APP_TASK_SHEET, APP_TASK_HEADERS);
    var tasks = taskList_().filter(function (t) { return t.g === g && t.c === c && t.op === op && t.code === code; });
    var now = new Date();

    // ① 진행 중인 과제가 있으면: 이번 풀이가 기준을 넘었는지 → 통과한 횟수 +1, 다 채우면 끝
    var mine = tasks.filter(function (t) { return t.num === num && t.state === '진행중'; })[0];
    if (mine) {
      var sc = Number(data.score) || 0, sec = Number(data.timeSeconds) || 0;
      if (sc >= mine.score && (!mine.sec || sec <= mine.sec)) {
        mine.done++;
        sh.getRange(mine.row, 13).setValue(mine.done);
        if (mine.done >= mine.need) {
          sh.getRange(mine.row, 14, 1, 2).setValues([['완료', now]]);
          mine.state = '완료'; mine.end = now.getTime();
        }
      }
    }

    // ② 오늘 이 반 기록을 다시 보고, 평균이 기준에 못 미친 학생에게 과제 (진행 중인 과제가 있으면 건너뜀)
    var today = srDay_(now), since = {}, open = {};
    tasks.forEach(function (t) {
      if (t.state === '진행중') open[t.num] = true;
      if (t.state === '완료' && t.end && srDay_(new Date(t.end)) === today) since[t.num] = Math.max(since[t.num] || 0, t.end);
      if (t.state === '취소' && t.end && srDay_(new Date(t.end)) === today) since[t.num] = Math.max(since[t.num] || 0, t.end);
    });
    var recs = taskTodayRecords_(g, c, op, code);
    var avgsAll = taskAverages_(recs, null);
    var limit = taskLimit_(rule, avgsAll);
    if (rule.mode === '반평균' && !limit) return;   // 아직 반평균을 낼 만큼 학생이 모이지 않음
    var avgs = taskAverages_(recs, since), add = [];
    Object.keys(avgs).forEach(function (n) {
      if (open[n]) return;
      var a = avgs[n], lowScore = a.score < rule.score, slow = limit && a.sec > limit;
      if (!lowScore && !slow) return;
      var why = '평균 ' + Math.round(a.score) + '점 · 평균 ' + taskMmss_(a.sec) + ' (' + a.n + '번) — 기준 ' + rule.score + '점 이상 · ' +
        taskMmss_(limit) + ' 안' + (rule.mode === '반평균' ? '(반평균+' + rule.sec + '초)' : '');
      add.push([Utilities.getUuid().slice(0, 8), now, g, c, n, a.name, op, code, rule.stage, rule.score, limit, rule.need, 0, '진행중', '', why]);
    });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, APP_TASK_HEADERS.length).setValues(add);
  } catch (e) {
    try { logError_('taskAfterSubmit_', e, { args: [{ grade: data && data.grade, classNum: data && data.classNum, level: data && data.level }] }); } catch (e2) { /* 무시 */ }
  }
}

// ------------------------------------------------------------
// 화면에서 부르는 함수 (API.gs의 OPTIONAL_ACTIONS)
// ------------------------------------------------------------
/** 학생: 내 과제 (진행 중 + 오늘 끝낸 것) */
function getMyTasks(auth) {
  return reportGuard_(function () {
    var email = reportVerify_(auth && auth.idToken);
    var domain = String(getConfig()['학교도메인'] || '').trim().toLowerCase().replace(/^@/, '');
    var st = (!domain || email.slice(-(domain.length + 1)) === '@' + domain) ? findStudentByEmail_(email) : null;
    if (!st) return { status: 'success', role: 'none', tasks: [] };
    var today = srDay_(new Date());
    var tasks = taskList_().filter(function (t) {
      return t.g === st.grade && t.c === st.classNum && t.num === st.num &&
        (t.state === '진행중' || (t.state === '완료' && t.end && srDay_(new Date(t.end)) === today));
    }).map(taskPublic_);
    return { status: 'success', role: 'student', tasks: tasks };
  });
}

/** 선생님: 이 반의 기준과 과제 목록 */
function getTaskSetup(auth, grade, classNum) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 과제를 볼 권한이 없습니다.');
    var g = normGrade_(grade), c = String(classNum).trim();
    var rules = taskRules_().filter(function (r) { return r.g === g && r.c === c; }).map(function (r) {
      return { op: r.op, code: r.code, stage: r.stage, score: r.score, mode: r.mode, sec: r.sec, need: r.need, on: r.on };
    });
    var cut = Date.now() - 14 * 86400000;   // 끝난 과제는 2주치만
    var tasks = taskList_().filter(function (t) { return t.g === g && t.c === c && (t.state === '진행중' || t.at >= cut); })
      .map(taskPublic_).reverse();
    return { status: 'success', rules: rules, tasks: tasks, avgMin: TASK_AVG_MIN };
  });
}

/** 선생님: 기준 저장 (같은 반·영역·단계코드가 있으면 고침). rule = { op, code, stage, score, mode, sec, need, on } */
function saveTaskRule(auth, grade, classNum, rule) {
  return reportGuard_(function () {
    var who = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(who);
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 과제 기준을 정할 권한이 없습니다.');
    rule = rule || {};
    var g = normGrade_(grade), c = String(classNum).trim(), op = String(rule.op || '').trim(), code = String(rule.code || '').trim();
    if (TASK_OPS.indexOf(op) === -1) throw reportErr_('곱셈·나눗셈만 기준을 정할 수 있습니다.');
    if (!/^\d{3,5}$/.test(code)) throw reportErr_('단계를 골라 주세요.');
    var score = Math.round(Number(rule.score)), sec = Math.round(Number(rule.sec)), need = Math.round(Number(rule.need));
    if (!(score >= 0 && score <= 100)) throw reportErr_('점수 기준은 0~100 사이로 적어 주세요.');
    if (!(sec >= 0 && sec <= 3600)) throw reportErr_('시간은 0초~60분 사이로 적어 주세요.');
    if (!(need >= 1 && need <= 10)) throw reportErr_('통과 횟수는 1~10번으로 적어 주세요.');
    var mode = rule.mode === '반평균' ? '반평균' : '정한시간';
    var row = [g, c, op, code, String(rule.stage || '').slice(0, 30), score, mode, sec, need, rule.on === false ? '끔' : '켬', who, new Date()];
    return withLock_(function () {
      var sh = taskSheetOf_(TASK_RULE_SHEET, TASK_RULE_HEADERS);
      var hit = taskRules_().filter(function (r) { return r.g === g && r.c === c && r.op === op && r.code === code; })[0];
      if (hit) sh.getRange(hit.row, 1, 1, row.length).setValues([row]);
      else sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
      // 기준을 끄면 그 단계의 진행 중인 과제도 함께 취소
      if (rule.on === false) taskCancelWhere_(function (t) { return t.g === g && t.c === c && t.op === op && t.code === code && t.state === '진행중'; });
      return { status: 'success' };
    });
  });
}

/** 선생님: 과제 하나 취소 */
function cancelAppTask(auth, grade, classNum, id) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 과제를 고칠 권한이 없습니다.');
    var g = normGrade_(grade), c = String(classNum).trim();
    return withLock_(function () {
      var k = taskCancelWhere_(function (t) { return t.g === g && t.c === c && t.id === String(id) && t.state === '진행중'; });
      return { status: 'success', count: k };
    });
  });
}
function taskCancelWhere_(pick) {
  var sh = SpreadsheetApp.getActive().getSheetByName(APP_TASK_SHEET);
  if (!sh) return 0;
  var now = new Date(), k = 0;
  taskList_().forEach(function (t) { if (pick(t)) { sh.getRange(t.row, 14, 1, 2).setValues([['취소', now]]); k++; } });
  return k;
}
