/**
 * 기록.gs
 * 기존 Code.gs의 기능을 그대로 옮긴 파일입니다. (화면 생성 코드는 빠지고, 시트 읽기·쓰기만 남음)
 * 바뀐 점: SpreadsheetApp.getActive() 사용, 시트 이름 상수 사용, 저장 시 잠금(LockService), 시간대는 설정 시트에서 읽음
 * 2026-11-24: deleteSpecificRecords가 100칸 계산·구구단이면 기록삭제.gs의 deleteFluencyRecords_로 넘김 (포인트는 그대로)
 */

function colIdx_(header, name, fallback) {
  var i = header.indexOf(name);
  return i !== -1 ? i : fallback;
}

function normGrade_(v) {
  return String(v).replace('학년', '').trim();
}

// ------------------------------------------------------------
// 학생 명단: { 학년: { 반: { 번호: 이름 } } }
// ------------------------------------------------------------
function getStudentList() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_STUDENTS);
  if (!sheet || sheet.getLastRow() < 2) return {};

  var data = sheet.getDataRange().getValues();
  var h = data[0];
  var gIdx = colIdx_(h, '학년', 0), cIdx = colIdx_(h, '반', 1), nIdx = colIdx_(h, '번호', 2), nameIdx = colIdx_(h, '이름', 3);
  var typeIdx = h.indexOf('구분');

  var studentData = {};
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (typeIdx !== -1 && String(row[typeIdx]).trim() === '교사') continue;
    var grade = normGrade_(row[gIdx]);
    var classNum = String(row[cIdx]).trim();
    var num = String(row[nIdx]).trim();
    var name = String(row[nameIdx]).trim();
    if (!grade || !classNum || !num || !name) continue;
    if (!studentData[grade]) studentData[grade] = {};
    if (!studentData[grade][classNum]) studentData[grade][classNum] = {};
    studentData[grade][classNum][num] = name;
  }
  return studentData;
}

// ------------------------------------------------------------
// 진단 결과 저장
// ------------------------------------------------------------
var METHOD_HEADER = '풀이방법';

function submitDiagnostic(data) {
  return withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sheet = ss.getSheetByName(SHEET_RESULTS) || ss.insertSheet(SHEET_RESULTS);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, HEADERS_RESULTS.length).setValues([HEADERS_RESULTS]);
    }
    var last = sheet.getLastRow();
    // 같은 결과가 2분 안에 다시 오면(저장은 됐는데 화면은 실패로 안 경우, 저장 버튼 여러 번 누름) 한 번만 저장
    if (isRecentDuplicate_(sheet, last, data)) return '이미 저장되었습니다!';
    var row = [new Date(), data.grade, data.classNum, data.studentNum, data.name,
      data.operation, data.level, data.score, data.timeString, data.timeSeconds];
    if (Array.isArray(data.results)) row = row.concat(data.results);
    sheet.getRange(last + 1, 1, 1, row.length).setValues([row]);
    // 풀이 방법(4215·4216처럼 학생이 방법을 고르는 단계): Q10 다음 칸(U열)에 '받아내림, 가분수 변환, ...'으로 기록
    if (Array.isArray(data.methods) && data.methods.length) {
      var mcol = HEADERS_RESULTS.length + 1;
      if (!sheet.getRange(1, mcol).getValue()) sheet.getRange(1, mcol).setValue(METHOD_HEADER).setFontWeight('bold');
      var text = data.methods.slice(0, 10).map(function (m) { return String(m || '').slice(0, 20); }).join(', ');
      sheet.getRange(last + 1, mcol).setValue(text);
    }
    // 풀이 과정(mathwork.js): 문항마다 한 줄 → '풀이과정' 탭 (나눗셈·곱셈·덧셈·뺄셈)
    if (Array.isArray(data.work) && data.work.length) writeWork_(ss, data);
    // 곱셈·나눗셈 과제 기준(과제.gs): 기준에 못 미치면 저절로 과제, 과제 중이면 통과 횟수 세기 — 오류가 나도 저장은 그대로
    if (typeof taskAfterSubmit_ === 'function') taskAfterSubmit_(data);
    return '제출이 완료되었습니다!';
  });
}

