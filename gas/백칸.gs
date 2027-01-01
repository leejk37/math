/**
 * 백칸.gs — 100칸 계산 (기초 연산 유창성 연습) 저장 · 기록 · 포인트
 *
 * 화면: GitHub 저장소 100 폴더의 index.html (첫 화면 '💯 100칸 계산' 탭에서 엽니다)
 * 단계(12개): 곱셈 → 나눗셈 → 덧셈 → 뺄셈, 각각 25칸(5×5) · 50칸(5×10) · 100칸(10×10)
 *
 * 결과는 '종합평가결과' 탭과 섞지 않고 '100칸계산' 탭에 따로 쌓습니다(진단 보고서의 단계별 평균이 흐트러지지 않게).
 *
 * ★ 포인트도 단계마다 따로 판정합니다 (포인트.gs가 이 파일의 hundredBuild_를 불러 합칩니다)
 *   (2026-11-11 바꿈: 매일 반복 훈련형. 예전의 도달·향상·유창성 포인트는 없앰)
 *   - 100칸 통과    : [점수 ≥ 도달정답률] 이고 [시간 ≤ 목표시간]으로 풀 때마다 — 같은 단계는 하루 3번까지 (기본 1 × 배율)
 *   - 100칸 기록경신: 처음 3번(기준 기록 만들기) 뒤, 점수 기준을 넘고 내 최고기록보다 빨리 풀었을 때
 *                     — 단계마다 하루 한 번 (기본 2 × 배율)
 *   - 100칸 마스터  : 한 단계를 서로 다른 3일에 통과 — 단계마다 한 번 (기본 10, 배율 없음)
 *   - (2026-12-26 바꿈) 이 날부터 푼 25칸·50칸 기록에는 포인트를 주지 않음(1학년 덧셈·뺄셈 25칸은 그대로) — hundredPointOk_
 *   - 배율 = 25칸 1 · 50칸 2 · 100칸 4. 배율·목표시간·도달정답률은 '100칸기준' 탭에서 고칩니다.
 *   - 포인트 숫자는 '수학포인트규칙' 탭, 하루 3번 제한은 설정 탭 '포인트_하루통과횟수'에서 고칩니다.
 *   - 오늘의 훈련 완료·연속 훈련 포인트는 포인트.gs가 이 파일의 passDays와 구구단 기록을 합쳐 계산합니다.
 *
 * 탭 (포인트.gs의 포인트설치 함수가 함께 만듭니다)
 *   - 100칸계산 : 제출일시 | 학년 | 반 | 번호 | 이름 | 단계 | 종류 | 칸수 | 정답수 | 점수 | 소요시간(초) | 틀린셈
 *   - 100칸기준 : 단계 | 목표시간(초) | 도달정답률(%) | 배율
 */

var SHEET_H100 = '100칸계산';
var SHEET_H100_STD = '100칸기준';
var HEADERS_H100 = ['제출일시', '학년', '반', '번호', '이름', '단계', '종류', '칸수', '정답수', '점수', '소요시간(초)', '틀린셈'];
var HEADERS_H100_STD = ['단계', '목표시간(초)', '도달정답률(%)', '배율'];
var H100_OP = '100칸 계산';            // 포인트 내역에 보이는 영역 이름
var H100_BASE_TRIES = 3;               // 처음 몇 번은 기준 기록 만들기 (기록경신 포인트 없음, 초기 평균 시간도 이 횟수로 냄)

