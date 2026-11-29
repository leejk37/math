/**
 * 보고서유창성.gs — 진단분석보고서의 '구구단'·'100칸 계산' 부분 (선생님 전용, 2026-11-13)
 *
 * 화면: GitHub 저장소 report.html — 영역에서 '구구단' 또는 '100칸 계산'을 고르면 이 파일의 getFluencyReport를 부릅니다.
 * 흐름: 진단(학급 요약) → 분석(어디서 막히나) → 처방(학생별)
 *
 * 평균 원칙: 언제나 '단계별'로만 냅니다. 학생마다 한 값(첫 기록·최근 기록)을 먼저 정한 뒤 그 값들을 평균합니다.
 *   - 구구단 단계: 문항 수와 고른 단이 같은 기록끼리 (학생기록.gs의 srGuguKey_·srGuguLabel_)
 *   - 100칸 단계: 1~12단계 (곱셈·나눗셈·덧셈·뺄셈 × 25·50·100칸)
 * 통과 기준은 포인트와 같습니다.
 *   - 구구단: 정답률 95% 이상 + 3초 안 정답 90% 이상 (학생기록.gs의 GUGU_PASS_*)
 *   - 100칸: 백칸.gs의 단계별 기준 (fluHundredRule_)
 *   - 마스터: 한 단계를 서로 다른 3일에 통과
 * 0번(담임이 학생 입장에서 시험해 보는 번호)은 빼고 계산합니다.
 *
 * 연결: API.gs의 OPTIONAL_ACTIONS 목록에 'getFluencyReport'를 넣어야 화면에서 부를 수 있습니다.
 * 필요한 다른 파일: 보고서.gs(reportGuard_·reportVerify_·reportScopeOf_·reportAllowed_·reportErr_·reportReadSheet_),
 *   기록.gs(getStudentList·normGrade_), 설정.gs(getConfig·getTimeZone_),
 *   학생기록.gs(srGuguDans_·srGuguKey_·srGuguLabel_·GUGU_PASS_*), 구구단문항.gs(guguTargetsCore_·gtErrorType_)
 */

var FLU_GUGU_SHEET = '구구단';
var FLU_GUGU_ITEMS = '구구단문항';
var FLU_H100_SHEET = '100칸계산';
var FLU_MASTER_DAYS = 3;
var FLU_H100_STAGES = [
  '1단계: 곱셈 25칸', '2단계: 곱셈 50칸', '3단계: 곱셈 100칸',
  '4단계: 나눗셈 25칸', '5단계: 나눗셈 50칸', '6단계: 나눗셈 100칸',
  '7단계: 덧셈 25칸', '8단계: 덧셈 50칸', '9단계: 덧셈 100칸',
  '10단계: 뺄셈 25칸', '11단계: 뺄셈 50칸', '12단계: 뺄셈 100칸'
];

/** 화면에서 부르는 함수: req = { grade, classNum, kind: '구구단'|'100칸 계산', from, to } */
function getFluencyReport(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var email = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(email);
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급의 보고서를 볼 권한이 없습니다.');
    var cfg = getConfig(), tz = getTimeZone_();
    var list = getStudentList();
    var roster = (list[normGrade_(req.grade)] || {})[String(req.classNum).trim()] || {};
    var o = {
      roster: roster, grade: req.grade, classNum: req.classNum, from: req.from || '', to: req.to || '',
      dayOf: function (d) {
        var t = d instanceof Date ? d : new Date(d);
        return isNaN(t.getTime()) ? '' : Utilities.formatDate(t, tz, 'yyyy-MM-dd');
      }
    };
    var out;
    if (req.kind === '구구단') {
      o.rows = reportReadSheet_(FLU_GUGU_SHEET);
      o.items = reportReadSheet_(FLU_GUGU_ITEMS);
      out = fluGugu_(o);
    } else if (req.kind === '100칸 계산') {
      o.rows = reportReadSheet_(FLU_H100_SHEET);
      o.rule = fluHundredRule_;
      out = fluHundred_(o);
    } else {
      throw reportErr_('알 수 없는 보고서 종류입니다: ' + req.kind);
    }
    out.status = 'success';
    out.meta = { email: email, schoolName: cfg['학교명'] || '', schoolYear: cfg['학년도'] || '',
      made: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') };
    return out;
  });
}

