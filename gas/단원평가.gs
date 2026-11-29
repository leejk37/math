/**
 * 단원평가.gs
 * KMA형 단원평가(화면: GitHub 저장소 unit/kma.html) 채점 결과를 '단원평가' 시트에 한 줄씩 저장합니다.
 *  - 화면이 callApi('submitUnitTest', [data])로 부르면 API.gs의 PUBLIC_ACTIONS를 거쳐 이 함수가 실행됩니다.
 *  - 이름은 화면에서 받지 않고 '학생명부'에서 찾아 적습니다(도움요청과 같은 방식).
 *  - 맞힌 개수와 단계별 점수는 화면이 보낸 정오(O/X)로 서버에서 다시 셉니다.
 */

var SHEET_UNIT = '단원평가';
var HEADERS_UNIT = ['제출일시', '학년', '반', '번호', '이름', '단원코드', '단원', '세트번호', '맞힌 개수',
  '기본(12)', '응용(8)', '심화(5)', '창의(5)', '걸린 시간(분)', '처음 연 시각']
  .concat(Array.apply(null, Array(30)).map(function (_, i) { return 'Q' + (i + 1); }))
  .concat(['학생 답(1~30번)']);

// 30문항의 단계: 1~12 기본, 13~20 응용, 21~25 심화, 26~30 창의
var UNIT_SECTIONS = [[1, 12], [13, 20], [21, 25], [26, 30]];

function submitUnitTest(data) {
  data = data || {};
  var grade = normGrade_(data.grade), classNum = String(data.classNum || '').trim(), num = String(data.studentNum || '').trim();
  if (!grade || !classNum || !num) throw new Error('학년·반·번호가 비어 있습니다.');
  var code = String(data.code || '').replace(/[^0-9a-z]/gi, '').slice(0, 10);
  if (!code) throw new Error('단원 코드가 비어 있습니다.');
  var marks = (Array.isArray(data.correct) ? data.correct : []).slice(0, 30).map(function (v) { return v === true || v === 'O' ? 'O' : 'X'; });
  while (marks.length < 30) marks.push('X');
  var answers = (Array.isArray(data.answers) ? data.answers : []).slice(0, 30).map(function (a) { return String(a == null ? '' : a).replace(/[^0-9]/g, '').slice(0, 3); });
  var seed = Number(data.seed) || '';
  var title = String(data.title || '').slice(0, 60);
  var minutes = Math.max(0, Math.round(Number(data.minutes) || 0));
  var started = data.startedAt ? new Date(data.startedAt) : '';
  if (started && isNaN(started.getTime())) started = '';

  var score = marks.filter(function (m) { return m === 'O'; }).length;
  var bySec = UNIT_SECTIONS.map(function (r) { return marks.slice(r[0] - 1, r[1]).filter(function (m) { return m === 'O'; }).length; });
  var name = lookupStudentName(grade, classNum, num);

  return withLock_(function () {
    var ss = SpreadsheetApp.getActive();
    var sheet = ss.getSheetByName(SHEET_UNIT) || ss.insertSheet(SHEET_UNIT);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, HEADERS_UNIT.length).setValues([HEADERS_UNIT]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    var last = sheet.getLastRow();
    var answerText = answers.join(',');
    if (isRecentUnitDuplicate_(sheet, last, grade, classNum, num, code, seed, answerText)) return { status: 'already', score: score };
    var row = [new Date(), grade, classNum, num, name, code, title, seed, score]
      .concat(bySec, [minutes, started])
      .concat(marks, [answerText]);
    sheet.getRange(last + 1, 1, 1, row.length).setValues([row]);
    return { status: 'success', score: score };
  });
}

/** 최근 30줄 안에 2분 안에 들어온 같은 학생·단원·세트·답안이 있으면(저장 버튼 여러 번 누름) 다시 저장하지 않음 */
function isRecentUnitDuplicate_(sheet, last, grade, classNum, num, code, seed, answerText) {
  var n = Math.min(30, last - 1);
  if (n <= 0) return false;
  var rows = sheet.getRange(last - n + 1, 1, n, HEADERS_UNIT.length).getValues();
  var now = Date.now();
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i];
    var t = r[0] instanceof Date ? r[0].getTime() : new Date(r[0]).getTime();
    if (isNaN(t) || now - t > 120000) continue;
    if (normGrade_(r[1]) === grade && String(r[2]).trim() === classNum && String(r[3]).trim() === num &&
        String(r[5]) === code && String(r[7]) === String(seed) && String(r[HEADERS_UNIT.length - 1]) === answerText) return true;
  }
  return false;
}