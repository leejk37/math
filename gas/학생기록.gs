/**
 * 학생기록.gs  (2026-11-11)
 * 학생 화면(100칸 계산, 말로 푸는 구구단)에 '반 평균'과 '내 기록'을 시간과 함께 보여 주기 위한 서버 함수입니다.
 *  - getHundredClass : 100칸 계산 — 같은 반·같은 계산(예: 5단계: 나눗셈 50칸)의 반 평균과 내 기록
 *  - submitGugudan   : 구구단 결과를 '구구단' 탭에 저장하고, 반 평균과 내 기록을 돌려줌
 *  - importGugudanLive : 실시간 현황판에 남은 구구단 기록을 시트로 옮김 (선생님 로그인, 2026-11-11 추가)
 *  - gugudanBuild_   : 구구단 포인트 계산 (2026-11-11 추가, 이 파일 맨 아래) — 포인트.gs가 불러 씀
 *  - 2026-11-13: submitGugudan이 구구단문항.gs의 guguItemsAfterSubmit_를 불러 문항별 기록 저장 + 표적 3문항을 돌려줌
 *
 * 설치: 이 파일을 Apps Script에 새 파일로 붙여 넣은 뒤,
 *       API.gs의 PUBLIC_ACTIONS 목록에 getHundredClass, submitGugudan 두 줄을 넣고 새 버전으로 배포합니다.
 *
 * 평균 내는 방법
 *  - 반 평균(오늘): 학생마다 오늘 그 계산의 '가장 최근 기록' 하나씩을 모아 평균
 *  - 반 평균(전체): 학생마다 그 계산 기록의 평균을 먼저 내고, 그 평균들을 다시 평균 (많이 푼 학생에게 치우치지 않게)
 *  - 0번(담임이 학생 입장에서 시험해 보는 계정)은 반 평균에서 뺌
 *  - 구구단은 '같은 단계'끼리만 평균 냄 (2026-11-13 바꿈): 문항 수와 고른 단이 같은 기록끼리
 *    단계 = 20문항 · 40문항 · 고른 단 전체(2~9단이면 72문항). '틀리거나 느린 문항만 다시'·중간에 그만둔 기록은 비교하지 않고 최근 기록에만 보임
 */

var SR_SHEET_HUNDRED = '100칸계산';
var SR_SHEET_GUGU = '구구단';
var SR_GUGU_HEADERS = ['제출일시', '학년', '반', '번호', '이름', '문항수', '정답수', '점수', '기준(초)', '기준안정답',
  '중앙값(초)', '소요시간(초)', '단별결과', '틀린문항'];
var SR_GUGU_FULL = 72;   // 2~9단 × 9문항

// ---------- 공통 ----------
function srDay_(v) {
  if (!v) return '';
  var d = (v instanceof Date) ? v : new Date(v);
  if (isNaN(d)) return String(v).slice(0, 10);
  return Utilities.formatDate(d, getTimeZone_(), 'yyyy-MM-dd');
}
function srAvg_(arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; }
function srRound_(v, k) { if (v == null) return null; var p = Math.pow(10, k || 0); return Math.round(v * p) / p; }
function srCol_(h, name, fb) { var i = h.indexOf(name); return i !== -1 ? i : fb; }

/**
 * rows: [{ num, day, at(ms), score, sec }] — 같은 반·같은 계산의 기록
 * 돌려주는 값: { today: { cls, mine }, all: { cls, mine }, recent }
 */
function srStats_(rows, myNum) {
  var today = srDay_(new Date());
  myNum = String(myNum);
  var by = {};
  rows.forEach(function (r) { (by[r.num] = by[r.num] || []).push(r); });

  function clsToday() {
    var xs = [];
    Object.keys(by).forEach(function (n) {
      if (n === '0') return;
      var t = by[n].filter(function (r) { return r.day === today; });
      if (t.length) xs.push(t[t.length - 1]);
    });
    return xs.length ? { n: xs.length, score: srRound_(srAvg_(xs.map(function (r) { return r.score; }))),
      sec: srRound_(srAvg_(xs.map(function (r) { return r.sec; }))) } : null;
  }
  function clsAll() {
    var s = [], t = [];
    Object.keys(by).forEach(function (n) {
      if (n === '0') return;
      s.push(srAvg_(by[n].map(function (r) { return r.score; })));
      t.push(srAvg_(by[n].map(function (r) { return r.sec; })));
    });
    return s.length ? { n: s.length, score: srRound_(srAvg_(s)), sec: srRound_(srAvg_(t)) } : null;
  }
  function mine(list) {
    if (!list.length) return null;
    var full = list.filter(function (r) { return r.score === 100; }).map(function (r) { return r.sec; });
    return { n: list.length, score: srRound_(srAvg_(list.map(function (r) { return r.score; }))),
      sec: srRound_(srAvg_(list.map(function (r) { return r.sec; }))), best: full.length ? Math.min.apply(null, full) : null };
  }
  var my = by[myNum] || [];
  return {
    today: { cls: clsToday(), mine: mine(my.filter(function (r) { return r.day === today; })) },
    all: { cls: clsAll(), mine: mine(my) },
    recent: my.slice(-5).reverse().map(function (r) { return { day: r.day, score: r.score, sec: r.sec, note: r.note || '' }; })
  };
}