/**
 * 100칸 단계별 통과 기준 { minScore, maxSec } — 백칸.gs의 기준을 읽어 씀
 * (백칸.gs의 hundredStages_가 단계마다 기준을 돌려줌. 읽지 못하면 null → 보고서에 '기준 없음'으로 표시)
 */
function fluHundredRule_(stageName) {
  return null; // 백칸.gs 확인 뒤 채움
}

// ------------------------------------------------------------
// 아래는 시트·구글 서비스를 쓰지 않는 계산 (그대로 떼어 시험할 수 있음)
// ------------------------------------------------------------

function fluCol_(h, names, fb) {
  for (var i = 0; i < names.length; i++) { var k = h.indexOf(names[i]); if (k !== -1) return k; }
  return fb;
}
function fluAvg_(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
function fluR_(v, k) { if (v == null) return null; var p = Math.pow(10, k || 0); return Math.round(v * p) / p; }
function fluByNum_(a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || String(a).localeCompare(String(b)); }
function fluTime_(v) { var t = v instanceof Date ? v.getTime() : new Date(v).getTime(); return isNaN(t) ? 0 : t; }

/** 공통: 기간·학급으로 거른 줄을 학생별·단계별로 묶음 */
function fluGroup_(o, rows, pick) {
  var G = normGrade_(o.grade), C = String(o.classNum).trim(), by = {}, names = {}, days = [];
  if (!rows || rows.length < 2) return { by: by, names: names, days: days };
  var h = rows[0].map(String);
  var cAt = fluCol_(h, ['제출일시'], 0), cG = fluCol_(h, ['학년'], 1), cC = fluCol_(h, ['반'], 2), cN = fluCol_(h, ['번호'], 3), cName = fluCol_(h, ['이름'], 4);
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (normGrade_(r[cG]) !== G || String(r[cC]).trim() !== C) continue;
    var num = String(r[cN]).trim();
    if (!num || num === '0') continue;
    var day = o.dayOf(r[cAt]);
    if (!day || (o.from && day < o.from) || (o.to && day > o.to)) continue;
    var rec = pick(r, h);
    if (!rec) continue;
    rec.t = fluTime_(r[cAt]); rec.day = day; rec.i = i;
    if (!names[num]) names[num] = String(r[cName] || '').trim();
    var st = by[num] = by[num] || {};
    (st[rec.stage] = st[rec.stage] || []).push(rec);
    days.push(day);
  }
  Object.keys(by).forEach(function (n) {
    Object.keys(by[n]).forEach(function (s) { by[n][s].sort(function (a, b) { return a.t - b.t || a.i - b.i; }); });
  });
  days.sort();
  return { by: by, names: names, days: days };
}

/** 학생 한 명의 한 단계 기록 요약 */
function fluStu_(a, timeKey, minScore) {
  var f = a[0], l = a[a.length - 1], passDays = [], mastered = null;
  a.forEach(function (z) {
    if (z.pass && passDays.indexOf(z.day) < 0) {
      passDays.push(z.day);
      if (!mastered && passDays.length >= FLU_MASTER_DAYS) mastered = z.day;
    }
  });
  var okTimes = a.filter(function (z) { return z[timeKey] != null && z.score >= (minScore || 0); }).map(function (z) { return z[timeKey]; });
  return {
    tries: a.length, first: f, latest: l, passes: a.filter(function (z) { return z.pass; }).length,
    passDays: passDays.length, mastered: mastered,
    bestScore: Math.max.apply(null, a.map(function (z) { return z.score; })),
    bestTime: okTimes.length ? Math.min.apply(null, okTimes) : null,
    status: mastered ? 'master' : passDays.length ? 'pass' : 'practice'
  };
}

