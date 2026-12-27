/**
 * 과제메일.gs  (2026-11-27, 2026-11-28 학생마다 하루 한 통으로 묶음, 2026-11-28 100칸·구구단 틀린 셈·느린 셈, 단계마다 내 기록·반평균·목표 안내, 주소 기본값,
 *                 통과 기준: 100칸 계산 '180초'(2026-12-27, 1학년 25칸 60초), 그 밖 '반평균+30초', 구구단 '정확도 100%' — 구구단은 자주 틀린 단·곱셈을 횟수와 함께)
 * 실시간 현황판(live.html)의 '📧 과제 보내기' — 선생님이 대상을 확인한 뒤 학교 메일로 과제를 보냅니다.
 *
 *  - sendSlowTasks(auth, req) : 선생님 로그인 필요 (importGugudanLive와 같은 방식으로 확인)
 *      req = { grade, classNum, day, dryRun, subject, body, line, link,
 *              items: [{ num, name, op, stage, sec, avg, n, redo, faster, right, score }] }   ← 단계 하나가 한 항목
 *      right  = 맞힌 셈 '48/50' (100칸·구구단), 없으면 점수(score)로 안내
 *      kind   = 'fluency'(유창성: 통과 기준 시간 pass초를 넘김) | 'accuracy'(구구단 정확성: 100%가 아님)
 *      pass   = 통과 기준 시간(초) = 100칸 계산은 180초, 그 밖은 반평균 + 기준 초 (화면에서 계산)
 *      dans   = (구구단) 자주 틀린 단 ['7단(3번)', '8단'],  redo = 틀린 곱셈 ['7×8(2번)', '7×9']
 *      redo   = 다시 풀어 볼 틀린 셈 (100칸·구구단, 답은 빼고 문제만, 예: ['35÷5', '7×8'])
 *      faster = 맞았지만 기준 시간을 넘긴 구구단 셈 (예: ['7×6'])
 *      dryRun = true  → 메일은 보내지 않고 학생별 이메일·'오늘 이미 보냄' 여부만 돌려줌 (미리보기)
 *      dryRun = false → 학생마다 메일 한 통에 그 학생의 단계들을 목록으로 담아 보내고, '과제메일' 탭에 단계마다 한 줄씩 기록
 *  - 학생 한 명에게는 하루에 한 통만 보냄 (그날 이미 보낸 학생은 건너뜀, 두 번 눌러도 중복 없음)
 *
 * 메일 글에 쓰는 바뀌는 글자
 *  - 내용(body)·제목(subject): {이름} {번호} {과제목록} {링크}, {단계}(단계가 여럿이면 '나눗셈 50칸 외 2개'), {개수}
 *  - 과제 한 줄(line): 단계마다 한 줄씩 만들어 {과제목록} 자리에 들어감
 *    — {영역} {단계} {시간}(내 시간) {반평균} {정답}(48/50) {목표}(통과 기준 시간) {줄일시간} {다시풀기} {더빨리}
 *    과제 한 줄에 {시간}·{목표}·{다시풀기}·{더빨리}를 하나도 안 쓰면, 과제 줄 아래에 단계마다 저절로 붙음:
 *      　· 내 기록: 2:05 · 맞힌 셈 48/50
 *      　· 통과 기준: 2:00 안에 풀기 (반평균 1:30 + 30초) → 5초 줄이기
 *      　· 다시 풀어 보기: 35÷5, 40÷5      ← 100칸·구구단의 틀린 셈 (있을 때만)
 *    구구단 정확성 항목은:
 *      　· 오늘 정확도: 24/27 → 목표 100%
 *      　· 자주 틀린 단: 7단(3번), 8단
 *      　· 틀린 곱셈: 7×8(2번), 7×9, 8×7
 *      　· 더 빨리: 7×6               ← 맞혔지만 기준 시간을 넘긴 곱셈 (있을 때만)
 *
 * 학생 이메일: TASK_ROSTER_SHEET 탭의 학년·반·번호·이메일 칸에서 찾습니다. (탭·칸 이름은 아래에서 바꿀 수 있음)
 * 처음 설치할 때: API.gs의 OPTIONAL_ACTIONS에 'sendSlowTasks', 편집기에서 taskAuthorize 한 번 실행(메일 권한), 새 버전 배포
 */

