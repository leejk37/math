/**
 * 통합포인트.gs — 체력(스마트스포츠실) + 지력(연산진단) 포인트 통합 현황  (2026-11-12)
 *
 * 이 파일은 두 앱의 포인트를 학생 구글 계정으로 묶어 스마트스포츠실 스프레드시트의 '통합포인트현황' 탭에 적기만 합니다.
 * 두 앱의 기록은 바꾸지 않습니다.
 * 2026-11-13: 스마트스포츠 앱이 이 탭의 '수학 남은'을 더해 선물을 줌(지갑 하나) → 10분마다(아침 7시~밤 9시) 다시 써서 거의 실시간으로 반영.
 *   수학포인트내역(통장)은 원래 포인트 화면을 열 때·선물 줄 때·저녁 8시에만 적힘 → 10분마다 '지난번 뒤에 새 기록을 낸 학생'만 골라
 *   한 명씩 통장에 적은 뒤(통합수학통장채우기_) 표를 씀. 전교를 다시 계산하지 않으므로 빠름(전교 계산은 30분 넘어 멈췄음)
 *
 * 읽는 곳
 *   - 체력: 스마트스포츠실 시트의 '포인트현황' 탭(스마트스포츠 앱의 pointsReport가 매일 밤 만듦) + '학생명단' 탭(이메일)
 *   - 수학: 이 스프레드시트(평가데이터)의 '수학포인트내역' 탭(포인트내역.gs가 쌓음) + '학생명부' 탭(이메일)
 * 쓰는 곳
 *   - 스마트스포츠실 시트의 '통합포인트현황' 탭 (실행할 때마다 통째로 다시 씀)
 *
 * 설정 탭(이 스프레드시트)
 *   - 스마트스포츠시트ID : 26_청평_스마트스포츠실 스프레드시트의 ID (주소의 /d/ 와 /edit 사이)
 *     2026-11-29: 공개 저장소(GitHub)에 시트 ID가 보이지 않도록 코드의 기본값을 없앰. 값은 설정 탭에만 둠.
 *     비어 있으면 통합포인트만들기가 멈추고 실행 기록에 이유를 남김
 *
 * 처음 한 번: 통합포인트.gs의 통합포인트설치 → 통합포인트만들기(권한 허락) → 통합포인트트리거설치
 * 필요한 다른 파일: 포인트내역.gs(SHEET_MP_LEDGER·HEADERS_MP_LEDGER), 포인트.gs(mpDayText_), 기록.gs(normGrade_·colIdx_·SHEET_STUDENTS)
 */

var SHEET_TOTAL = '통합포인트현황';
var HEADERS_TOTAL = ['이메일', '학년', '반', '번호', '이름', '체력 누적', '수학 누적', '합계', '체력 남은', '수학 남은', '이달 체력', '이달 수학'];
var TOTAL_SPORTS_ID_KEY = '스마트스포츠시트ID';
var TOTAL_FROM_HOUR = 7, TOTAL_TO_HOUR = 21;   // 10분 자동 실행이 실제로 계산하는 시간(이 시각 포함)

function 통합포인트설치() {
  var cfg = SpreadsheetApp.getActive().getSheetByName(CONFIG_SHEET);
  if (!cfg) throw new Error('설정 탭이 없습니다.');
  var keys = cfg.getLastRow() > 1 ? cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var msg;
  if (keys.indexOf(TOTAL_SPORTS_ID_KEY) === -1) {
    cfg.appendRow([TOTAL_SPORTS_ID_KEY, '', '통합 포인트: 26_청평_스마트스포츠실 스프레드시트의 ID (주소의 /d/ 와 /edit 사이)']);
    msg = '설정 탭에 ' + TOTAL_SPORTS_ID_KEY + ' 줄을 추가했습니다. B열에 스마트스포츠실 시트 ID를 붙여 넣으세요.';
  } else msg = '설정 탭에 ' + TOTAL_SPORTS_ID_KEY + ' 줄이 이미 있습니다.';
  clearConfigCache();
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}

/** 학년·반 표기를 맞춤: '4학년'→'4', '해반'→'해' */
function totClass_(c) { return String(c || '').trim().replace(/반$/, ''); }
function totNum_(v) { return parseFloat(v) || 0; }