/** 학급 한 단계 요약: 학생마다 첫·최근 값 하나씩 → 평균 */
function fluStageSum_(stage, perStu, timeKey, rosterNums) {
  var nums = Object.keys(perStu).sort(fluByNum_);
  var fs = [], ls = [], ft = [], lt = [], gain = [];
  var cnt = { master: [], pass: [], practice: [] };
  nums.forEach(function (n) {
    var s = perStu[n];
    fs.push(s.first.score); ls.push(s.latest.score);
    if (s.first[timeKey] != null) ft.push(s.first[timeKey]);
    if (s.latest[timeKey] != null) lt.push(s.latest[timeKey]);
    if (s.tries >= 2 && s.first[timeKey] != null && s.bestTime != null) gain.push(s.first[timeKey] - s.bestTime);
    cnt[s.status].push(n);
  });
  return {
    stage: stage, tested: nums.length, enrolled: rosterNums.length,
    notTested: rosterNums.filter(function (n) { return !perStu[n]; }),
    firstScore: fluR_(fluAvg_(fs)), latestScore: fluR_(fluAvg_(ls)),
    firstTime: fluR_(fluAvg_(ft), 1), latestTime: fluR_(fluAvg_(lt), 1),
    timeGain: gain.length ? fluR_(fluAvg_(gain), 1) : null, gainN: gain.length,
    master: cnt.master, pass: cnt.pass, practice: cnt.practice,
    tries: nums.reduce(function (s, n) { return s + perStu[n].tries; }, 0)
  };
}