// [단계, 종류, 칸수, 목표시간(초), 도달정답률, 배율] — 배율 = 칸수에 따라 25칸 1 · 50칸 2 · 100칸 4
// (100칸기준 탭에 값이 있으면 탭 값을 씀. 이 목록은 탭이 비었을 때의 기본값)
var H100_STAGES = [
  ['1단계: 곱셈 25칸', '곱셈', 25, 60, 95, 1],
  ['2단계: 곱셈 50칸', '곱셈', 50, 120, 95, 2],
  ['3단계: 곱셈 100칸', '곱셈', 100, 180, 95, 4],
  ['4단계: 나눗셈 25칸', '나눗셈', 25, 60, 95, 1],
  ['5단계: 나눗셈 50칸', '나눗셈', 50, 120, 95, 2],
  ['6단계: 나눗셈 100칸', '나눗셈', 100, 180, 95, 4],
  ['7단계: 덧셈 25칸', '덧셈', 25, 60, 95, 1],
  ['8단계: 덧셈 50칸', '덧셈', 50, 120, 95, 2],
  ['9단계: 덧셈 100칸', '덧셈', 100, 180, 95, 4],
  ['10단계: 뺄셈 25칸', '뺄셈', 25, 60, 95, 1],
  ['11단계: 뺄셈 50칸', '뺄셈', 50, 120, 95, 2],
  ['12단계: 뺄셈 100칸', '뺄셈', 100, 180, 95, 4]
];

// 이 날짜부터 푼 25칸·50칸은 포인트에서 뺌 (메뉴에서도 숨김). 전에 받은 포인트는 그대로. 되돌리려면 '9999-12-31'
var H100_BIG_FROM = '2026-12-26';

// 100칸 통과 시간을 200초 → 180초로 바꾼 날. 이 날짜 전에 푼 100칸은 예전 기준(200초)으로 셈 → 이미 받은 포인트는 그대로
var H100_180_FROM = '2026-12-28';
var H100_OLD_TARGET = 200;

// 학급별 100칸 통과 시간 (2027-01-01, 4학년 해반만): [이 날부터, 통과 시간(초)] — 날짜가 되면 저절로 바뀜
//   네 연산의 100칸에만 적용. 여기에 없는 학급, 첫 날짜 전, until 다음 날부터는 '100칸기준' 탭의 시간(180초)
//   포인트는 푼 날의 시간으로, 전교 현황판·내 신호등은 오늘의 시간으로 판정
//   ★ 고칠 때는 config.js의 H100_CLASS_CUTS도 똑같이 고칠 것 (실시간 현황판 과제 보내기·전교 현황판 안내 글이 씀)
var H100_CLASS_CUTS = [
  { grade: '4', cls: '해반', until: '2027-02-28', steps: [
    ['2027-01-01', 175], ['2027-01-10', 170], ['2027-01-20', 165],
    ['2027-01-30', 160], ['2027-02-10', 155], ['2027-02-20', 150]
  ] }
];

/** 그 학급의 그 날짜 100칸 통과 시간(초). 따로 정한 것이 없으면 null */
function hundredClassCut_(grade, classNum, day) {
  var g = String(grade == null ? '' : grade).replace(/[^0-9]/g, ''), c = String(classNum == null ? '' : classNum).trim().replace(/반$/, ''), v = null;
  H100_CLASS_CUTS.forEach(function (r) {
    if (r.grade !== g || r.cls.replace(/반$/, '') !== c || !day || day > r.until) return;
    r.steps.forEach(function (s) { if (day >= s[0]) v = s[1]; });
  });
  return v;
}

/** 오늘 날짜 'yyyy-MM-dd' */
function hundredToday_() { return Utilities.formatDate(new Date(), getTimeZone_(), 'yyyy-MM-dd'); }

/** 단계 기준을 복사해 이 학급의 오늘 통과 시간을 넣음 (화면에 보여 줄 값) */
function hundredStageFor_(st, grade, classNum, day) {
  var x = {};
  Object.keys(st).forEach(function (k) { x[k] = st[k]; });
  x.target = hundredTargetOn_(st, day, grade, classNum);
  return x;
}

/** 그 날짜(와 학급)에 맞는 100칸 통과 시간(초) */
function hundredTargetOn_(st, day, grade, classNum) {
  var cut = st.cells === 100 ? hundredClassCut_(grade, classNum, day) : null;
  if (cut) return cut;
  return st.cells === 100 && day < H100_180_FROM ? Math.max(st.target, H100_OLD_TARGET) : st.target;
}

/** 이 기록이 포인트(통과·기록경신·마스터·오늘의 훈련)에 들어가는지. 1학년은 메뉴에 있는 덧셈·뺄셈 25칸도 들어감 */
function hundredPointOk_(st, grade, day) {
  if (day < H100_BIG_FROM || st.cells === 100) return true;
  return String(grade) === '1' && st.cells === 25 && (st.op === '덧셈' || st.op === '뺄셈');
}