var TASK_SHEET = '과제메일';
var TASK_HEADERS = ['보낸일시', '날짜', '학년', '반', '번호', '이름', '이메일', '영역', '단계',
  '걸린시간(초)', '반평균(초)', '격차(초)', '보낸선생님', '결과', '다시풀기', '더빨리', '구분', '통과기준(초)'];   // 뒤 네 칸은 2026-11-28에 더함
var TASK_ROSTER_SHEET = '학생명부';                                    // 학생 이메일이 있는 탭
var TASK_EMAIL_COLS = ['이메일', '메일', '구글계정', '계정', 'email', 'Email'];  // 이 가운데 처음 찾은 칸
var TASK_SENDER_NAME = '수학 연산 과제';                               // 받는 사람에게 보이는 보낸 사람 이름
var TASK_MAX = 200;                                                   // 한 번에 받는 최대 단계 수
var TASK_DEF_LINE = '✔ {단계} 3번 더 연습하기';                        // 화면이 과제 한 줄을 안 보냈을 때
var TASK_MAX_FACTS = 30;
var TASK_DEF_LINK = 'https://leejk37.github.io/math/';                // 화면이 주소를 안 보냈을 때 (화면에서 일부러 비우면 링크 줄을 뺌)                                              // 한 단계에 넣는 셈 최대 개수

/** 처음 한 번 편집기에서 실행: 메일 보내기 권한 승인용 */
function taskAuthorize() { Logger.log('오늘 남은 메일: ' + MailApp.getRemainingDailyQuota()); }

function sendSlowTasks(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var who = reportVerify_(auth && auth.idToken);
    var scope = reportScopeOf_(who);
    if (!reportAllowed_(scope, req.grade, req.classNum)) throw reportErr_('이 학급에 과제를 보낼 권한이 없습니다.');
    var g = normGrade_(req.grade), c = String(req.classNum).trim();
    var day = srDay_(req.day || new Date());
    var items = (Array.isArray(req.items) ? req.items : []).slice(0, TASK_MAX);
    var emails = taskEmails_(g, c);
    var rosterMsg = emails ? '' : "'" + TASK_ROSTER_SHEET + "' 탭에서 학년·반·번호·이메일 칸을 찾지 못했습니다.";

    // 미리보기: 학생별 이메일과 오늘 이미 보냈는지 (번호마다)
    if (req.dryRun) {
      var sent0 = taskSentNums_(day, g, c), info = {};
      items.forEach(function (it) {
        var num = String(it.num).trim();
        info[num] = { email: emails ? (emails[num] || '') : '', sent: !!sent0[num] };
      });
      return { status: 'success', info: info, rosterMsg: rosterMsg, quota: MailApp.getRemainingDailyQuota() };
    }
    if (!emails) throw reportErr_(rosterMsg);

    var teacher = taskWho_(who);
    var tpl = { subject: String(req.subject || '').slice(0, 200) || '오늘의 연산 과제',
      body: String(req.body || '').slice(0, 5000), line: String(req.line || '').slice(0, 300) || TASK_DEF_LINE,
      link: (req.link == null ? TASK_DEF_LINK : String(req.link)).trim().slice(0, 500) };

    // 학생(번호)마다 묶기 — 화면에서 온 순서(격차가 큰 단계 먼저)를 그대로
    var order = [], by = {};
    items.forEach(function (it) {
      var num = String(it.num || '').trim();
      if (!num || num === '0') return;
      if (!by[num]) { by[num] = []; order.push(num); }
      by[num].push(it);
    });

    return withLock_(function () {
      var sent = taskSentNums_(day, g, c);   // 잠근 뒤 다시 확인 (두 선생님이 동시에 눌러도 중복 없음)
      var rows = [], n = 0, skipped = 0, errors = [];
      order.forEach(function (num) {
        var list = by[num], email = emails[num] || '';
        if (!email || sent[num]) { skipped++; return; }
        if (MailApp.getRemainingDailyQuota() < 1) { skipped++; errors.push(num + '번: 오늘 보낼 수 있는 메일 수를 다 썼습니다.'); return; }
        var result = '보냄';
        try {
          var m = taskCompose_(tpl, list);
          MailApp.sendEmail({ to: email, subject: m.subject, body: m.body, name: TASK_SENDER_NAME });
          n++; sent[num] = true;
        } catch (e) {
          result = '실패: ' + (e && e.message); skipped++; errors.push(num + '번: ' + (e && e.message));
        }
        list.forEach(function (it) {   // 기록은 단계마다 한 줄 (같은 메일이면 보낸일시가 같음)
          var sec = Number(it.sec) || 0, avg = Number(it.avg) || 0;
          rows.push([new Date(), day, g, c, num, String(it.name || '').slice(0, 20), email, String(it.op || ''), String(it.stage || ''),
            sec, avg, sec - avg, teacher, result, taskFacts_(it.redo).join(', '), taskFacts_(it.faster).join(', '),
            it.kind === 'accuracy' ? '정확성' : '유창성', it.kind === 'accuracy' ? '' : taskPass_(it)]);
        });
      });
      if (rows.length) {
        var sh = taskSheet_();
        sh.getRange(sh.getLastRow() + 1, 1, rows.length, TASK_HEADERS.length).setValues(rows);
      }
      return { status: 'success', sent: n, skipped: skipped, errors: errors };
    });
  });
}

