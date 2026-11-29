/**
 * 풀이기록.gs — 🧾 내 풀이 기록 (2026-11-19)
 *
 * 화면: GitHub 저장소 points.html의 '🧾 내 풀이 기록' 칸
 * 하는 일: '종합평가결과' 탭에서 학생 한 명의 진단 기록을 날짜별·단계별로 묶어 돌려줍니다.
 *          한 번 제출한 기록마다 제출 시각, 점수, 걸린 시간, 문항별 O/X를 보여 줍니다.
 *
 *  - getMyAttempts(auth, opt)                            : 로그인한 학생 본인의 기록만 (다른 학생 기록은 받을 수 없음)
 *  - getStudentAttempts(auth, grade, classNum, num, opt) : 선생님 — 교사학급 탭에서 볼 수 있는 반의 학생만
 *  - opt = { from: 'yyyy-MM-dd', to: 'yyyy-MM-dd' } : 찾을 기간. 비우면 오늘 하루. 한 번에 최대 31일
 *    영역·단계 고르기는 화면에서 합니다(받은 기간 안에서 바로 걸러 보여 줌, 서버를 다시 부르지 않음).
 *  - 단계마다 '그날 반 평균'(점수·걸린 시간)을 함께 돌려줍니다
 *      반 평균 = 그날 그 단계를 푼 학생마다 그날 기록의 평균을 먼저 내고, 그 평균들을 다시 평균 (많이 푼 학생에게 치우치지 않게)
 *      0번(담임 테스트 번호)은 빼고, 친구 이름·번호는 돌려주지 않습니다(평균과 인원수만).
 *
 * 빠르게 읽기 (2026-11-19 바꿈): 시트 전체(2만 줄 넘음)를 읽지 않고
 *   ① '제출일시' 한 열만 읽어 찾는 기간의 줄 위치를 찾고 ② 그 줄들만 읽습니다.
 *
 * 시트에는 문제와 학생이 쓴 답이 저장되지 않으므로, 문항별로는 O/X만 보여 줍니다.
 * 필요한 다른 파일: 보고서.gs(reportVerify_·reportScopeOf_·reportAllowed_·reportGuard_·reportErr_·parseLevel_),
 *                   계정.gs(findStudentByEmail_), 기록.gs(colIdx_·normGrade_), 설정.gs(getConfig·getTimeZone_)
 * 등록: API.gs의 OPTIONAL_ACTIONS에 'getMyAttempts', 'getStudentAttempts' 두 이름이 들어 있어야 합니다.
 */

var ATT_MAX_DAYS = 31;

/** 로그인한 학생 본인의 풀이 기록. 학생명부에 없는 선생님 계정이면 role: 'teacher'만 돌려줌 */
function getMyAttempts(auth, opt) {
  return reportGuard_(function () {
    var email = reportVerify_(auth && auth.idToken);
    var domain = String(getConfig()['학교도메인'] || '').trim().toLowerCase().replace(/^@/, '');
    var st = (!domain || email.slice(-(domain.length + 1)) === '@' + domain) ? findStudentByEmail_(email) : null;
    if (!st) return { status: 'success', role: 'teacher', days: [] };
    var out = attemptsFor_(st.grade, st.classNum, st.num, opt);
    out.status = 'success'; out.role = 'student'; out.name = st.name;
    return out;
  });
}

/** 선생님: 학생 한 명의 풀이 기록 */
function getStudentAttempts(auth, grade, classNum, num, opt) {
  return reportGuard_(function () {
    var scope = reportScopeOf_(reportVerify_(auth && auth.idToken));
    if (!reportAllowed_(scope, grade, classNum)) throw reportErr_('이 학급의 기록을 볼 권한이 없습니다.');
    var out = attemptsFor_(grade, classNum, num, opt);
    out.status = 'success';
    return out;
  });
}

function attemptsFor_(grade, classNum, num, opt) {
  var tz = getTimeZone_();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var r = attemptsRange_(opt && opt.from, opt && opt.to, today);
  var out = buildAttempts_({ results: attemptsReadRange_(r.from, r.to, tz), grade: grade, classNum: classNum, num: num,
    from: r.from, to: r.to, tz: tz });
  out.from = r.from; out.to = r.to; out.clamped = r.clamped; out.today = today;
  return out;
}