/** 오늘의 훈련 완료에 필요한 계산: 1학년 덧셈·뺄셈, 2학년 곱셈까지, 3~6학년 나눗셈까지 (전교 현황판 작은 불과 같음) */
function hundredOpsOf_(grade) {
  var all = ['덧셈', '뺄셈', '곱셈', '나눗셈'];
  return String(grade) === '1' ? all.slice(0, 2) : String(grade) === '2' ? all.slice(0, 3) : all;
}

function hundredInstall_(ss, report) {
  mpEnsureSheet_(ss, SHEET_H100, HEADERS_H100, null, report);
  mpEnsureSheet_(ss, SHEET_H100_STD, HEADERS_H100_STD,
    H100_STAGES.map(function (s) { return [s[0], s[3], s[4], s[5]]; }), report);
}

/** 단계 기준: 이름 → { no, name, op, cells, target, rate, weight } (100칸기준 탭 값이 있으면 그 값) */
function hundredStages_() {
  var map = {}, list = [];
  H100_STAGES.forEach(function (s) {
    var x = { no: parseInt(s[0], 10), name: s[0], op: s[1], cells: s[2], target: s[3], rate: s[4], weight: s[5] };
    map[s[0]] = x; list.push(x);
  });
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_H100_STD);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
      var x = map[String(r[0]).trim()]; if (!x) return;
      if (Number(r[1]) > 0) x.target = Number(r[1]);
      if (Number(r[2]) > 0) x.rate = Number(r[2]);
      if (Number(r[3]) > 0) x.weight = Number(r[3]);
    });
  }
  return { map: map, list: list };
}

// ------------------------------------------------------------
// 화면에서 부르는 함수 (API.gs의 PUBLIC_ACTIONS에 등록)
// ------------------------------------------------------------

/** 100칸 계산 화면이 시작할 때: 이 단계의 기준과 내 기록 */
function getHundredStatus(grade, classNum, num, level) {
  var st = hundredStages_().map[String(level)];
  if (!st) return { status: 'error', message: '알 수 없는 단계입니다: ' + level };
  var me = hundredForStudent_(grade, classNum, num);
  var s = (me && me.stages[st.name]) || null;
  var today = hundredToday_();
  return { status: 'success', stage: hundredStageFor_(st, grade, classNum, today), mine: s,
    stages: hundredStages_().list.map(function (x) { return hundredStageFor_(x, grade, classNum, today); }) };
}

/** 100칸 계산 결과 저장 — 저장 뒤 이번에 받은 포인트를 돌려줌 */
function submitHundred(data) {
  data = data || {};
  var st = hundredStages_().map[String(data.level)];
  if (!st) return { status: 'error', message: '알 수 없는 단계입니다.' };
  var total = st.cells, correct = Math.max(0, Math.min(total, parseInt(data.correct, 10) || 0));
  var sec = Math.max(1, Math.round(Number(data.seconds) || 0));
  var score = Math.round(correct * 100 / total);
  var wrong = (Array.isArray(data.wrong) ? data.wrong : []).slice(0, 100).map(function (w) { return String(w || '').slice(0, 16); }).join(', ');
  var num = String(data.studentNum || '').trim();
  if (!num || !data.grade || !data.classNum) return { status: 'error', message: '학생 정보가 없습니다.' };

  var savedAt = withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sh = mpEnsureSheet_(ss, SHEET_H100, HEADERS_H100, null, []);
    var last = sh.getLastRow();
    // 같은 결과가 2분 안에 다시 오면(저장 버튼을 여러 번 누름) 한 번만 저장
    if (last > 1) {
      var p = sh.getRange(last, 1, 1, HEADERS_H100.length).getValues()[0];
      if (p[0] instanceof Date && Date.now() - p[0].getTime() < 120000 && String(p[3]).trim() === num &&
          String(p[5]) === st.name && Number(p[8]) === correct && Number(p[10]) === sec) return null;
    }
    var now = new Date();
    sh.getRange(last + 1, 1, 1, HEADERS_H100.length).setValues([[now, data.grade, data.classNum, num, String(data.name || ''),
      st.name, st.op, total, correct, score, sec, wrong]]);
    return now.getTime();
  });

  var out = { status: 'success', score: score, seconds: sec, saved: savedAt !== null, earned: [], stage: hundredStageFor_(st, data.grade, data.classNum, hundredToday_()) };
  try {
    var me = hundredForStudent_(data.grade, data.classNum, num);
    if (me) {
      out.mine = me.stages[st.name] || null;
      if (savedAt) out.earned = me.events.filter(function (e) { return e.t === savedAt; });
    }
  } catch (e) { /* 포인트 계산이 실패해도 저장은 된 것 */ }
  return out;
}