// ------------------------------------------------------------
// 풀이 과정 기록 (2026-12-01, 화면: mathwork.js)
// 문항 하나에 한 줄. 종합평가결과 탭은 그대로 두고 따로 쌓음 (그 탭을 읽는 보고서·포인트 계산이 느려지지 않게)
//  원인 오류: 처음 틀린 단계 (틀렸는데 진단할 칸이 없으면 '빈칸·기타')
//             나눗셈 몫·곱·빼기·내림·나머지·검산 / 곱셈 O의 자리 곱·올림 안 더함·올림·두 곱 더하기
//             덧셈·뺄셈 O의 자리 더하기(빼기)·받아올림·받아내림·모으기·가르기·10 만들기·남은 수·답
//  오류 칸  : 틀린 칸 이름과 단계 (q_1=몫의 두 번째 칸, step2_0=두 번째 풀이 줄의 첫 칸, r=나머지)
//  최종 답  : 제출할 때 칸마다 쓴 값 (JSON)
//  입력 순서: [시작 뒤 초, 칸, 값] 목록 (JSON) — 학생이 어떤 순서로 풀었는지 다시 볼 수 있음
// ------------------------------------------------------------
var SHEET_WORK = '풀이과정';
var HEADERS_WORK = ['제출일시', '학년', '반', '번호', '이름', '영역', '단계', '문항', '문제', '정오', '원인 오류', '오류 칸', '최종 답', '입력 순서'];

function writeWork_(ss, data) {
  var sh = ss.getSheetByName(SHEET_WORK) || ss.insertSheet(SHEET_WORK);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS_WORK.length).setValues([HEADERS_WORK]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var now = new Date();
  var rows = data.work.slice(0, 20).map(function (w) {
    w = w || {};
    var errs = (w.errs && typeof w.errs === 'object')
      ? Object.keys(w.errs).slice(0, 40).map(function (k) { return String(k).slice(0, 20) + ':' + String(w.errs[k]).slice(0, 10); }).join(', ')
      : '';
    return [now, data.grade, data.classNum, data.studentNum, data.name, data.operation, data.level,
      Number(w.q) || '', String(w.x || '').slice(0, 40), w.ok ? 'O' : 'X', String(w.root || '').slice(0, 20), errs,
      workJson_(w.final, 5000), workJson_(w.log, 45000)];
  });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, HEADERS_WORK.length).setValues(rows);
}

/** 셀 하나에 들어갈 JSON (시트 셀 한도 5만 자 안으로 자름) */
function workJson_(v, max) {
  try {
    var s = JSON.stringify(v == null ? '' : v);
    return s.length > max ? s.slice(0, max) : s;
  } catch (e) { return ''; }
}

/** 마지막 30줄 안에, 2분 안에 들어온 똑같은 결과(학년·반·번호·영역·단계·점수·소요시간·문항)가 있는지 */
function isRecentDuplicate_(sheet, last, data) {
  var n = Math.min(30, last - 1);
  if (n <= 0) return false;
  var width = 10 + (Array.isArray(data.results) ? data.results.length : 0);
  var rows = sheet.getRange(last - n + 1, 1, n, width).getValues();
  var now = Date.now();
  var key = [normGrade_(data.grade), String(data.classNum).trim(), String(data.studentNum).trim(),
    String(data.operation), String(data.level), Number(data.score), Number(data.timeSeconds),
    (data.results || []).join('')].join('|');
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    var t = r[0] instanceof Date ? r[0].getTime() : new Date(r[0]).getTime();
    if (isNaN(t) || now - t > 120000) continue;
    var k = [normGrade_(r[1]), String(r[2]).trim(), String(r[3]).trim(), String(r[5]), String(r[6]),
      Number(r[7]), Number(r[9]), r.slice(10).join('')].join('|');
    if (k === key) return true;
  }
  return false;
}

// ------------------------------------------------------------
// 개선요청 접수
// ------------------------------------------------------------
/** auth = { idToken } 가 있으면(로그인) 이메일을 함께 적어, 답글을 본인이 볼 수 있게 함 (기능개선.gs, 2026-12-23) */
function submitFeatureRequest(data, auth) {
  var email = featureEmail_(auth);
  var res = withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sheet = ss.getSheetByName(SHEET_FEATURE) || ss.insertSheet(SHEET_FEATURE);
    if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, HEADERS_FEATURE.length).setValues([HEADERS_FEATURE]);
    var row = [new Date(), data.grade, data.classNum, data.name, data.operation, data.level, data.comment];
    var at = sheet.getLastRow() + 1;
    sheet.getRange(at, 1, 1, row.length).setValues([row]);
    if (email) {
      var col = featureCols_(sheet, true);
      sheet.getRange(at, col.id).setValue(featureNewId_());
      sheet.getRange(at, col.email).setValue(email);
    }
    return { status: 'success' };
  });
  // 선생님께 메일 알림 (기능개선.gs) — 메일이 실패해도 접수는 된 것으로
  try { if (typeof featureNotify_ === 'function') featureNotify_(data || {}); } catch (e) { console.warn('기능개선 메일 실패: ' + (e && e.message)); }
  return res;
}