function 통합포인트만들기() {
  var tz = getTimeZone_(), month = Utilities.formatDate(new Date(), tz, 'yyyy-MM'), t0 = Date.now();
  var hour = Number(Utilities.formatDate(new Date(), tz, 'H'));
  if ((hour < TOTAL_FROM_HOUR || hour > TOTAL_TO_HOUR)) {
    Logger.log('통합포인트: ' + hour + '시라 건너뜀 (' + TOTAL_FROM_HOUR + '~' + TOTAL_TO_HOUR + '시에만)');
    return;
  }
  // 0) 지난번 뒤에 새 기록을 낸 학생만 수학 통장에 적기 (포인트내역기록처럼 전교를 다시 계산하지 않음)
  var syncMsg = '';
  try { syncMsg = 통합수학통장채우기_(t0); } catch (e) { syncMsg = '통장 채우기 실패(건너뛰고 계속): ' + e; }
  var sportsId = String(getConfig()[TOTAL_SPORTS_ID_KEY] || '').trim();   // 설정 탭에서만 읽음 (2026-11-29)
  if (!sportsId) throw new Error('설정 탭의 ' + TOTAL_SPORTS_ID_KEY + ' 값이 비어 있습니다. 스마트스포츠실 시트 ID를 넣으세요.');
  var sp = SpreadsheetApp.openById(sportsId);
  var people = {};   // 이메일(없으면 '학년|반|번호') → 한 줄
  function person(key, g, c, n, name) {
    var p = people[key];
    if (!p) p = people[key] = { email: key.indexOf('@') !== -1 ? key : '', g: g, c: c, n: n, name: name,
      fit: 0, fitLeft: 0, fitMonth: 0, math: 0, mathSpent: 0, mathMonth: 0 };
    if (!p.name && name) p.name = name;
    return p;
  }

  // 1) 체력: 학생명단(이메일) + 포인트현황
  var emailOf = {};
  var roster = sp.getSheetByName('학생명단');
  if (roster && roster.getLastRow() > 1) {
    var rd = roster.getDataRange().getValues(), rh = rd[0].map(String);
    var rG = colIdx_(rh, '학년', 0), rC = colIdx_(rh, '반', 1), rN = colIdx_(rh, '번호', 2), rE = colIdx_(rh, '이메일', 4), rT = rh.indexOf('구분');
    for (var i = 1; i < rd.length; i++) {
      if (rT !== -1 && String(rd[i][rT]).trim() === '교사') continue;
      var em = String(rd[i][rE]).trim().toLowerCase();
      if (em) emailOf[normGrade_(rd[i][rG]) + '|' + totClass_(rd[i][rC]) + '|' + String(rd[i][rN]).trim()] = em;
    }
  }
  var st = sp.getSheetByName('포인트현황');
  if (st && st.getLastRow() > 1) {
    var sd = st.getDataRange().getValues(), sh = sd[0].map(String);
    var sG = colIdx_(sh, '학년', 0), sC = colIdx_(sh, '반', 1), sN = colIdx_(sh, '번호', 2), sNm = colIdx_(sh, '이름', 3),
      sAll = colIdx_(sh, '누적 포인트', 5), sLeft = colIdx_(sh, '남은 포인트', 7), sMon = colIdx_(sh, '이달 포인트', 8);
    for (var j = 1; j < sd.length; j++) {
      var r = sd[j], g = normGrade_(r[sG]), c = totClass_(r[sC]), n = String(r[sN]).trim();
      if (!g || !c || !n) continue;
      var gcn = g + '|' + c + '|' + n;
      var p = person(emailOf[gcn] || gcn, g, c, n, String(r[sNm]).trim());
      p.fit += totNum_(r[sAll]); p.fitLeft += totNum_(r[sLeft]); p.fitMonth += totNum_(r[sMon]);
    }
  }

  // 2) 수학: 학생명부(이름·학년·반) + 수학포인트내역(이메일로 합산)
  var mine = SpreadsheetApp.getActive();
  var ms = mine.getSheetByName(SHEET_STUDENTS);
  if (ms && ms.getLastRow() > 1) {
    var md = ms.getDataRange().getValues(), mh = md[0].map(String);
    var mG = colIdx_(mh, '학년', 0), mC = colIdx_(mh, '반', 1), mN = colIdx_(mh, '번호', 2), mNm = colIdx_(mh, '이름', 3),
      mE = mh.indexOf('이메일'), mT = mh.indexOf('구분');
    for (var k = 1; k < md.length; k++) {
      var e = mE === -1 ? '' : String(md[k][mE]).trim().toLowerCase(), num = String(md[k][mN]).trim();
      if (!e || num === '0' || (mT !== -1 && String(md[k][mT]).trim() === '교사')) continue;
      person(e, normGrade_(md[k][mG]), totClass_(md[k][mC]), num, String(md[k][mNm]).trim());
    }
  }
  var led = mine.getSheetByName(SHEET_MP_LEDGER);
  if (led && led.getLastRow() > 1) {
    led.getRange(2, 1, led.getLastRow() - 1, HEADERS_MP_LEDGER.length).getValues().forEach(function (r) {
      var em2 = String(r[2]).trim().toLowerCase(), key = String(r[11]), pts = Number(r[10]) || 0;
      var who = em2 || (normGrade_(r[3]) + '|' + totClass_(r[4]) + '|' + String(r[5]).trim());
      var q = person(who, normGrade_(r[3]), totClass_(r[4]), String(r[5]).trim(), String(r[6]).trim());
      if (key.indexOf('M|') === 0) {
        q.math += pts;
        if (mpDayText_(r[1], tz).slice(0, 7) === month) q.mathMonth += pts;
      } else {
        q.mathSpent -= pts;   // 선물(−)은 쓴 포인트로, 선물 취소(+)는 되돌림
      }
    });
  }

  // 3) 통합포인트현황 탭에 통째로 다시 쓰기
  var list = Object.keys(people).map(function (k) { return people[k]; })
    .filter(function (p) { return p.fit || p.math || p.mathSpent || p.email; });
  list.sort(function (a, b) {
    return (parseInt(a.g, 10) || 99) - (parseInt(b.g, 10) || 99) || String(a.c).localeCompare(String(b.c), 'ko') ||
      (parseInt(a.n, 10) || 0) - (parseInt(b.n, 10) || 0);
  });
  var rows = list.map(function (p) {
    return [p.email, p.g, p.c, p.n, p.name, p.fit, p.math, p.fit + p.math, p.fitLeft, p.math - p.mathSpent, p.fitMonth, p.mathMonth];
  });
  var out = sp.getSheetByName(SHEET_TOTAL) || sp.insertSheet(SHEET_TOTAL);
  // 10분마다 실행되므로 먼저 지우지 않고 덮어씀 (지운 순간 스마트스포츠 앱이 읽으면 수학 포인트가 0으로 보임)
  var oldLast = out.getLastRow();
  out.getRange(1, 1, 1, HEADERS_TOTAL.length).setValues([HEADERS_TOTAL]).setFontWeight('bold');
  out.setFrozenRows(1);
  if (rows.length) out.getRange(2, 1, rows.length, HEADERS_TOTAL.length).setValues(rows);
  if (oldLast > rows.length + 1) out.getRange(rows.length + 2, 1, oldLast - rows.length - 1, HEADERS_TOTAL.length).clearContent();   // 줄어든 만큼만 지움
  out.getRange(1, HEADERS_TOTAL.length + 2).setValue('만든 시각 ' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') +
    ' · 체력=포인트현황 탭, 수학=평가데이터 수학포인트내역 탭 · 10분마다 · 선물은 스마트스포츠 포인트 화면에서 체력+수학 남은으로');
  Logger.log('통합포인트현황: ' + rows.length + '명, ' + Math.round((Date.now() - t0) / 1000) + '초 · ' + syncMsg);
}

