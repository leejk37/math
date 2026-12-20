/*
 * login.js — 진단 첫 화면(index.html)의 구글 로그인과 '평가자 선택' 자동 채우기
 *
 *  - '평가자 선택' 줄 맨 앞에 [🔑 구글 로그인] 버튼을 붙입니다.
 *  - 2026-12-02부터 로그인해야 학습할 수 있습니다.
 *      로그인 전 / 명부에 없는 계정 → 평가자 칸을 비우고 잠금 (진단 시작 불가, 서버도 저장을 거절)
 *      학생 → 학년·반·번호·이름을 채우고 잠금
 *      선생님(교사학급 시트) → 직접 고를 수 있음, 담임이면 학년·반을 미리 채움
 *  - 서버(GAS 계정.gs의 whoAmI)가 시트에서 누구인지 찾습니다. 저장할 때도 서버가 다시 확인합니다(learnCheck_).
 *  - 로그인 연결은 api.js의 window.loginAuth()를 함께 씁니다(Firebase 앱 이름 'student-login').
 *    실시간 현황판용 익명 로그인('live-report')과는 섞이지 않습니다.
 *  - config.js의 FIREBASE가 비어 있으면 버튼을 만들지 않고 예전처럼 직접 고릅니다.
 */
(function () {
  var SEL = ['grade', 'classNum', 'studentNum'];
  var am = null, auth = null, box = null, applied = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }

  ready(function () {
    var cfg = window.APP_CONFIG && window.APP_CONFIG.FIREBASE;
    var bar = $('grade') && $('grade').parentNode;
    if (!cfg || !cfg.apiKey || !bar) return;

    bar.style.flexWrap = 'wrap';
    box = document.createElement('span');
    box.id = 'loginBox';
    box.style.cssText = 'display:inline-flex;align-items:center;gap:8px;margin-right:10px;font-size:14px;color:#334155;';
    bar.insertBefore(box, bar.firstChild); // 로그인을 맨 앞에: 로그인하면 뒤의 선택 칸이 자동으로 채워짐
    show('<button type="button" disabled style="' + btnCss('#94a3b8') + '">🔑 로그인 준비 중…</button>');
    loginOn = true;
    closed();   // 로그인이 확인될 때까지 평가자를 고를 수 없음

    window.loginAuth().then(function (a) {
      am = a.am;
      auth = a.auth;
      am.onAuthStateChanged(auth, function (u) {
        reportAccess(false);
        if (u && !u.isAnonymous) identify(u); else signedOut();
      });
    }).catch(function () {
      show(tag('#fee2e2', '#991b1b', '로그인 기능을 불러오지 못했어요. 새로고침해 주세요'));
    });
  });

  // 진단 시작 버튼을 눌렀는데 학생이 비어 있을 때 보여 줄 말 (index.html의 시작 함수들이 부름)
  window.loginNeedMsg = function () {
    if (loginOn && !applied && !teacher) {
      if (loginState === 'none') return '학생명부에 없는 계정이에요. 로그아웃한 뒤 학교 계정(@cpe.es.kr)으로 다시 로그인해 주세요!';
      if (loginState === 'error') return '로그인을 확인하지 못했어요. 새로고침한 뒤 다시 로그인해 주세요!';
      return '먼저 맨 앞의 🔑 구글 로그인을 눌러 학교 계정으로 로그인해 주세요!';
    }
    return '학생 정보를 먼저 선택해주세요!';
  };
  var teacher = false, loginOn = false, loginState = 'out';
  // 로그인한 사람의 구글 증표(idToken) — 선생님 전용 기능(개선요청 목록 등)을 서버에 부를 때 씀
  window.loginToken = function () {
    return (auth && auth.currentUser) ? auth.currentUser.getIdToken() : Promise.reject(new Error('로그인이 필요합니다.'));
  };

  // 평가자 칸을 비우고 잠금 (로그인 전·명부에 없는 계정)
  function closed(state) {
    teacher = false;
    loginState = state || 'out';
    whenListReady(function () {
      if (applied || teacher) return;
      var n = $('studentNum');
      if (n && n.value) { n.value = ''; n.dispatchEvent(new Event('change')); }
    });
    lock('구글 로그인을 하면 자동으로 채워져요');
  }

  function btnCss(bg) {
    return 'font-size:15px;font-weight:bold;padding:6px 12px;border-radius:8px;border:none;cursor:pointer;color:#fff;background:' + bg + ';';
  }
  function show(html) { if (box) box.innerHTML = html; }
  // 교사 계정으로 로그인하면 📋 분석보고서 링크를 보이게 (index.html의 setReportAccess)
  function reportAccess(on) { if (window.setReportAccess) window.setReportAccess('login', on); }

  function signedOut() {
    if (typeof window.onInboxLogout === 'function') { try { window.onInboxLogout(); } catch (e) {} }   // 📬 메시지함 비우기 (같은 기기를 다른 학생이 쓸 때)
    if (typeof window.onTeacherLogout === 'function') { try { window.onTeacherLogout(); } catch (e) {} }
    if (typeof window.onStudentLogout === 'function') { try { window.onStudentLogout(); } catch (e) {} }
    teacher = false;
    markMine(null);
    applied = null;
    closed();
    show('<button type="button" id="loginBtn" style="' + btnCss('#2563eb') + '">🔑 구글 로그인</button>');
    $('loginBtn').onclick = function () {
      var p = new am.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      am.signInWithPopup(auth, p).catch(function (e) {
        if (e && e.code === 'auth/popup-closed-by-user') return;
        // 홈 화면에 설치한 앱 창에서 로그인 창이 막힐 때 (2026-12-20)
        var app = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
        if (app && e && /popup-blocked|operation-not-supported|web-storage-unsupported/.test(e.code || '')) {
          alert('앱 창에서 로그인 창을 열지 못했어요.\n앱을 닫고 다시 열어 로그인해 보세요. 그래도 안 되면 크롬(아이패드는 사파리)에서 열어 로그인해 주세요.\n(' + e.code + ')');
          return;
        }
        alert('로그인하지 못했습니다. 평가자를 직접 골라 주세요.\n(' + (e && e.message) + ')');
      });
    };
  }

  function logoutLink() {
    return ' <a href="#" id="logoutLink" style="color:#64748b;font-size:13px;">로그아웃</a>';
  }
  function bindLogout() {
    var a = $('logoutLink');
    if (a) a.onclick = function (ev) { ev.preventDefault(); am.signOut(auth); };
  }

  function identify(u) {
    show('<span>확인 중…</span>');
    u.getIdToken().then(function (t) {
      return window.callApi('whoAmI', [{ idToken: t }]);
    }).then(function (res) {
      if (!res || res.status === 'error') throw new Error((res && res.message) || '확인하지 못했습니다.');
      if (res.role === 'student') {
        whenListReady(function () {
          var ok = choose(res.grade, res.classNum, res.num);
          if (!ok) { closed(); show(tag('#fef3c7', '#92400e', '⚠ 명부와 맞지 않아요: ' + esc(res.grade + '학년 ' + res.classNum + ' ' + res.num + '번')) + logoutLink()); bindLogout(); return; }
          lock('로그인한 학생으로 고정되어 있어요');
          markMine(res.grade);
          applied = res;
          openDefaultScreen(res);
          // 학생 명부에도 있는 선생님 계정(예: 0번)도 관리자면 🔧 개선요청 알림을 받도록 — 판단은 서버가 이메일로 함
          if (typeof window.onTeacherLogin === 'function') { try { window.onTeacherLogin(res); } catch (e) {} }
          if (typeof window.onStudentLogin === 'function') { try { window.onStudentLogin(res); } catch (e) {} }   // 📌 오늘의 과제 (tasks.js)
          if (typeof window.onInboxLogin === 'function') { try { window.onInboxLogin(res, u); } catch (e) {} }   // 📬 선생님 메시지함 (inbox.js, 2026-12-20)
          show(tag('#dcfce7', '#166534', '🎒 ' + esc(res.grade + '학년 ' + res.classNum + ' ' + res.num + '번 ' + res.name)) + logoutLink());
          bindLogout();
        });
      } else if (res.role === 'teacher') {
        teacher = true;
        unlock();
        reportAccess(true);
        var h = res.homeroom || [];
        if (h.length) whenListReady(function () { choose(h[0].grade, h[0].classNum, null); });
        markMine(h.length ? h[0].grade : null);
        show(tag('#e0e7ff', '#3730a3', '👩‍🏫 ' + esc(h.length ? h.map(function (x) { return x.grade + '학년 ' + x.classNum; }).join(', ') + ' 담임' : '선생님')) + logoutLink());
        bindLogout();
        if (typeof window.onTeacherLogin === 'function') { try { window.onTeacherLogin(res); } catch (e) {} }   // 🔧 개선요청 알림 등 (index.html)
      } else {
        closed('none');
        show(tag('#f1f5f9', '#475569', esc(res.email) + ' — 학생명부에 없는 계정이에요. 학교 계정으로 다시 로그인하거나 선생님께 알려 주세요') + logoutLink());
        bindLogout();
      }
    }).catch(function (e) {
      closed('error');
      show(tag('#fee2e2', '#991b1b', '로그인을 확인하지 못했어요 — 새로고침하거나 다시 로그인해 주세요') + logoutLink());
      bindLogout();
      if (window.console) console.warn('로그인 확인 실패:', e && e.message);
    });
  }

  function tag(bg, fg, text) {
    return '<span style="background:' + bg + ';color:' + fg + ';padding:5px 10px;border-radius:8px;font-weight:bold;">' + text + '</span>';
  }

  // 학생명부를 불러와 반 목록이 채워질 때까지 기다림 (최대 20초)
  function whenListReady(fn) {
    var t0 = Date.now();
    (function wait() {
      var c = $('classNum');
      if (c && c.options.length > 0) return fn();
      if (Date.now() - t0 > 20000) return fn();
      setTimeout(wait, 200);
    })();
  }

  function setSel(id, v) {
    var s = $(id);
    if (!s) return false;
    v = String(v);
    if (![].some.call(s.options, function (o) { return o.value === v; })) return false;
    s.value = v;
    s.dispatchEvent(new Event('change'));
    return true;
  }

  function choose(grade, classNum, num) {
    if (!setSel('grade', grade)) return false;
    if (!setSel('classNum', classNum)) return false;
    // 대시보드의 학년·반도 같은 학급으로 맞춰 둠
    setSel('dashGrade', grade); setSel('dashClassNum', classNum);
    if (num == null) return true;
    return setSel('studentNum', num);
  }

  // 내 학년의 분수·소수 탭을 노랗게 강조 (자연수 탭은 모든 학년 공통이라 강조하지 않음)
  var MINE = { '3': ['btn-frac3'], '4': ['btn-frac4'], '5': ['btn-frac5', 'btn-dec5', 'btn-range5', 'btn-mix5'], '6': ['btn-frac6', 'btn-dec6'] };
  // 학생이 로그인하면 config.js의 DEFAULT_SCREEN에 정한 영역을 바로 엶 (예: 4학년 → 나눗셈)
  //   '학년-반'(예: '4-2')이 '학년'(예: '4')보다 먼저. 문제를 푸는 중(메뉴가 숨겨짐)이면 바꾸지 않음
  function openDefaultScreen(res) {
    var map = (window.APP_CONFIG && window.APP_CONFIG.DEFAULT_SCREEN) || {};
    var g = String(res.grade).replace(/\D/g, ''), c = String(res.classNum).replace(/\D/g, '');
    var scr = map[g + '-' + c] || map[g];
    var nav = $('nav-menu');
    if (!scr || typeof window.switchScreen !== 'function' || !$('screen-' + scr) || !$('btn-' + scr)) return;
    if (nav && getComputedStyle(nav).display === 'none') return;
    window.switchScreen(scr);
  }

  function markMine(grade) {
    [].forEach.call(document.querySelectorAll('#nav-menu .nav-btn.mine'), function (b) { b.classList.remove('mine'); b.title = ''; });
    (MINE[String(grade)] || []).forEach(function (id) { var b = $(id); if (b) { b.classList.add('mine'); b.title = '우리 학년 영역'; } });
  }

  function lock(why) {
    SEL.forEach(function (id) { var s = $(id); if (s) { s.disabled = true; s.title = why || ''; } });
  }
  function unlock() {
    SEL.forEach(function (id) { var s = $(id); if (s) { s.disabled = false; s.title = ''; } });
  }
})();