// ---------- 메일 글 만들기 ----------
/** 한 학생의 단계 목록 → { subject, body } */
function taskCompose_(tpl, list) {
  var first = list[0] || {};
  var lines = list.map(function (it) {
    var redo = taskFacts_(it.redo).join(', '), faster = taskFacts_(it.faster).join(', ');
    var acc = it.kind === 'accuracy';
    var sec = Math.round(Number(it.sec) || 0), avg = Math.round(Number(it.avg) || 0), pass = taskPass_(it), cut = Math.max(0, sec - pass);
    var right = String(it.right || '').slice(0, 20);
    var rightTxt = right ? '맞힌 셈 ' + right : (it.score != null && it.score !== '' ? Number(it.score) + '점' : '');
    var own = ['{시간}', '{목표}', '{다시풀기}', '{더빨리}'].some(function (k) { return tpl.line.indexOf(k) !== -1; });   // 선생님이 직접 자리를 정했으면 덧붙이지 않음
    var s = taskFill_(tpl.line, { '{영역}': String(it.op || ''), '{단계}': String(it.stage || ''),
      '{시간}': taskSec_(sec), '{반평균}': taskSec_(avg), '{정답}': right, '{목표}': acc ? '100%' : taskSec_(pass), '{줄일시간}': taskGap_(cut),
      '{다시풀기}': redo, '{더빨리}': faster });
    if (own) return s;
    if (acc) {   // 구구단 정확성: 100%가 될 때까지
      if (right) s += '\n　· 오늘 정확도: ' + right + ' → 목표 100%';
      var dans = taskFacts_(it.dans).join(', ');
      if (dans) s += '\n　· 자주 틀린 단: ' + dans;
      if (redo) s += '\n　· 틀린 곱셈: ' + redo;
      if (faster) s += '\n　· 더 빨리: ' + faster;
      return s;
    }
    {
      s += '\n　· 내 기록: ' + taskSec_(sec) + (rightTxt ? ' · ' + rightTxt : '');
      if (pass > 0) s += '\n　· 통과 기준: ' + taskSec_(pass) + ' 안에 풀기' + (String(it.op) !== '100칸 계산' && pass > avg && avg > 0 ? ' (반평균 ' + taskSec_(avg) + ' + ' + taskGap_(pass - avg) + ')' : '')
        + (cut ? ' → ' + taskGap_(cut) + ' 줄이기' : '');
      if (redo) s += '\n　· 다시 풀어 보기: ' + redo;
      if (faster) s += '\n　· 더 빨리: ' + faster;
    }
    return s;
  }).join(/\{(시간|목표|다시풀기|더빨리)\}/.test(tpl.line) ? '\n' : '\n\n');   // 단계마다 여러 줄이면 단계 사이를 한 줄 띄움
  var stageTxt = String(first.stage || '') + (list.length > 1 ? ' 외 ' + (list.length - 1) + '개' : '');
  var map = { '{이름}': String(first.name || ''), '{번호}': String(first.num || ''), '{과제목록}': lines,
    '{단계}': stageTxt, '{영역}': String(first.op || ''), '{개수}': String(list.length), '{링크}': tpl.link,
    '{시간}': taskSec_(first.sec), '{반평균}': taskSec_(first.avg) };
  var body = tpl.body;
  if (body.indexOf('{과제목록}') === -1) body += '\n\n{과제목록}';   // 목록 자리를 지웠어도 과제는 빠지지 않게
  if (!tpl.link) body = body.split('\n').filter(function (line) { return line.indexOf('{링크}') === -1; }).join('\n');
  return { subject: taskFill_(tpl.subject, map).replace(/\s*\n\s*/g, ' '), body: taskFill_(body, map).replace(/\n{3,}/g, '\n\n') };
}
function taskFill_(t, map) {
  var s = String(t || '');
  Object.keys(map).forEach(function (k) { s = s.split(k).join(map[k]); });
  return s;
}