function hundredForStudent_(grade, classNum, num) {
  var o = mpOptions_();
  var res = hundredBuild_({ rows: reportReadSheet_(SHEET_H100), grade: grade, classNum: classNum, onlyNum: String(num).trim(),
    stages: hundredStages_().map, rules: o.rules, from: o.from, dayOf: o.dayOf, dailyCap: o.dailyCap });
  return res[String(num).trim()] || null;
}

// ------------------------------------------------------------
// 아래는 시트·구글 서비스를 쓰지 않는 계산 부분 (그대로 떼어 시험할 수 있음)
// o: { rows, grade, classNum, onlyNum?, stages(map), rules, from, dayOf, dailyCap }
// 돌려줌: { 번호: { name, events: [{t, day, op, level, no, kind, pts}], stages: { 단계: {...} },
//                  counts: { h100reach, h100master }, passDays: { 'yyyy-MM-dd': { t, stages: {단계: true}, ops: {덧셈: true} } } } }
// ------------------------------------------------------------
function hundredBuild_(o) {
  var data = o.rows || [], out = {};
  if (data.length < 2) return out;
  var h = data[0];
  var dIdx = colIdx_(h, '제출일시', 0), gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
  var nIdx = colIdx_(h, '이름', 4), lvIdx = colIdx_(h, '단계', 5), totIdx = colIdx_(h, '칸수', 7), okIdx = colIdx_(h, '정답수', 8);
  var scIdx = colIdx_(h, '점수', 9), secIdx = colIdx_(h, '소요시간(초)', 10);
  var G = normGrade_(o.grade), C = String(o.classNum).trim(), only = o.onlyNum != null ? String(o.onlyNum).trim() : null;
  var from = o.from || '', cap = o.dailyCap || 3, today = o.today || o.dayOf(new Date());   // today: 화면에 보일 지금 통과 시간용
  function base(kind) { return o.rules[kind] ? o.rules[kind].pts : 0; }

  var by = {};
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (normGrade_(r[gIdx]) !== G || String(r[cIdx]).trim() !== C) continue;
    var num = String(r[numIdx]).trim();
    if (!num || num === '0' || (only !== null && num !== only)) continue;
    var lv = String(r[lvIdx]).trim();
    if (!o.stages[lv]) continue;
    var day = o.dayOf(r[dIdx]); if (!day) continue;
    // 포인트_시작일 전 기록은 아예 빼고 새로 시작 (최고기록·처음 3번 기준 기록·마스터도 시작일부터 다시 셈)
    if (from && day < from) continue;
    var t = r[dIdx] instanceof Date ? r[dIdx].getTime() : new Date(r[dIdx]).getTime();
    var total = Number(r[totIdx]) || o.stages[lv].cells;
    var score = r[scIdx] !== '' && r[scIdx] != null ? Number(r[scIdx]) : Math.round((Number(r[okIdx]) || 0) * 100 / total);
    if (!by[num]) by[num] = { name: String(r[nIdx]).trim(), st: {} };
    (by[num].st[lv] = by[num].st[lv] || []).push({ t: t || 0, i: i, day: day, score: score || 0, sec: Number(r[secIdx]) || 0 });
  }

  Object.keys(by).forEach(function (num) {
    var S = by[num], events = [], stages = {}, counts = { h100reach: 0, h100master: 0 }, passDays = {};
    Object.keys(S.st).forEach(function (lv) {
      var st = o.stages[lv];
      var a = S.st[lv].sort(function (p, q) { return p.t - q.t || p.i - q.i; });
      var sum = 0, reached = null, mastered = null, baseAvg = null, recordDays = {}, passCount = {}, passDayList = [];
      var got = 0, best = null, bestScore = 0;
      // flat: true이면 배율을 곱하지 않음 (마스터)
      function give(z, kind, label, flat) {
        var b = base(kind); if (b <= 0) return 0;
        var p = flat ? b : Math.max(1, Math.round(b * st.weight));
        events.push({ t: z.t, day: z.day, op: H100_OP, level: label ? st.name + ' · ' + label : st.name, no: st.no, kind: kind, pts: p });
        return p;
      }
      a.forEach(function (z, k) {
        sum += z.score;
        var ok = z.score >= st.rate;          // 점수 기준(도달정답률) 통과
        var pt = hundredPointOk_(st, G, z.day);   // 2026-12-26부터 25·50칸은 포인트에서 뺌
        var pass = pt && ok && z.sec <= hundredTargetOn_(st, z.day, G, C);  // 점수 + 시간 기준 모두 통과
        if (pass) {
          if (!reached) { reached = z.day; counts.h100reach++; }
          // 통과: 풀 때마다, 같은 단계는 하루 cap(기본 3)번까지
          passCount[z.day] = (passCount[z.day] || 0) + 1;
          if (passCount[z.day] <= cap) got += give(z, '100칸 통과', z.sec + '초');
          // 오늘의 훈련 완료 판정용
          var pd = passDays[z.day] = passDays[z.day] || { t: 0, stages: {}, ops: {} };
          pd.stages[st.name] = true; pd.ops[st.op] = true; pd.t = Math.max(pd.t, z.t);
          // 마스터: 서로 다른 3일에 통과 (단계마다 한 번)
          if (passDayList.indexOf(z.day) === -1) passDayList.push(z.day);
          if (!mastered && passDayList.length >= 3) {
            mastered = z.day; counts.h100master++;
            got += give(z, '100칸 마스터', '서로 다른 3일 통과', true);
          }
        }
        // 기록경신: 처음 3번은 기준 기록 만들기, 그 뒤 점수 기준을 넘고 내 최고기록보다 빠르면 (단계마다 하루 한 번)
        //  — 목표시간 안이 아니어도 줌 (느린 학생도 어제의 나를 넘으면 보상)
        if (pt && ok && k >= H100_BASE_TRIES && best !== null && z.sec < best && !recordDays[z.day]) {
          recordDays[z.day] = true;
          got += give(z, '100칸 기록경신', best + '초 → ' + z.sec + '초');
        }
        // 초기 평균 시간: 처음 3번 (화면 표시용)
        if (k === H100_BASE_TRIES - 1) baseAvg = Math.round(a.slice(0, H100_BASE_TRIES).reduce(function (s2, x) { return s2 + x.sec; }, 0) / H100_BASE_TRIES);
        if (ok && (best === null || z.sec < best)) best = z.sec;
        if (z.score > bestScore) bestScore = z.score;
      });
      stages[lv] = {
        name: st.name, no: st.no, op: st.op, cells: st.cells, target: hundredTargetOn_(st, today, G, C), rate: st.rate, weight: st.weight,
        tries: a.length, avgScore: Math.round(sum / a.length), bestScore: bestScore, bestTime: best,
        lastScore: a[a.length - 1].score, lastTime: a[a.length - 1].sec,
        baseAvg: baseAvg, baseNeed: baseAvg ? 0 : H100_BASE_TRIES - a.length,
        nextFluency: null,   // 유창성 포인트를 없애서 비워 둠 (화면이 이 값을 읽어도 오류 나지 않게 이름은 남김)
        nextRecord: best !== null && a.length >= H100_BASE_TRIES ? { sec: best - 1 } : null,   // 다음 기록경신: 이 초 이하로
        passDays: passDayList.length, mastered: mastered,
        reached: reached, pts: got, recent: a.slice(-8).map(function (z) { return { day: z.day, score: z.score, sec: z.sec }; })
      };
    });
    out[num] = { name: S.name, events: events, stages: stages, counts: counts, passDays: passDays };
  });
  return out;
}