// ------------------------------------------------------------
// 도움 요청 기록 (학생 화면 help.js의 🤔 모르겠어요 / 🙋 확인해 주세요)
// 이름은 화면에서 받지 않고 학생명부에서 찾아 적습니다.
// ------------------------------------------------------------
var HELP_TYPES = { unknown: '모르겠어요', check: '확인해 주세요' };

function submitHelpRequest(data) {
  data = data || {};
  var type = HELP_TYPES[String(data.type)];
  if (!type) throw new Error('알 수 없는 도움 요청 종류: ' + data.type);
  var grade = normGrade_(data.grade), classNum = String(data.classNum || '').trim(), num = String(data.studentNum || '').trim();
  if (!grade || !classNum || !num) throw new Error('학년·반·번호가 비어 있습니다.');
  var name = lookupStudentName(grade, classNum, num);

  return withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sheet = ss.getSheetByName(SHEET_HELP) || ss.insertSheet(SHEET_HELP);
    ensureHelpHeaders_(sheet);
    var row = [new Date(), grade, classNum, num, name,
      String(data.operation || '').slice(0, 20), String(data.level || '').slice(0, 120),
      Math.max(1, Math.min(20, Number(data.q) || 1)), type, '대기', '', '', cleanHelpId_(data.id)];
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
    return { status: 'success' };
  });
}

// 도움요청 시트 제목 줄: 예전 시트(유형까지만 있던 것)에도 처리·처리일시·대기시간·요청ID 칸을 채워 둠
function ensureHelpHeaders_(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS_HELP.length).setValues([HEADERS_HELP]).setFontWeight('bold');
    return;
  }
  var head = sheet.getRange(1, 1, 1, HEADERS_HELP.length).getValues()[0];
  for (var i = 0; i < HEADERS_HELP.length; i++) {
    // 비어 있거나 설치 때 적어 둔 안내문(← …)이 있던 칸은 제목으로 바꿈
    if (!head[i] || String(head[i]).charAt(0) === '←') sheet.getRange(1, i + 1).setValue(HEADERS_HELP[i]).setFontWeight('bold').setFontColor(null);
  }
}

function cleanHelpId_(id) {
  return String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
}

// ------------------------------------------------------------
// 도움 요청 처리 기록: 교사 현황판에서 [해결] → '해결', 학생이 버튼을 다시 눌러 취소 → '취소'
// 요청ID(화면에서 만든 무작위 값)로 줄을 찾아 처리·처리일시·대기시간(초)을 적습니다.
// ------------------------------------------------------------
var HELP_STATUS = { done: '해결', cancel: '취소' };

function markHelpRequest(data) {
  data = data || {};
  var id = cleanHelpId_(data.id);
  var status = HELP_STATUS[String(data.status)];
  if (!id || !status) throw new Error('도움 요청 처리 정보가 올바르지 않습니다.');

  return withLock_(function () {
    var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_HELP);
    if (!sheet || sheet.getLastRow() < 2) return { status: 'notfound' };
    ensureHelpHeaders_(sheet);
    var idCol = HEADERS_HELP.indexOf('요청ID') + 1;
    var stCol = HEADERS_HELP.indexOf('처리') + 1;
    var last = sheet.getLastRow();
    var n = Math.min(500, last - 1);            // 최근 500줄 안에서 찾기
    var ids = sheet.getRange(last - n + 1, idCol, n, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) !== id) continue;
      var r = last - n + 1 + i;
      var cur = String(sheet.getRange(r, stCol).getValue());
      if (cur === '해결' || cur === '취소') return { status: 'already' };
      var asked = sheet.getRange(r, 1).getValue();
      var now = new Date();
      var wait = asked instanceof Date ? Math.max(0, Math.round((now.getTime() - asked.getTime()) / 1000)) : '';
      sheet.getRange(r, stCol, 1, 3).setValues([[status, now, wait]]);
      return { status: 'success' };
    }
    return { status: 'notfound' };
  });
}