// ---------- 도우미 ----------
function taskCls_(v) { return String(v == null ? '' : v).trim().replace(/반$/, ''); }   // '1반'과 '1'을 같게 봄
function taskWho_(v) { return typeof v === 'string' ? v : ''; }   // reportVerify_는 선생님 이메일(글자)을 돌려줌
/** 화면에서 온 셈 목록 정리: 글자만, 짧게, 개수 제한 */
function taskFacts_(a) {
  return (Array.isArray(a) ? a : []).map(function (x) { return String(x == null ? '' : x).trim().slice(0, 20); })
    .filter(function (x) { return x; }).slice(0, TASK_MAX_FACTS);
}
/** 통과 기준 시간(초): 화면이 보낸 pass, 없으면(예전 화면) 반평균 */
function taskPass_(it) { var p = Math.round(Number(it.pass) || 0); return p > 0 ? p : Math.round(Number(it.avg) || 0); }
/** 줄일 시간: 35 → '35초', 95 → '1분 35초' */
function taskGap_(s) { s = Math.round(Number(s) || 0); return s >= 60 ? Math.floor(s / 60) + '분' + (s % 60 ? ' ' + (s % 60) + '초' : '') : s + '초'; }
function taskSec_(s) { s = Math.round(Number(s) || 0); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

/** 학생명부에서 이 반의 { 번호: 이메일 }. 칸을 못 찾으면 null */
function taskEmails_(g, c) {
  var sh = SpreadsheetApp.getActive().getSheetByName(TASK_ROSTER_SHEET);
  if (!sh || sh.getLastRow() < 2) return null;
  var d = sh.getDataRange().getValues(), h = d[0].map(function (x) { return String(x).trim(); });
  var cG = h.indexOf('학년'), cC = h.indexOf('반'), cN = h.indexOf('번호'), cE = -1;
  TASK_EMAIL_COLS.forEach(function (k) { if (cE < 0) cE = h.indexOf(k); });
  if (cG < 0 || cC < 0 || cN < 0 || cE < 0) return null;
  var out = {}, C = taskCls_(c);
  for (var i = 1; i < d.length; i++) {
    var r = d[i];
    if (normGrade_(r[cG]) !== g || taskCls_(r[cC]) !== C) continue;
    var e = String(r[cE]).trim();
    if (e.indexOf('@') > 0) out[String(r[cN]).trim()] = e;
  }
  return out;
}

/** 과제메일 탭에서 그날 이 반에 메일을 '보냄'으로 받은 학생 { 번호: true } */
function taskSentNums_(day, g, c) {
  var sh = SpreadsheetApp.getActive().getSheetByName(TASK_SHEET), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var C = taskCls_(c);
  sh.getRange(2, 1, sh.getLastRow() - 1, TASK_HEADERS.length).getValues().forEach(function (r) {
    if (srDay_(r[1]) !== day || normGrade_(r[2]) !== g || taskCls_(r[3]) !== C) return;
    if (String(r[13]) === '보냄') out[String(r[4]).trim()] = true;
  });
  return out;
}

/** 과제메일 탭 (없으면 만듦) */
function taskSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(TASK_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TASK_SHEET);
    sh.getRange(1, 1, 1, TASK_HEADERS.length).setValues([TASK_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('@');   // 날짜를 글자로 (yyyy-MM-dd 그대로)
  } else if (sh.getLastColumn() < TASK_HEADERS.length) {   // 예전 탭: 새로 더한 칸 제목만 채움
    var from = sh.getLastColumn() + 1;
    sh.getRange(1, from, 1, TASK_HEADERS.length - from + 1).setValues([TASK_HEADERS.slice(from - 1)]).setFontWeight('bold');
  }
  return sh;
}