// ---------- 100칸 계산 ----------
/** 100칸 계산: 같은 반·같은 단계(예: '5단계: 나눗셈 50칸')의 반 평균과 내 기록 */
function getHundredClass(grade, classNum, studentNum, stageName) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SR_SHEET_HUNDRED);
  if (!sh || sh.getLastRow() < 2) return { status: 'success', today: { cls: null, mine: null }, all: { cls: null, mine: null }, recent: [] };
  var data = sh.getDataRange().getValues(), h = data[0].map(String);
  var cAt = srCol_(h, '제출일시', 0), cG = srCol_(h, '학년', 1), cC = srCol_(h, '반', 2), cN = srCol_(h, '번호', 3),
    cS = srCol_(h, '단계', 5), cScore = srCol_(h, '점수', 9), cSec = srCol_(h, '소요시간(초)', 10);
  var g = normGrade_(grade), c = String(classNum).trim(), st = String(stageName).trim(), rows = [];
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[cG]) !== g || String(r[cC]).trim() !== c || String(r[cS]).trim() !== st) continue;
    rows.push({ num: String(r[cN]).trim(), day: srDay_(r[cAt]), score: Number(r[cScore]) || 0, sec: Number(r[cSec]) || 0 });
  }
  var out = srStats_(rows, studentNum);
  out.status = 'success';
  return out;
}

// ---------- 구구단 ----------
/**
 * 구구단 결과 저장 + 반 평균·내 기록
 * p = { grade, classNum, studentNum, name, thr(초), items: [{ a, b, ok(true/false), rt(밀리초) }] }
 */
