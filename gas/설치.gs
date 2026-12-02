/**
 * 설치.gs
 * 설치() 함수 하나로 필요한 시트와 머리글을 만듭니다.
 * 여러 번 실행해도 안전합니다(이미 있는 시트·데이터는 건드리지 않음).
 */

var SHEET_STUDENTS = '학생명부';
var SHEET_RESULTS = '종합평가결과';
var SHEET_FEATURE = '기능개선';
var SHEET_ERRORS = '오류기록';
var SHEET_HELP = '도움요청';

var HEADERS_STUDENTS = ['학년', '반', '번호', '이름', '이메일', '구분'];
var HEADERS_RESULTS = ['제출일시', '학년', '반', '번호', '이름', '영역', '단계', '점수', '소요시간(텍스트)', '소요시간(초)',
  'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q10'];
var HEADERS_FEATURE = ['제출일시', '학년', '반', '이름', '영역', '단계', '불편사항', '확인'];   // 확인: 선생님이 목록에서 확인한 날짜 (기능개선.gs)
var HEADERS_ERRORS = ['일시', '기능', '오류 내용', '요청 내용'];
var HEADERS_HELP = ['요청일시', '학년', '반', '번호', '이름', '영역', '단계', '문제', '유형', '처리', '처리일시', '대기시간(초)', '요청ID'];

function 설치() {
  var ss = SpreadsheetApp.getActive();
  var report = [];

  // 1) 설정 시트
  var cfg = ss.getSheetByName(CONFIG_SHEET);
  if (!cfg) {
    cfg = ss.insertSheet(CONFIG_SHEET, 0);
    cfg.getRange(1, 1, 1, 3).setValues([['항목', '값', '설명']]).setFontWeight('bold');
    report.push('• 설정 시트를 새로 만들었습니다.');
  }
  var existingKeys = cfg.getLastRow() > 1
    ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); })
    : [];
  var toAdd = CONFIG_DEFAULTS.filter(function (r) { return existingKeys.indexOf(r[0]) === -1; });
  if (toAdd.length) {
    cfg.getRange(cfg.getLastRow() + 1, 1, toAdd.length, 3).setValues(toAdd);
  }
  cfg.setColumnWidth(1, 130); cfg.setColumnWidth(2, 320); cfg.setColumnWidth(3, 520);

  // 2) 데이터 시트 (기존 시트가 있으면 그대로 둠)
  ensureSheet_(ss, SHEET_STUDENTS, HEADERS_STUDENTS, '← 학생 명단: 학년은 숫자(4), 반은 학교 반 이름 그대로(해반·달반 등). 이메일·구분은 비워도 됩니다', report);
  ensureSheet_(ss, SHEET_RESULTS, HEADERS_RESULTS, null, report);
  ensureSheet_(ss, SHEET_FEATURE, HEADERS_FEATURE, null, report);
  ensureSheet_(ss, SHEET_ERRORS, HEADERS_ERRORS, '← 앱에서 난 오류가 자동으로 쌓입니다', report);
  ensureSheet_(ss, SHEET_HELP, HEADERS_HELP, '← 학생이 문제 옆 도움 버튼(모르겠어요/확인해 주세요)을 누를 때마다 한 줄씩 쌓입니다', report);
  보고서설치_(ss, report); // 진단분석보고서: 교사학급 시트, 설정 항목(Firebase웹API키·보고서 기준) — 보고서.gs

  // 3) 설정 빈 값 점검
  clearConfigCache();
  var c = getConfig();
  var empty = ['학교명', '관리자비밀번호', '웹앱주소'].filter(function (k) { return !c[k]; });
  if (empty.length) report.push('• 설정 시트에서 아직 비어 있는 항목: ' + empty.join(', '));
  else report.push('• 설정 시트 필수 항목이 모두 채워져 있습니다.');

  var msg = '설치 완료\n\n' + report.join('\n');
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}

function ensureSheet_(ss, name, headers, guide, report) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    report.push('• ' + name + ' 시트를 새로 만들었습니다.');
  }
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (guide) sh.getRange(1, headers.length + 2).setValue(guide).setFontColor('#64748b');
  }
  return sh;
}