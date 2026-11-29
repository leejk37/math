/**
 * 계정.gs — 구글 로그인으로 "누구인지" 알려 주기 (진단 첫 화면 index.html의 자동 선택용)
 *
 * 흐름: 화면에서 구글 로그인 → 로그인 증표(ID 토큰)를 보냄 → 보고서.gs의 reportVerify_로 이메일 확인
 *   1) 학생명부 시트의 '이메일' 열에 있으면  → 학생: 학년·반·번호·이름 (화면은 선택 칸을 잠금)
 *   2) 교사학급 시트의 '담임' 줄에 있으면    → 담임: 학년·반 (번호는 선생님이 고름)
 *   3) 교사학급의 '학년'·'전교'만 있으면     → 교사: 자동 선택 없음
 *   4) 어디에도 없으면                      → 없음: 지금처럼 직접 고름
 *
 * 학생 이메일은 '설정' 시트의 학교도메인으로 끝나는 계정만 인정합니다(학교도메인이 비어 있으면 검사하지 않음).
 * 이메일은 이 확인에만 쓰고 화면이나 Firebase로 보내지 않습니다(화면에는 로그인한 본인 이메일만 표시).
 */

function whoAmI(auth) {
  return reportGuard_(function () {
    var email = reportVerify_(auth && auth.idToken);
    var domain = String(getConfig()['학교도메인'] || '').trim().toLowerCase().replace(/^@/, '');

    // 1) 학생
    if (!domain || email.slice(-(domain.length + 1)) === '@' + domain) {
      var st = findStudentByEmail_(email);
      if (st) return { status: 'success', role: 'student', email: email, grade: st.grade, classNum: st.classNum, num: st.num, name: st.name };
    }

    // 2)·3) 교사
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_TEACHERS);
    var homeroom = [], isTeacher = false;
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
        if (String(r[0]).trim().toLowerCase() !== email) return;
        var role = String(r[1]).trim();
        if (role === '담임' && normGrade_(r[2]) && String(r[3]).trim()) {
          homeroom.push({ grade: normGrade_(r[2]), classNum: String(r[3]).trim() });
          isTeacher = true;
        } else if (role === '학년' || role === '전교') {
          isTeacher = true;
        }
      });
    }
    var admin = String(getConfig()['관리자이메일'] || '').trim().toLowerCase();
    if (admin && admin === email) isTeacher = true;
    if (isTeacher) return { status: 'success', role: 'teacher', email: email, homeroom: homeroom };

    return { status: 'success', role: 'none', email: email };
  });
}

/** 학생명부에서 이메일로 학생 찾기 (구분이 '교사'인 줄은 제외) */
function findStudentByEmail_(email) {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_STUDENTS);
  if (!sheet || sheet.getLastRow() < 2) return null;
  var data = sheet.getDataRange().getValues();
  var h = data[0];
  var eIdx = h.indexOf('이메일');
  if (eIdx === -1) return null;
  var gIdx = colIdx_(h, '학년', 0), cIdx = colIdx_(h, '반', 1), nIdx = colIdx_(h, '번호', 2), nameIdx = colIdx_(h, '이름', 3);
  var typeIdx = h.indexOf('구분');
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (String(r[eIdx]).trim().toLowerCase() !== email) continue;
    if (typeIdx !== -1 && String(r[typeIdx]).trim() === '교사') continue;
    return { grade: normGrade_(r[gIdx]), classNum: String(r[cIdx]).trim(), num: String(r[nIdx]).trim(), name: String(r[nameIdx]).trim() };
  }
  return null;
}