// ------------------------------------------------------------
// 구구단
// ------------------------------------------------------------
function fluGugu_(o) {
  var roster = o.roster || {}, rosterNums = Object.keys(roster).filter(function (n) { return n !== '0'; }).sort(fluByNum_);
  var g = fluGroup_(o, o.rows, function (r, h) {
    var q = Number(r[fluCol_(h, ['문항수'], 5)]) || 0;
    var dans = srGuguDans_(r[fluCol_(h, ['단별결과'], 12)]);
    var key = srGuguKey_(q, dans);
    if (!key) return null; // '틀린 문항만 다시'·중간에 그만둔 기록은 단계 통계에서 뺌
    var score = Number(r[fluCol_(h, ['점수'], 7)]) || 0, thr = Number(r[fluCol_(h, ['기준(초)'], 8)]) || 99;
    var fast = Number(r[fluCol_(h, ['기준안정답'], 9)]) || 0, medV = r[fluCol_(h, ['중앙값(초)'], 10)];
    var med = medV === '' || medV == null ? null : Number(medV);
    return { stage: srGuguLabel_(q, dans, key), q: q, score: score, med: med,
      sec: Number(r[fluCol_(h, ['소요시간(초)'], 11)]) || 0,
      pass: score >= GUGU_PASS_SCORE && thr <= GUGU_PASS_SEC && fast * 100 >= GUGU_PASS_FAST * q,
      wrong: String(r[fluCol_(h, ['틀린문항'], 13)] || '') };
  });

  // 단계 목록: 2~9단 20·40·72문항을 먼저, 그 밖(일부 단)은 뒤에
  var stageSet = {};
  Object.keys(g.by).forEach(function (n) { Object.keys(g.by[n]).forEach(function (s) { stageSet[s] = (g.by[n][s][0] || {}).q || 0; }); });
  var stages = Object.keys(stageSet).sort(function (a, b) {
    var aa = a.indexOf('2~9단') === 0 ? 0 : 1, bb = b.indexOf('2~9단') === 0 ? 0 : 1;
    return aa - bb || stageSet[a] - stageSet[b] || a.localeCompare(b, 'ko');
  });

  var perStage = {}, stu = {};
  stages.forEach(function (s) {
    var ps = {};
    Object.keys(g.by).forEach(function (n) { if (g.by[n][s]) ps[n] = fluStu_(g.by[n][s], 'med', GUGU_PASS_SCORE); });
    perStage[s] = ps;
    Object.keys(ps).forEach(function (n) { (stu[n] = stu[n] || {})[s] = ps[n]; });
  });
  var stageOut = stages.map(function (s) { return fluStageSum_(s, perStage[s], 'med', rosterNums); });

  // 문항 분석 ('구구단문항' 탭)
  var fact = {}, itemRows = {}, itemDays = [];
  var it = o.items || [];
  if (it.length > 1) {
    var h = it[0].map(String), G = normGrade_(o.grade), C = String(o.classNum).trim();
    var c = function (n) { return h.indexOf(n); };
    var cAt = c('제출일시'), cId = c('응시ID'), cG = c('학년'), cC = c('반'), cN = c('번호'), cA = c('a'), cB = c('b'),
      cRes = c('결과'), cRt = c('반응시간(초)'), cThr = c('기준(초)'), cSaid = c('학생답');
    for (var i = 1; i < it.length; i++) {
      var r = it[i];
      if (normGrade_(r[cG]) !== G || String(r[cC]).trim() !== C) continue;
      var num = String(r[cN]).trim();
      if (!num || num === '0') continue;
      var day = o.dayOf(r[cAt]);
      if (!day || (o.from && day < o.from) || (o.to && day > o.to)) continue;
      var a = Number(r[cA]), b = Number(r[cB]), res = String(r[cRes]), rt = Number(r[cRt]) || 0;
      var said = r[cSaid] === '' || r[cSaid] == null ? null : Number(r[cSaid]);
      var k = a + 'x' + b, f = fact[k] = fact[k] || { a: a, b: b, n: 0, wrong: 0, none: 0, okRt: [], said: {}, who: {} };
      f.n++;
      if (res === '정답') f.okRt.push(rt);
      else { if (res === '무응답') f.none++; else f.wrong++; f.who[num] = true; if (said !== null) f.said[said] = (f.said[said] || 0) + 1; }
      (itemRows[num] = itemRows[num] || []).push({ at: fluTime_(r[cAt]), day: day, id: String(r[cId]), a: a, b: b, res: res,
        rt: rt, thr: Number(r[cThr]) || 3, said: said });
      itemDays.push(day);
    }
  }
  var facts = Object.keys(fact).map(function (k) {
    var f = fact[k], top = Object.keys(f.said).map(function (v) { return { v: Number(v), n: f.said[v] }; })
      .sort(function (x, y) { return y.n - x.n; }).slice(0, 2);
    return { a: f.a, b: f.b, ans: f.a * f.b, n: f.n, wrongRate: Math.round((f.wrong + f.none) * 100 / f.n),
      avgRt: f.okRt.length ? fluR_(fluAvg_(f.okRt), 1) : null, students: Object.keys(f.who).length,
      topWrong: top.map(function (x) { return { v: x.v, n: x.n, type: gtErrorType_(f.a, f.b, x.v) }; }) };
  });
  var hot = facts.filter(function (f) { return f.n >= 3 && f.wrongRate >= 20; })
    .sort(function (x, y) { return y.wrongRate - x.wrongRate || y.students - x.students; }).slice(0, 10);
  var slow = facts.filter(function (f) { return f.avgRt != null && f.n >= 3; })
    .sort(function (x, y) { return y.avgRt - x.avgRt; }).slice(0, 10);

  // 학생별 처방
  var allNums = rosterNums.slice();
  Object.keys(stu).concat(Object.keys(itemRows)).forEach(function (n) { if (allNums.indexOf(n) === -1) allNums.push(n); });
  allNums.sort(fluByNum_);
  var students = allNums.map(function (n) {
    var st = stu[n] || {};
    var lv = stages.filter(function (s) { return st[s]; }).map(function (s) {
      var x = st[s];
      return { stage: s, tries: x.tries, firstScore: x.first.score, latestScore: x.latest.score, firstMed: x.first.med,
        latestMed: x.latest.med, bestMed: x.bestTime, passDays: x.passDays, status: x.status, lastWrong: x.latest.wrong };
    });
    var tg = itemRows[n] ? guguTargetsCore_(itemRows[n], { maxAttempts: 10, gradDays: 2, pick: 3 }) : null;
    var advice, kind;
    if (!lv.length && !tg) { kind = 'none'; advice = '이 기간에 구구단 기록이 없습니다. 2~9단 72문항으로 먼저 진단해 주세요.'; }
    else if (tg && tg.list.some(function (t) { return t.kind === '잘못 외움' || t.kind === '아직 모름'; })) {
      kind = 'relearn';
      advice = '다시 외우기: ' + tg.list.filter(function (t) { return t.kind !== '느림'; }).map(function (t) { return t.a + '×' + t.b; }).join(', ') +
        ' — 표적 문항 연습으로 서로 다른 2일에 빠르게 맞힐 때까지';
    } else if (tg && tg.list.length) {
      kind = 'speed'; advice = '빠르기 연습: ' + tg.list.map(function (t) { return t.a + '×' + t.b; }).join(', ') + ' — 정확하지만 3초를 넘김';
    } else {
      var latest = lv[lv.length - 1];
      if (latest && latest.latestScore < GUGU_PASS_SCORE) { kind = 'relearn'; advice = '다시 외우기: 최근 틀린 문항 ' + (latest.lastWrong || '') ; }
      else if (latest && latest.status === 'practice') { kind = 'speed'; advice = '정확도는 좋음 — 3초 안에 답하는 연습으로 통과 기준(3초 안 정답 90%)을 넘기기'; }
      else { kind = 'keep'; advice = '유지 — ' + (lv.some(function (x) { return x.stage === '2~9단 72문항' && x.status !== 'practice'; }) ? '하루 한 번 72문항으로 속도 유지' : '다음 단계(40·72문항)에 도전'); }
    }
    return { num: n, name: roster[n] || g.names[n] || '', inRoster: !!roster[n], stages: lv, targets: tg ? tg.list : [],
      targetMore: tg ? tg.more : 0, kind: kind, advice: advice };
  });

  var days = g.days.concat(itemDays).sort();
  return {
    kind: '구구단',
    scope: { grade: normGrade_(o.grade), classNum: String(o.classNum).trim(), from: o.from, to: o.to,
      firstDay: days[0] || '', lastDay: days[days.length - 1] || '',
      pass: { score: GUGU_PASS_SCORE, sec: GUGU_PASS_SEC, fast: GUGU_PASS_FAST }, masterDays: FLU_MASTER_DAYS },
    summary: { enrolled: rosterNums.length, tested: students.filter(function (s) { return s.stages.length || s.targets.length; }).length,
      attempts: stageOut.reduce(function (s, x) { return s + x.tries; }, 0), itemRows: Object.keys(itemRows).reduce(function (s, n) { return s + itemRows[n].length; }, 0),
      relearn: students.filter(function (s) { return s.kind === 'relearn'; }).length,
      speed: students.filter(function (s) { return s.kind === 'speed'; }).length },
    stages: stageOut, facts: facts, hot: hot, slow: slow, students: students
  };
}