function submitGugudan(p) {
  if (!p || !Array.isArray(p.items) || !p.items.length) return { status: 'error', message: '저장할 결과가 없습니다.' };
  var g = normGrade_(p.grade), c = String(p.classNum).trim(), n = String(p.studentNum).trim();
  var row = srGuguRow_(p, new Date());
  withLock_(function () { srGuguSheet_().appendRow(row); });
  var sh2 = SpreadsheetApp.getActive().getSheetByName(SR_SHEET_GUGU);
  var data = sh2.getDataRange().getValues(), h = data[0].map(String);
  var cAt = srCol_(h, '제출일시', 0), cG = srCol_(h, '학년', 1), cC = srCol_(h, '반', 2), cN = srCol_(h, '번호', 3),
    cQ = srCol_(h, '문항수', 5), cScore = srCol_(h, '점수', 7), cSec = srCol_(h, '소요시간(초)', 11);
  // 이번 기록의 단계: 문항 수 + 고른 단 (같은 단계 기록끼리만 평균)
  var myDans = [];
  p.items.forEach(function (it) { var a = Number(it.a) || 0; if (a && myDans.indexOf(a) < 0) myDans.push(a); });
  var myKey = srGuguKey_(p.items.length, myDans);
  var cDan = srCol_(h, '단별결과', 12);
  var same = [], mineAll = [];
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[cG]) !== g || String(r[cC]).trim() !== c) continue;
    var q = Number(r[cQ]) || 0, dans = srGuguDans_(r[cDan]), key = srGuguKey_(q, dans);
    var rec = { num: String(r[cN]).trim(), day: srDay_(r[cAt]), score: Number(r[cScore]) || 0, sec: Number(r[cSec]) || 0,
      note: srGuguLabel_(q, dans, key) };
    if (myKey && key === myKey) same.push(rec);
    if (rec.num === n) mineAll.push(rec);
  }
  var out = srStats_(same, n);
  out.stage = myKey ? srGuguLabel_(p.items.length, myDans, myKey) : null;
  out.recent = mineAll.slice(-5).reverse().map(function (r) { return { day: r.day, score: r.score, sec: r.sec, note: r.note }; });
  out.status = 'success';
  // 2026-11-13: 문항 하나하나를 '구구단문항' 탭에 저장하고 표적 3문항을 함께 돌려줌 (구구단문항.gs) — 실패해도 위 결과는 그대로
  try { out.targets = guguItemsAfterSubmit_(p, g, c, n); } catch (e) { out.targetsError = String(e); }
  return out;
}
/** '단별결과' 글자(예: '2단 3/3 4.1초 · 7단 2/3 9초')에서 단 목록 [2, 7] */
function srGuguDans_(text) {
  var out = [], m, re = /(\d)단/g;
  text = String(text || '');
  while ((m = re.exec(text))) { var a = Number(m[1]); if (out.indexOf(a) < 0) out.push(a); }
  return out.sort(function (x, y) { return x - y; });
}
/** 비교 단계 열쇠 — 20문항·40문항·고른 단 전체만 단계로 봄. 그 밖(틀린 문항만 다시, 중간에 그만둠)은 null */
function srGuguKey_(q, dans) {
  dans = dans.slice().sort(function (x, y) { return x - y; });
  if (!q || !dans.length) return null;
  if (q !== 20 && q !== 40 && q !== dans.length * 9) return null;
  return q + '|' + dans.join(',');
}
/** 화면에 보일 단계 이름: '2~9단 20문항', '7·8단 18문항', 단계가 아니면 '연습 5문항' */
function srGuguLabel_(q, dans, key) {
  dans = dans.slice().sort(function (x, y) { return x - y; });
  var all = dans.length === 8, d = all ? '2~9단' : dans.join('·') + '단';
  return key ? d + ' ' + q + '문항' : '연습 ' + q + '문항';
}
/** 구구단 탭 (없으면 만듦) */
function srGuguSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SR_SHEET_GUGU);
  if (!sh) {
    sh = ss.insertSheet(SR_SHEET_GUGU);
    sh.getRange(1, 1, 1, SR_GUGU_HEADERS.length).setValues([SR_GUGU_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/**
 * 구구단 검사 1회 → 시트 한 줄
 * p = { grade, classNum, studentNum, name, thr(초), totalSec(모두 푸는 데 걸린 초, 없으면 문항 시간 합), items: [{ a, b, ok, rt(밀리초) }] }
 */
function srGuguRow_(p, at) {
  var items = p.items.slice(0, 200).map(function (i) {
    return { a: Number(i.a) || 0, b: Number(i.b) || 0, ok: !!i.ok, rt: Math.max(0, Math.min(60000, Number(i.rt) || 0)) };
  });
  var thr = Number(p.thr) || 3;
  var ok = items.filter(function (i) { return i.ok; });
  var fast = ok.filter(function (i) { return i.rt <= thr * 1000; }).length;
  var okRt = ok.map(function (i) { return i.rt; }).sort(function (x, y) { return x - y; });
  var med = okRt.length ? (okRt.length % 2 ? okRt[(okRt.length - 1) / 2] : (okRt[okRt.length / 2 - 1] + okRt[okRt.length / 2]) / 2) / 1000 : '';
  // 소요시간: 화면이 보낸 '모두 푸는 데 걸린 시간'(첫 문제부터 끝까지)을 먼저 쓰고, 없으면 문항 시간의 합
  var total = Number(p.totalSec) > 0 ? Math.round(Number(p.totalSec)) : Math.round(items.reduce(function (s, i) { return s + i.rt; }, 0) / 1000);
  var score = Math.round(ok.length / items.length * 100);
  var dans = {};
  items.forEach(function (i) { (dans[i.a] = dans[i.a] || []).push(i); });
  var danText = Object.keys(dans).sort(function (x, y) { return x - y; }).map(function (a) {
    var l = dans[a], o = l.filter(function (i) { return i.ok; }).length;
    return a + '단 ' + o + '/' + l.length + ' ' + (Math.round(l.reduce(function (s, i) { return s + i.rt; }, 0) / 100) / 10) + '초';
  }).join(' · ');
  var wrong = items.filter(function (i) { return !i.ok; }).map(function (i) { return i.a + '×' + i.b; }).join(', ');
  return [at, normGrade_(p.grade), String(p.classNum).trim(), String(p.studentNum).trim(), String(p.name || '').slice(0, 20),
    items.length, ok.length, score, thr, fast, med === '' ? '' : Math.round(med * 10) / 10, total, danText, wrong];
}

/**
 * 실시간 현황판(live.html)에 남은 구구단 기록을 시트로 옮기기 — 선생님 로그인 필요
 * req = { grade, classNum, tests: [{ studentNum, name, at(밀리초), thr, totalSec, items }] }
 * 같은 학생의 기록이 시트에 1분 안 시각으로 이미 있으면 건너뜀 (두 번 눌러도 중복 없음)
 */
function importGugudanLive(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급의 기록을 옮길 권한이 없습니다.');
    var tests = Array.isArray(req.tests) ? req.tests.slice(0, 500) : [];
    var g = normGrade_(req.grade), c = String(req.classNum).trim();
    return withLock_(function () {
      var sh = srGuguSheet_();
      var have = {};   // '번호' → [시각(ms)…]
      if (sh.getLastRow() > 1) {
        sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
          if (normGrade_(r[1]) !== g || String(r[2]).trim() !== c) return;
          var t = r[0] instanceof Date ? r[0].getTime() : new Date(r[0]).getTime();
          if (!isNaN(t)) (have[String(r[3]).trim()] = have[String(r[3]).trim()] || []).push(t);
        });
      }
      var rows = [], skipped = 0;
      tests.forEach(function (t) {
        var n = String(t.studentNum || '').trim(), at = Number(t.at);
        if (!n || n === '0' || !at || !Array.isArray(t.items) || !t.items.length) { skipped++; return; }
        var dup = (have[n] || []).some(function (x) { return Math.abs(x - at) < 60000; });
        if (dup) { skipped++; return; }
        rows.push(srGuguRow_({ grade: g, classNum: c, studentNum: n, name: t.name, thr: t.thr, totalSec: t.totalSec, items: t.items }, new Date(at)));
        (have[n] = have[n] || []).push(at);
      });
      if (rows.length) {
        sh.getRange(sh.getLastRow() + 1, 1, rows.length, SR_GUGU_HEADERS.length).setValues(rows);
        // 시각 순서대로 (옮긴 줄이 나중에 푼 기록보다 아래에 있어도 포인트 계산은 시각으로 정렬하지만, 시트를 보기 좋게)
        if (sh.getLastRow() > 2) sh.getRange(2, 1, sh.getLastRow() - 1, SR_GUGU_HEADERS.length).sort({ column: 1, ascending: true });
      }
      return { status: 'success', added: rows.length, skipped: skipped };
    });
  });
}

