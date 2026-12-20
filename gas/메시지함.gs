/**
 * 메시지함.gs  (2026-12-20)
 * 실시간 현황판(live.html)의 💬 메시지 → 「📬 메시지함」으로 보낼 때 쓰는 서버 기능
 *
 *  - getInboxKeys(auth, req) : 선생님 로그인 필요. req = { grade, classNum }
 *      → { status:'success', keys: { 번호: 이메일키 } }
 *      이메일키 = 학생명부 이메일을 소문자로, 점(.)을 쉼표(,)로 바꾼 것 (Firebase 주소에는 점을 쓸 수 없음)
 *      학생은 학교 계정으로 로그인하면 같은 키의 메시지함(inbox/키)만 읽을 수 있음 (firebase.rules.json)
 *  - sendMsgMail(auth, req) : 선생님 로그인 필요. 메시지를 학생 학교 메일로도 보냄
 *      req = { grade, classNum, num, name, text, day, op, level, q, voice(data:audio…base64), voiceSec }
 *      녹음이 있으면 첨부 파일로 붙임. 기록은 '메시지메일' 탭에 한 줄씩.
 *      학생 이메일이 선생님 계정과 같은 도메인(예: cpe.es.kr)일 때만 보냄 — 학교 밖 주소로는 보내지 않음
 *
 * 학생 이메일은 과제메일.gs의 taskEmails_(학생명부 탭)를 함께 씁니다.
 * 처음 설치할 때: API.gs의 OPTIONAL_ACTIONS에 'getInboxKeys', 'sendMsgMail' (자동 배포가 설정되어 있으면 저장소에 올리면 끝)
 */

var MSG_MAIL_SHEET = '메시지메일';
var MSG_MAIL_HEADERS = ['보낸일시', '학년', '반', '번호', '이름', '이메일', '내용', '음성(초)', '풀이', '보낸선생님', '결과'];
var MSG_MAIL_SENDER = '수학 연산 선생님 메시지';
var MSG_MAIL_LINK = 'https://leejk37.github.io/math/';
var MSG_VOICE_MAX = 400000;   // 녹음 글자 수 (20초 녹음은 약 13만 자)

function getInboxKeys(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var who = reportVerify_(auth && auth.idToken);
    if (!reportAllowed_(reportScopeOf_(who), req.grade, req.classNum)) throw reportErr_('이 학급에 메시지를 보낼 권한이 없습니다.');
    var emails = taskEmails_(normGrade_(req.grade), String(req.classNum).trim());
    if (!emails) throw reportErr_("'" + TASK_ROSTER_SHEET + "' 탭에서 학년·반·번호·이메일 칸을 찾지 못했습니다.");
    var keys = {};
    Object.keys(emails).forEach(function (num) { keys[num] = msgKey_(emails[num]); });
    return { status: 'success', keys: keys };
  });
}

function sendMsgMail(auth, req) {
  return reportGuard_(function () {
    req = req || {};
    var who = reportVerify_(auth && auth.idToken);
    if (!reportAllowed_(reportScopeOf_(who), req.grade, req.classNum)) throw reportErr_('이 학급에 메시지를 보낼 권한이 없습니다.');
    var g = normGrade_(req.grade), c = String(req.classNum).trim(), num = String(req.num || '').trim();
    var emails = taskEmails_(g, c);
    var email = emails ? (emails[num] || '') : '';
    if (!email) throw reportErr_('학생명부에 ' + num + '번 학생의 이메일이 없습니다.');
    var dom = function (e) { return String(e).toLowerCase().split('@')[1] || ''; };
    if (dom(email) !== dom(who)) throw reportErr_('학교 메일(@' + dom(who) + ')이 아닌 주소로는 보내지 않습니다: ' + num + '번');
    if (MailApp.getRemainingDailyQuota() < 1) throw reportErr_('오늘 보낼 수 있는 메일 수를 다 썼습니다.');

    var name = String(req.name || '').slice(0, 20);
    var text = String(req.text || '').trim().slice(0, 200);
    var where = [String(req.day || ''), String(req.op || ''), String(req.level || ''), req.q ? '문제 ' + Number(req.q) : '']
      .filter(function (x) { return x; }).join(' ');
    var sec = Math.round(Number(req.voiceSec) || 0);

    var opt = { to: email, name: MSG_MAIL_SENDER,
      subject: '[선생님 메시지] ' + (name ? name + ' 학생에게' : num + '번 학생에게') + (sec ? ' 🎤' : ''),
      body: (name ? name : num + '번') + ' 학생, 선생님이 메시지를 보냈어요.\n\n' +
        (where ? '📌 ' + where + '\n\n' : '') +
        '💬 ' + text + '\n\n' +
        (sec ? '🎤 선생님 음성 메시지(' + sec + '초)가 붙어 있어요. 아래 첨부 파일을 눌러 들어 보세요.\n\n' : '') +
        '👉 진단시스템에 로그인하면 첫 화면에서 ' + (where ? '내가 푼 풀이와 함께 ' : '') + '다시 볼 수 있어요: ' + MSG_MAIL_LINK };

    var v = String(req.voice || '');
    if (v) {
      if (v.length > MSG_VOICE_MAX) throw reportErr_('녹음이 너무 깁니다.');
      var m = v.match(/^data:(audio\/[\w.+-]+)[^,]*;base64,(.+)$/);
      if (!m) throw reportErr_('녹음을 읽지 못했습니다.');
      var ext = /mp4|m4a|aac/.test(m[1]) ? 'm4a' : /ogg/.test(m[1]) ? 'ogg' : 'webm';
      opt.attachments = [Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], '선생님_음성메시지.' + ext)];
    }

    var result = '보냄';
    try { MailApp.sendEmail(opt); } catch (e) { result = '실패: ' + (e && e.message); }
    var sh = msgMailSheet_();
    sh.appendRow([new Date(), g, c, num, name, email, text, sec || '', where, taskWho_(who), result]);
    if (result !== '보냄') throw reportErr_('메일을 보내지 못했습니다: ' + result.replace(/^실패: /, ''));
    return { status: 'success', quota: MailApp.getRemainingDailyQuota() };
  });
}

/** 이메일 → Firebase 메시지함 키 (firebase.rules.json의 auth.token.email.toLowerCase().replace('.', ',')와 같아야 함) */
function msgKey_(email) { return String(email).trim().toLowerCase().split('.').join(','); }

function msgMailSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(MSG_MAIL_SHEET);
  if (!sh) {
    sh = ss.insertSheet(MSG_MAIL_SHEET);
    sh.getRange(1, 1, 1, MSG_MAIL_HEADERS.length).setValues([MSG_MAIL_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
