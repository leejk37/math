/*
 * config.js — 학교마다 바꾸는 값은 이 파일 한 곳뿐입니다.
 * API_URL: GAS 웹앱을 배포하고 받은 주소(…/exec)를 따옴표 안에 붙여 넣으세요.
 * (비워 두면 화면 주소 뒤에 ?api=웹앱주소 를 붙여 한 번 열었을 때 그 기기에 저장된 주소를 씁니다)
 *
 * FIREBASE: 교사용 실시간 현황판(live.html)을 쓸 때만 채웁니다.
 *   Firebase 콘솔 → 프로젝트 설정 → 일반 → 내 앱 → 'SDK 설정 및 구성'의 firebaseConfig 내용을 그대로 붙여 넣으세요.
 *   비워 두면 현황판 전송은 꺼지고, 기존 기능(시트 저장)은 그대로 작동합니다.
 *   apiKey는 비밀번호가 아닙니다. 데이터 보호는 Firebase '규칙'이 맡습니다.
 *
 * TIME_ZONE: 현황판의 '오늘' 날짜 기준입니다.
 */
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxfDr2EDd03v1QN243gqGj1WNCbHgn5uncSh6QGPJqix9LCgF-7xWECYYqwRUlwD4hhBg/exec',

  FIREBASE: {
    apiKey: 'AIzaSyDzOBpJcqWcyQ-7qi4zTj_nxn7Gvrv6WOM',
    authDomain: 'math-live-e522a.firebaseapp.com',
    databaseURL: 'https://math-live-e522a-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'math-live-e522a',
    appId: '1:569121499911:web:0b1ecbcdb22823cf29b3a2'
  },

  TIME_ZONE: 'Asia/Seoul',

  // 학생이 로그인하면 처음 열 영역. 키는 '학년' 또는 '학년-반'(반이 학년보다 먼저), 값은 영역 이름:
  //   add 덧셈 · sub 뺄셈 · mul 곱셈 · div 나눗셈 · mix5 혼합계산 · range5 수의 범위·어림 · h100 100칸 · gugu 구구단
  //   frac3 · frac4 · frac5 · dec5 · frac6 · dec6 (분수·소수)
  // 예) { '4': 'div' } → 4학년 모두 나눗셈,  { '4-2': 'div' } → 4학년 2반만 나눗셈
  DEFAULT_SCREEN: { '4': 'div' }
};

/*
 * 학급별 100칸 통과 시간 (2027-01-01): [이 날부터, 통과 시간(초)] — 날짜가 되면 저절로 바뀝니다. 적지 않은 학급은 180초.
 * until 다음 날부터는 다시 180초(새 학년). ★ gas/백칸.gs의 H100_CLASS_CUTS와 똑같이 적어야 합니다.
 */
window.H100_CLASS_CUTS = [
  { grade: '4', cls: '해반', until: '2027-02-28', steps: [
    ['2027-01-01', 175], ['2027-01-10', 170], ['2027-01-20', 165],
    ['2027-01-30', 160], ['2027-02-10', 155], ['2027-02-20', 150]
  ] }
];
// 그 학급의 그 날짜(yyyy-MM-dd) 통과 시간(초). 따로 정한 것이 없으면 0
window.h100ClassCut = function (grade, cls, day) {
  var g = String(grade || '').replace(/[^0-9]/g, ''), c = String(cls || '').trim().replace(/반$/, ''), v = 0;
  window.H100_CLASS_CUTS.forEach(function (r) {
    if (r.grade !== g || r.cls.replace(/반$/, '') !== c || !day || day > r.until) return;
    r.steps.forEach(function (s) { if (day >= s[0]) v = s[1]; });
  });
  return v;
};