// ============================================================
// 구구단 포인트 (2026-11-11 추가) — 포인트.gs가 이 함수를 불러 100칸·단계 진단 포인트와 합칩니다
// ============================================================
// 통과 기준: 정답률 GUGU_PASS_SCORE% 이상 + GUGU_PASS_SEC초 안에 맞힌 문항이 GUGU_PASS_FAST% 이상
//  - 학생이 화면에서 빠르기 기준을 4초로 고르고 풀면 3초 안 문항 수를 알 수 없으므로 통과로 보지 않음
var GUGU_PASS_SCORE = 95;
var GUGU_PASS_SEC = 3;
var GUGU_PASS_FAST = 90;
var GUGU_BASE_TRIES = 3;   // 처음 3번은 기준 기록 만들기 (기록경신 없음)
// 단계: 푼 문항 수로 나눔. 20문항 미만('틀린 문항만 다시' 등)은 포인트 없음
var GUGU_STAGES = [
  { no: 1, name: '구구단 20문항', min: 20, weight: 1 },
  { no: 2, name: '구구단 40문항', min: 40, weight: 2 },
  { no: 3, name: '구구단 72문항', min: 72, weight: 4 }
];
var GUGU_OP = '구구단';

function guguStageOf_(n) {
  var s = null;
  GUGU_STAGES.forEach(function (x) { if (n >= x.min) s = x; });
  return s;
}

/**
 * o: { rows(구구단 탭 전체), grade, classNum, onlyNum?, rules, from, dayOf, dailyCap }
 * 돌려줌: { 번호: { name, events, stages, counts: { guguPass, guguMaster }, passDays: { day: { t, n } } } }
 *  - 구구단 통과    : 풀 때마다, 같은 단계는 하루 dailyCap번까지 (기본 1 × 배율)
 *  - 구구단 기록경신: 처음 3번 뒤, 정답률 기준을 넘고 정답 반응시간 중앙값이 내 최고기록보다 빠를 때 (단계마다 하루 한 번, 기본 2 × 배율)
 *  - 구구단 마스터  : 한 단계를 서로 다른 3일에 통과 (단계마다 한 번, 기본 10)
 */