/** 찾을 기간 정리: 비우면 오늘, 앞뒤가 바뀌면 바로잡고, 31일이 넘으면 끝 날짜부터 31일로 줄임 */
function attemptsRange_(from, to, today) {
  function ok(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : ''; }
  to = ok(to) || today; from = ok(from) || to;
  if (from > to) { var x = from; from = to; to = x; }
  var min = new Date(to + 'T12:00:00Z'); min.setUTCDate(min.getUTCDate() - (ATT_MAX_DAYS - 1));
  var minDay = min.toISOString().slice(0, 10), clamped = false;
  if (from < minDay) { from = minDay; clamped = true; }
  return { from: from, to: to, clamped: clamped };
}

/**
 * 종합평가결과 탭에서 기간 안의 줄만 읽기 → [머리글, 줄, 줄, …]
 * ① 제출일시 열만 읽어 기간 안 줄의 처음·끝 위치를 찾음 ② 그 사이 줄만 읽음 (기간 밖 줄은 buildAttempts_가 다시 거름)
 */
function attemptsReadRange_(from, to, tz) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
  if (!sh || sh.getLastRow() < 2) return [];
  var last = sh.getLastRow(), lastCol = sh.getLastColumn();
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var dIdx = colIdx_(head, '제출일시', 0);
  var t0 = Utilities.parseDate(from + ' 00:00:00', tz, 'yyyy-MM-dd HH:mm:ss').getTime();
  var t1 = Utilities.parseDate(to + ' 23:59:59', tz, 'yyyy-MM-dd HH:mm:ss').getTime() + 999;
  var col = sh.getRange(2, dIdx + 1, last - 1, 1).getValues();
  var lo = -1, hi = -1;
  for (var i = 0; i < col.length; i++) {
    var d = attemptsDate_(col[i][0]);
    if (!d) continue;
    var t = d.getTime();
    if (t >= t0 && t <= t1) { if (lo < 0) lo = i; hi = i; }
  }
  if (lo < 0) return [head];
  return [head].concat(sh.getRange(lo + 2, 1, hi - lo + 1, lastCol).getValues());
}

// ------------------------------------------------------------
// 아래는 시트를 쓰지 않는 계산 부분 (그대로 떼어 시험할 수 있음)
// o: { results, grade, classNum, num, from, to, tz }
// 돌려줌: { total, options: [ {op, levels:[{level,no,code}]} ],
//          days: [ { day, count, levels: [ { op, level, no, code, name, cls, tries: [ {time, score, sec, timeText, qs, method} ] } ] } ] }
// ------------------------------------------------------------
function buildAttempts_(o) {
  var data = o.results || [];
  var out = { grade: normGrade_(o.grade), classNum: String(o.classNum).trim(), num: String(o.num).trim(),
    total: 0, days: [], options: [] };
  if (data.length < 2) return out;
  var h = data[0];
  var dIdx = colIdx_(h, '제출일시', 0), gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
  var opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6), scIdx = colIdx_(h, '점수', 7);
  var ttIdx = colIdx_(h, '소요시간(텍스트)', 8), tsIdx = colIdx_(h, '소요시간(초)', 9), q1 = colIdx_(h, 'Q1', 10);
  var mIdx = h.indexOf('풀이방법');
  var qEnd = mIdx > q1 ? mIdx : Math.min(h.length, q1 + 10);   // Q1부터 풀이방법 칸 앞까지 (머리글이 Q5까지만 있어도 Q10까지 읽음)
  var G = out.grade, C = out.classNum, N = out.num;
  var from = o.from || '', to = o.to || '9999';

  var list = [], cls = {};   // cls: '날짜|영역|단계' → { 번호: { s: [점수], t: [초] } }
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (String(r[cIdx]).trim() !== C || normGrade_(r[gIdx]) !== G) continue;
    var rn = String(r[numIdx]).trim();
    if (!rn) continue;
    var when = attemptsDate_(r[dIdx]);
    if (!when) continue;
    var day = Utilities.formatDate(when, o.tz, 'yyyy-MM-dd');
    if (day < from || day > to) continue;
    var op = String(r[opIdx]).trim(), lv = String(r[lvIdx]).trim();
    if (rn !== N) {   // 같은 반 친구 기록: 반 평균에만 씀
      if (rn === '0') continue;
      var ck = day + '|' + op + '|' + lv;
      var cs = (cls[ck] = cls[ck] || {}), cn = (cs[rn] = cs[rn] || { s: [], t: [] });
      cn.s.push(Number(r[scIdx]) || 0); cn.t.push(Number(r[tsIdx]) || 0);
      continue;
    }
    var qs = [];
    for (var q = q1; q < qEnd; q++) {
      var v = String(r[q] == null ? '' : r[q]).trim().toUpperCase();
      qs.push(v === 'O' || v === 'X' ? v : '');
    }
    while (qs.length && !qs[qs.length - 1]) qs.pop();
    var sec = Number(r[tsIdx]) || 0;
    list.push({ t: when.getTime(), i: i, day: day, time: Utilities.formatDate(when, o.tz, 'HH:mm'),
      op: op, level: lv, score: Number(r[scIdx]) || 0,
      sec: sec, timeText: attemptsTimeText_(r[ttIdx], sec), qs: qs,
      method: mIdx === -1 ? '' : String(r[mIdx] == null ? '' : r[mIdx]).trim() });
  }
  if (!list.length) return out;
  list.sort(function (a, b) { return a.t - b.t || a.i - b.i; });

  // 영역·단계 고르기 목록 (이 기간에 내가 푼 것만)
  var opt = {};
  list.forEach(function (a) {
    var x = (opt[a.op] = opt[a.op] || {});
    if (!x[a.level]) { var p = parseLevel_(a.level); x[a.level] = { level: a.level, no: p.no, code: p.code }; }
  });
  out.options = Object.keys(opt).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (op) {
    return { op: op, levels: Object.keys(opt[op]).map(function (k) { return opt[op][k]; }).sort(function (a, b) { return a.no - b.no; }) };
  });

  // 날짜별로 묶음 (최근 날짜가 위)
  var byDay = {}, order = [];
  list.forEach(function (a) { if (!byDay[a.day]) { byDay[a.day] = []; order.push(a.day); } byDay[a.day].push(a); });
  order.reverse();
  out.total = list.length;
  out.days = order.map(function (day) {
    var levels = [], idx = {};
    byDay[day].forEach(function (a) {   // 그날 처음 푼 순서대로 단계를 늘어놓음
      var key = a.op + '|' + a.level;
      if (idx[key] == null) {
        var p = parseLevel_(a.level), c = a.level.indexOf(':');
        idx[key] = levels.length;
        levels.push({ op: a.op, level: a.level, no: p.no, code: p.code, name: c === -1 ? '' : a.level.slice(c + 1).trim(), tries: [],
          cls: attemptsClassAvg_(cls[day + '|' + key], byDay[day].filter(function (x) { return x.op + '|' + x.level === key; })) });
      }
      levels[idx[key]].tries.push({ time: a.time, score: a.score, sec: a.sec, timeText: a.timeText, qs: a.qs, method: a.method });
    });
    return { day: day, count: byDay[day].length, levels: levels };
  });
  return out;
}