// ------------------------------------------------------------
// 통계 대시보드 (학급 전체 / 학생 개인 + 반평균 비교)
// ------------------------------------------------------------
function getWebDashboardData(req) {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
  if (!sheet) return { status: 'nodata' };
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { status: 'nodata' };

  var h = data[0];
  var gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), nIdx = colIdx_(h, '이름', 4);
  var opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6), scoreIdx = colIdx_(h, '점수', 7), timeIdx = colIdx_(h, '소요시간(초)', 9);

  var levelStats = {}, classLevelStats = {};
  var isStudentView = (req.viewType === 'student');

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (row[opIdx] !== req.operation) continue;
    if (normGrade_(row[gIdx]) !== normGrade_(req.grade)) continue;
    if (req.classNum !== '전체' && String(row[cIdx]) !== req.classNum) continue;

    var level = row[lvIdx];
    var score = Number(row[scoreIdx]) || 0;
    var time = Number(row[timeIdx]) || 0;

    if (isStudentView) {
      if (!classLevelStats[level]) classLevelStats[level] = { totalScore: 0, totalTime: 0, count: 0 };
      classLevelStats[level].totalScore += score;
      classLevelStats[level].totalTime += time;
      classLevelStats[level].count += 1;
      if (String(row[nIdx]) !== req.name) continue;
    }
    if (!levelStats[level]) levelStats[level] = { totalScore: 0, totalTime: 0, count: 0 };
    levelStats[level].totalScore += score;
    levelStats[level].totalTime += time;
    levelStats[level].count += 1;
  }

  var levels = Object.keys(levelStats).sort(function (a, b) {
    return (parseInt(a.split('단계')[0]) || 0) - (parseInt(b.split('단계')[0]) || 0);
  });
  if (!levels.length) return { status: 'nodata' };

  var chartData;
  if (isStudentView) {
    chartData = [['단계', '평균점수', '반평균점수', '평균소요시간(초)', '반평균소요시간(초)', '횟수']];
    levels.forEach(function (lvl) {
      var s = levelStats[lvl], c = classLevelStats[lvl];
      chartData.push([lvl, Math.round(s.totalScore / s.count), c ? Math.round(c.totalScore / c.count) : null,
        Math.round(s.totalTime / s.count), c ? Math.round(c.totalTime / c.count) : null, s.count]);
    });
  } else {
    chartData = [['단계', '평균점수', '평균소요시간(초)', '횟수']];
    levels.forEach(function (lvl) {
      var s = levelStats[lvl];
      chartData.push([lvl, Math.round(s.totalScore / s.count), Math.round(s.totalTime / s.count), s.count]);
    });
  }
  return { status: 'success', chartData: chartData };
}

// ------------------------------------------------------------
// 지원대상검색 (선생님 비밀번호 필요 — API.gs의 ADMIN_ACTIONS)
// ------------------------------------------------------------
function searchStudentsByTarget(req) {
  try {
    var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
    if (!sheet) return { status: 'error', message: '종합평가결과 시트를 찾을 수 없습니다.' };
    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return { status: 'success', results: [] };

    var h = data[0];
    var gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3), nIdx = colIdx_(h, '이름', 4);
    var opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6), scoreIdx = colIdx_(h, '점수', 7);

    var groups = {};
    var reqGrade = normGrade_(req.grade);
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var rowGrade = normGrade_(row[gIdx]);
      if (rowGrade !== reqGrade) continue;
      if (req.classNum !== '전체' && String(row[cIdx]).trim() !== req.classNum) continue;
      if (String(row[opIdx]).trim() !== req.operation) continue;
      if (req.level !== '전체' && String(row[lvIdx]).trim() !== req.level) continue;

      var key = rowGrade + '_' + row[cIdx] + '_' + row[numIdx] + '_' + row[nIdx] + '_' + row[lvIdx];
      if (!groups[key]) groups[key] = { grade: rowGrade + '학년', classNum: row[cIdx], num: row[numIdx], name: row[nIdx], level: row[lvIdx], totalScore: 0, count: 0 };
      groups[key].totalScore += Number(row[scoreIdx]) || 0;
      groups[key].count += 1;
    }

    var results = [];
    Object.keys(groups).forEach(function (k) {
      var g = groups[k];
      var avg = Math.round(g.totalScore / g.count);
      if ((req.condition === 'below' && avg < req.score) || (req.condition === 'above' && avg >= req.score)) {
        results.push({ grade: g.grade, classNum: g.classNum, num: g.num, name: g.name, level: g.level, score: avg, count: g.count });
      }
    });
    results.sort(function (a, b) {
      var d = (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0);
      if (d) return d;
      return (parseInt(String(a.level).split('단계')[0], 10) || 0) - (parseInt(String(b.level).split('단계')[0], 10) || 0);
    });
    return { status: 'success', results: results };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// ------------------------------------------------------------