function gugudanBuild_(o) {
  var data = o.rows || [], out = {};
  if (data.length < 2) return out;
  var h = data[0].map(String);
  var cAt = srCol_(h, '제출일시', 0), cG = srCol_(h, '학년', 1), cC = srCol_(h, '반', 2), cN = srCol_(h, '번호', 3), cName = srCol_(h, '이름', 4),
    cQ = srCol_(h, '문항수', 5), cScore = srCol_(h, '점수', 7), cThr = srCol_(h, '기준(초)', 8), cFast = srCol_(h, '기준안정답', 9),
    cMed = srCol_(h, '중앙값(초)', 10), cSec = srCol_(h, '소요시간(초)', 11);
  var G = normGrade_(o.grade), C = String(o.classNum).trim(), only = o.onlyNum != null ? String(o.onlyNum).trim() : null;
  var from = o.from || '', cap = o.dailyCap || 3;
  function base(kind) { return o.rules[kind] ? o.rules[kind].pts : 0; }

  var by = {};
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[cG]) !== G || String(r[cC]).trim() !== C) continue;
    var num = String(r[cN]).trim();
    if (!num || num === '0' || (only !== null && num !== only)) continue;
    var q = Number(r[cQ]) || 0, st = guguStageOf_(q);
    if (!st) continue;
    var day = o.dayOf(r[cAt]); if (!day || (from && day < from)) continue;
    var t = r[cAt] instanceof Date ? r[cAt].getTime() : new Date(r[cAt]).getTime();
    var thr = Number(r[cThr]) || 99, fast = Number(r[cFast]) || 0, score = Number(r[cScore]) || 0;
    var med = r[cMed] === '' || r[cMed] == null ? null : Number(r[cMed]);
    var pass = score >= GUGU_PASS_SCORE && thr <= GUGU_PASS_SEC && fast * 100 >= GUGU_PASS_FAST * q;
    if (!by[num]) by[num] = { name: String(r[cName]).trim(), st: {} };
    (by[num].st[st.name] = by[num].st[st.name] || []).push({ t: t || 0, i: i, day: day, score: score, med: med,
      sec: Number(r[cSec]) || 0, pass: pass, stage: st });
  }

  Object.keys(by).forEach(function (num) {
    var S = by[num], events = [], stages = {}, counts = { guguPass: 0, guguMaster: 0 }, passDays = {};
    Object.keys(S.st).forEach(function (name) {
      var a = S.st[name].sort(function (p, q) { return p.t - q.t || p.i - q.i; }), st = a[0].stage;
      var best = null, recordDays = {}, passCount = {}, passDayList = [], mastered = null, got = 0, passes = 0;
      function give(z, kind, label, flat) {
        var b = base(kind); if (b <= 0) return 0;
        var p = flat ? b : Math.max(1, Math.round(b * st.weight));
        events.push({ t: z.t, day: z.day, op: GUGU_OP, level: label ? st.name + ' · ' + label : st.name, no: st.no, kind: kind, pts: p });
        return p;
      }
      a.forEach(function (z, k) {
        var ok = z.score >= GUGU_PASS_SCORE && z.med != null;
        if (z.pass) {
          passes++;
          passCount[z.day] = (passCount[z.day] || 0) + 1;
          if (passCount[z.day] <= cap) got += give(z, '구구단 통과', '중앙값 ' + z.med + '초');
          var pd = passDays[z.day] = passDays[z.day] || { t: 0, n: 0 };
          pd.n++; pd.t = Math.max(pd.t, z.t);
          if (passDayList.indexOf(z.day) === -1) passDayList.push(z.day);
          if (!mastered && passDayList.length >= 3) {
            mastered = z.day; counts.guguMaster++;
            got += give(z, '구구단 마스터', '서로 다른 3일 통과', true);
          }
        }
        if (ok && k >= GUGU_BASE_TRIES && best !== null && z.med < best && !recordDays[z.day]) {
          recordDays[z.day] = true;
          got += give(z, '구구단 기록경신', '중앙값 ' + best + '초 → ' + z.med + '초');
        }
        if (ok && (best === null || z.med < best)) best = z.med;
      });
      counts.guguPass += passes;
      stages[name] = { name: name, no: st.no, weight: st.weight, tries: a.length, passes: passes, passDays: passDayList.length,
        mastered: mastered, bestMedian: best, pts: got,
        recent: a.slice(-8).map(function (z) { return { day: z.day, score: z.score, med: z.med, sec: z.sec, pass: z.pass }; }) };
    });
    out[num] = { name: S.name, events: events, stages: stages, counts: counts, passDays: passDays };
  });
  return out;
}