/**
 * 그날 그 단계의 반 평균 { n(학생 수), score, sec } — 나의 그날 기록(mineList)도 한 사람으로 넣음
 * 학생마다 그날 기록의 평균을 먼저 내고 다시 평균. 나 말고 푼 친구가 없으면 null
 */
function attemptsClassAvg_(friends, mineList) {
  if (!friends || !Object.keys(friends).length) return null;
  function avg(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }
  var s = [], t = [];
  Object.keys(friends).forEach(function (n) { s.push(avg(friends[n].s)); t.push(avg(friends[n].t)); });
  if (mineList && mineList.length) {
    s.push(avg(mineList.map(function (x) { return x.score; }))); t.push(avg(mineList.map(function (x) { return x.sec; })));
  }
  return { n: s.length, score: Math.round(avg(s)), sec: Math.round(avg(t)) };
}

/** 제출일시 칸 읽기: 날짜 값, 또는 '2026. 11. 19 오후 2:19:53' 같은 글자 */
function attemptsDate_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v || '').trim();
  if (!s) return null;
  var m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*?(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    var hh = parseInt(m[5], 10);
    if (m[4] === '오후' && hh < 12) hh += 12;
    if (m[4] === '오전' && hh === 12) hh = 0;
    // 시트 시간대(설정 시트 시간대)와 같은 Asia/Seoul로 보고 만듦
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], hh - 9, +m[6], +(m[7] || 0)));
  }
  var t = new Date(s);
  return isNaN(t.getTime()) ? null : t;
}

/** 소요시간 글자: 시트의 '2:29'를 쓰고, 날짜·시각 값으로 바뀌어 있으면 초로 다시 만듦 */
function attemptsTimeText_(v, sec) {
  var s = v instanceof Date ? '' : String(v == null ? '' : v).trim();
  if (/^\d+:\d{2}$/.test(s)) return s;
  return sec ? Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2) : '';
}