// ------------------------------------------------------------
// 100칸 계산
// ------------------------------------------------------------
function fluHundred_(o) {
  var roster = o.roster || {}, rosterNums = Object.keys(roster).filter(function (n) { return n !== '0'; }).sort(fluByNum_);
  var ruleOf = o.rule || function () { return null; };
  var g = fluGroup_(o, o.rows, function (r, h) {
    var stage = String(r[fluCol_(h, ['단계'], 5)]).trim();
    if (FLU_H100_STAGES.indexOf(stage) === -1) return null;
    var score = Number(r[fluCol_(h, ['점수'], 9)]) || 0, sec = Number(r[fluCol_(h, ['소요시간(초)'], 10)]) || 0;
    var rule = ruleOf(stage);
    var wc = -1;
    for (var k = 0; k < h.length; k++) if (h[k].indexOf('틀린') !== -1) { wc = k; break; }
    return { stage: stage, score: score, sec: sec, pass: !!rule && score >= rule.minScore && sec <= rule.maxSec,
      wrong: wc === -1 ? '' : String(r[wc] || '') };
  });

  var perStage = {}, stu = {};
  FLU_H100_STAGES.forEach(function (s) {
    var ps = {};
    Object.keys(g.by).forEach(function (n) { if (g.by[n][s]) ps[n] = fluStu_(g.by[n][s], 'sec', (ruleOf(s) || { minScore: 90 }).minScore); });
    perStage[s] = ps;
    Object.keys(ps).forEach(function (n) { (stu[n] = stu[n] || {})[s] = ps[n]; });
  });
  var stageOut = FLU_H100_STAGES.map(function (s, i) {
    var x = fluStageSum_(s, perStage[s], 'sec', rosterNums);
    x.no = i + 1; x.rule = ruleOf(s);
    // 자주 틀린 셈 (예: '7×8=54' → 셈 '7×8', 오답 '54')
    var cnt = {};
    Object.keys(g.by).forEach(function (n) {
      (g.by[n][s] || []).forEach(function (z) {
        String(z.wrong || '').split(/[,·]\s*/).forEach(function (w) {
          w = w.trim(); if (!w) return;
          var p = w.split('='), key = p[0].trim();
          if (!cnt[key]) cnt[key] = { expr: key, n: 0, who: {}, vals: {} };
          cnt[key].n++; cnt[key].who[n] = true;
          var v = (p[1] || '').trim(); if (v) cnt[key].vals[v] = (cnt[key].vals[v] || 0) + 1;
        });
      });
    });
    x.hotWrong = Object.keys(cnt).map(function (k) {
      var c = cnt[k], top = Object.keys(c.vals).sort(function (a, b) { return c.vals[b] - c.vals[a]; })[0];
      return { expr: c.expr, n: c.n, students: Object.keys(c.who).length, top: top || '' };
    }).sort(function (a, b) { return b.students - a.students || b.n - a.n; }).slice(0, 5);
    return x;
  });

  var allNums = rosterNums.slice();
  Object.keys(stu).forEach(function (n) { if (allNums.indexOf(n) === -1) allNums.push(n); });
  allNums.sort(fluByNum_);
  var students = allNums.map(function (n) {
    var st = stu[n] || {};
    var cells = FLU_H100_STAGES.map(function (s) {
      var x = st[s];
      return x ? { stage: s, tries: x.tries, bestScore: x.bestScore, bestSec: x.bestTime, latestScore: x.latest.score,
        latestSec: x.latest.sec, firstSec: x.first.sec, passDays: x.passDays, status: x.status } : null;
    });
    // 다음 단계: 연산마다 25→50→100칸 순서. 통과하지 못한 첫 단계를 이어서, 연습 중인 단계가 있으면 그것부터
    var next = null;
    for (var i = 0; i < cells.length && !next; i++) if (cells[i] && cells[i].status === 'practice') next = FLU_H100_STAGES[i];
    for (var j = 0; j < cells.length && !next; j++) if (!cells[j]) next = FLU_H100_STAGES[j];
    var done = cells.filter(Boolean).length, masters = cells.filter(function (c) { return c && c.status === 'master'; }).length;
    var advice = !done ? '이 기간에 100칸 계산 기록이 없습니다. 1단계(곱셈 25칸)부터 시작해 주세요.'
      : next ? '다음: ' + next + (cells[FLU_H100_STAGES.indexOf(next)] ? ' (통과할 때까지 연습)' : ' (아직 안 함)')
      : '12단계를 모두 통과했습니다. 마스터하지 못한 단계를 서로 다른 날 다시 통과하기';
    return { num: n, name: roster[n] || g.names[n] || '', inRoster: !!roster[n], cells: cells, done: done, masters: masters,
      next: next, advice: advice };
  });

  return {
    kind: '100칸 계산',
    scope: { grade: normGrade_(o.grade), classNum: String(o.classNum).trim(), from: o.from, to: o.to,
      firstDay: g.days[0] || '', lastDay: g.days[g.days.length - 1] || '', masterDays: FLU_MASTER_DAYS,
      hasRule: stageOut.some(function (x) { return !!x.rule; }) },
    summary: { enrolled: rosterNums.length, tested: students.filter(function (s) { return s.done; }).length,
      attempts: stageOut.reduce(function (s, x) { return s + x.tries; }, 0) },
    stages: stageOut, students: students
  };
}