/**
 * 새 기록을 낸 학생만 골라 수학 통장(수학포인트내역)에 적음 (2026-11-13)
 *  - 종합평가결과·100칸계산·구구단 탭에서 '지난번 실행 뒤' 시각의 줄을 찾아 학년|반|번호를 모음
 *  - 학생 한 명씩 포인트.gs의 mpBuildAll_(그 학생만) → 포인트내역.gs의 mpLedgerSync_ (학생이 포인트 화면을 연 것과 같은 일)
 *  - 4분이 지나면 멈추고 남은 학생은 스크립트 속성에 두었다가 다음 실행(10분 뒤)에 이어서 적음
 *  스크립트 속성: 통합_마지막기록시각(ms) · 통합_남은학생(JSON 목록)
 */
var TOTAL_SYNC_BUDGET_MS = 4 * 60 * 1000;
function 통합수학통장채우기_(t0) {
  var props = PropertiesService.getScriptProperties(), now = Date.now();
  var last = Number(props.getProperty('통합_마지막기록시각')) || (now - 12 * 3600 * 1000);   // 처음엔 12시간 전부터
  var pending = {};
  try { JSON.parse(props.getProperty('통합_남은학생') || '[]').forEach(function (k) { pending[k] = 1; }); } catch (e) {}
  var maxT = last;

  // 1) 새 기록 줄 찾기
  [SHEET_RESULTS, SHEET_H100, SR_SHEET_GUGU].forEach(function (name) {
    var data = mpReadSheet_(name);
    if (!data || data.length < 2) return;
    var h = data[0].map(String), tI = 0;
    for (var x = 0; x < h.length; x++) if (/일시|시각/.test(h[x])) { tI = x; break; }
    var gI = colIdx_(h, '학년', 1), cI = colIdx_(h, '반', 2), nI = colIdx_(h, '번호', 3);
    for (var i = 1; i < data.length; i++) {
      var v = data[i][tI], t = v instanceof Date ? v.getTime() : new Date(v).getTime();
      if (isNaN(t) || t <= last || t > now) continue;
      var g = normGrade_(data[i][gI]), c = String(data[i][cI]).trim(), n = String(data[i][nI]).trim();
      if (!g || !c || !n || n === '0') continue;
      pending[g + '|' + c + '|' + n] = 1;
      if (t > maxT) maxT = t;
    }
  });

  // 2) 한 명씩 통장에 적기
  var keys = Object.keys(pending);
  if (!keys.length) { props.setProperty('통합_마지막기록시각', String(maxT)); return '새 수학 기록 없음'; }
  var o = mpOptions_(), list = getStudentList(), emailsOf = {}, done = 0, rows = 0;
  for (var k = 0; k < keys.length; k++) {
    if (Date.now() - t0 > TOTAL_SYNC_BUDGET_MS) break;
    var p = keys[k].split('|'), G = p[0], C = p[1], N = p[2];
    if (!emailsOf[G + '|' + C]) emailsOf[G + '|' + C] = mpRosterEmails_(G, C);
    var names = {}; names[N] = ((list[G] || {})[C] || {})[N] || '';
    var r = mpLedgerSync_(G, C, mpBuildAll_(G, C, N, o), names, emailsOf[G + '|' + C]);
    if (r < 0) continue;                       // 다른 저장과 겹침 → 남겨 두고 다음에
    rows += r; done++; delete pending[keys[k]];
  }
  var left = Object.keys(pending);
  props.setProperty('통합_마지막기록시각', String(maxT));
  props.setProperty('통합_남은학생', JSON.stringify(left));
  return '통장: ' + done + '명 확인, ' + rows + '줄 적음' + (left.length ? ', 남은 ' + left.length + '명은 다음 실행에' : '');
}

/** 10분마다 자동 실행 (2026-11-13, 전에는 매일 아침 6시). 아침 7시~밤 9시에만 실제로 계산(밤에는 바로 끝남)
 *  밤 사이 바뀐 체력 포인트(새벽 1시 포인트현황)는 아침 7시 첫 실행에 들어감 */
function 통합포인트트리거설치() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === '통합포인트만들기') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('통합포인트만들기').timeBased().everyMinutes(10).create();
  var msg = '10분마다(아침 ' + TOTAL_FROM_HOUR + '시~밤 ' + TOTAL_TO_HOUR + '시) 통합포인트.gs의 통합포인트만들기 함수가 자동으로 실행됩니다.';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* 편집기에서 실행하면 로그로만 표시 */ }
}