// 기록 삭제 (선생님 비밀번호 필요 — API.gs의 ADMIN_ACTIONS)
// ------------------------------------------------------------
function deleteSpecificRecords(req) {
  // 100칸 계산·구구단은 기록삭제.gs에서 처리 (포인트는 먼저 통장에 적고 지움)
  if (req && (req.operation === '100칸 계산' || req.operation === '구구단')) return deleteFluencyRecords_(req);
  return withLock_(function () {
    var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
    if (!sheet) return { status: 'error', message: '종합평가결과 시트를 찾을 수 없습니다.' };
    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return { status: 'success', deletedCount: 0 };

    var h = data[0];
    var gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6);
    var reqGrade = normGrade_(req.grade);

    // 남길 행만 골라 한 번에 다시 쓰기 (한 줄씩 지우는 것보다 훨씬 빠름)
    var keep = [h], deleted = 0;
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var hit = normGrade_(row[gIdx]) === reqGrade &&
        (req.classNum === '전체' || String(row[cIdx]).trim() === req.classNum) &&
        String(row[opIdx]).trim() === req.operation &&
        String(row[lvIdx]).trim() === req.level;
      if (hit) deleted++; else keep.push(row);
    }
    if (deleted === 0) return { status: 'success', deletedCount: 0 };

    var width = data[0].length;
    sheet.getRange(1, 1, data.length, width).clearContent();
    sheet.getRange(1, 1, keep.length, width).setValues(keep);
    return { status: 'success', deletedCount: deleted };
  });
}

// ------------------------------------------------------------
// 학생 조회 화면(student.html)용: 특정 학생의 "오늘" 기록 집계
// ------------------------------------------------------------
function getStudentDashboardData(grade, classNum, num) {
  var tz = getTimeZone_();
  var result = { name: '', totalSeconds: 0, totalCount: 0, todayDateStr: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), levelRows: [] };
  result.name = lookupStudentName(grade, classNum, num);

  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_RESULTS);
  if (!sheet) return result;
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return result;

  var h = data[0];
  var dateIdx = colIdx_(h, '제출일시', 0), gIdx = colIdx_(h, '학년', 1), cIdx = colIdx_(h, '반', 2), numIdx = colIdx_(h, '번호', 3);
  var nIdx = colIdx_(h, '이름', 4), opIdx = colIdx_(h, '영역', 5), lvIdx = colIdx_(h, '단계', 6), scoreIdx = colIdx_(h, '점수', 7), timeIdx = colIdx_(h, '소요시간(초)', 9);

  var reqGrade = normGrade_(grade), groups = {};
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (normGrade_(row[gIdx]) !== reqGrade) continue;
    if (String(row[cIdx]).trim() !== String(classNum).trim()) continue;
    if (String(row[numIdx]).trim() !== String(num).trim()) continue;

    var d = row[dateIdx] instanceof Date ? row[dateIdx] : new Date(row[dateIdx]);
    if (isNaN(d.getTime()) || Utilities.formatDate(d, tz, 'yyyy-MM-dd') !== result.todayDateStr) continue;

    if (!result.name) result.name = row[nIdx];
    result.totalSeconds += Number(row[timeIdx]) || 0;
    result.totalCount += 1;

    var key = row[opIdx] + '___' + row[lvIdx];
    if (!groups[key]) groups[key] = { operation: row[opIdx], level: row[lvIdx], totalScore: 0, count: 0 };
    groups[key].totalScore += Number(row[scoreIdx]) || 0;
    groups[key].count += 1;
  }

  Object.keys(groups).sort(function (a, b) {
    var ga = groups[a], gb = groups[b];
    if (ga.operation !== gb.operation) return ga.operation < gb.operation ? -1 : 1;
    return (parseInt(String(ga.level).split('단계')[0], 10) || 0) - (parseInt(String(gb.level).split('단계')[0], 10) || 0);
  }).forEach(function (k) {
    var g = groups[k];
    result.levelRows.push({ operation: g.operation, level: g.level, avgScore: Math.round(g.totalScore / g.count), count: g.count });
  });
  return result;
}

function lookupStudentName(grade, classNum, num) {
  var list = getStudentList();
  var g = list[normGrade_(grade)];
  return (g && g[String(classNum).trim()] && g[String(classNum).trim()][String(num).trim()]) || '';
}