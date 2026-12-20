/*
 * app.js — 태블릿에서 앱처럼 쓰기 (2026-12-20)
 *
 *  1) 앱으로 설치: 첫 화면 위쪽에 [📲 앱 설치] 단추
 *       - 안드로이드 태블릿·크롬북·PC 크롬: 누르면 바로 '설치' 창이 뜸 → 홈 화면에 아이콘이 생기고 주소창 없이 열림
 *       - 아이패드(사파리): 설치 창을 띄울 수 없어 '공유 → 홈 화면에 추가' 안내를 보여 줌
 *       - 이미 앱으로 열었으면 단추가 보이지 않음
 *  2) 앱으로 열었을 때: 주소창·새로고침 단추가 없으므로 위쪽에 [🔄 새로고침] 단추를 붙임 (문제를 푸는 중이면 한 번 더 물어봄)
 *  3) 숫자 칸을 누르면 글자 자판 대신 숫자 자판이 뜨게 함 (덧셈·뺄셈·곱셈·나눗셈 세로셈 칸 등, 한두 자리 칸만)
 *  4) 문제를 푸는 동안에는 태블릿 화면이 저절로 꺼지지 않게 함 (지원하는 기기만, 문제를 다 풀면 원래대로)
 *  5) 빠르게 두 번 누를 때 화면이 확대되는 것을 막음 (두 손가락으로 벌려 확대하는 것은 그대로 됨)
 *  - 화면이나 문제를 저장해 두지는 않습니다(sw.js 참고). 새 버전은 예전처럼 바로 반영됩니다.
 */
(function () {
  'use strict';
  var me = document.currentScript && document.currentScript.src;
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  var installEvt = null;

  // ---- 서비스 워커 등록 (설치 조건) ----
  if ('serviceWorker' in navigator && me && window.isSecureContext) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(new URL('sw.js', me).href).catch(function () {});
    });
  }

  // ---- 공통 터치 설정 ----
  var css = document.createElement('style');
  css.textContent =
    'html{touch-action:manipulation;-webkit-text-size-adjust:100%;text-size-adjust:100%;}' +
    'button,a,.top-link,.nav-btn{-webkit-tap-highlight-color:rgba(0,51,102,.15);}' +
    '#appInstallOverlay{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:2000;display:flex;align-items:center;justify-content:center;}' +
    '#appInstallOverlay .box{background:#fff;border-radius:12px;padding:22px 24px;width:92%;max-width:460px;box-sizing:border-box;box-shadow:0 10px 40px rgba(0,0,0,.25);font-size:15px;color:#1e293b;line-height:1.7;}' +
    '#appInstallOverlay h3{margin:0 0 8px;color:#003366;}' +
    '#appInstallOverlay ol{margin:6px 0 14px;padding-left:22px;}' +
    '#appInstallOverlay button{font-size:16px;font-weight:bold;padding:8px 22px;border:none;border-radius:8px;background:#003366;color:#fff;cursor:pointer;}';
  (document.head || document.documentElement).appendChild(css);

  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  function $(id) { return document.getElementById(id); }

  // 문제를 푸는 중인지 (update-check.js와 같은 기준: 영역 탭이 숨겨져 있으면 푸는 중)
  function busy() {
    var nav = $('nav-menu');
    return !!nav && getComputedStyle(nav).display === 'none';
  }

  // ---- 1) 설치 단추 ----
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installEvt = e;
  });
  window.addEventListener('appinstalled', function () {
    installEvt = null;
    var b = $('appInstallBtn');
    if (b) b.style.display = 'none';
  });

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);   // iPadOS는 맥으로 보임
  }

  function guide() {
    var old = $('appInstallOverlay');
    if (old) old.remove();
    var steps = isIOS()
      ? '<ol><li><b>사파리</b>로 이 화면을 엽니다.</li><li>주소창 옆 <b>공유 단추(⬆)</b>를 누릅니다.</li>' +
        '<li><b>「홈 화면에 추가」</b>를 누르고 <b>추가</b>를 누릅니다.</li></ol>'
      : '<ol><li>크롬 오른쪽 위 <b>⋮ 메뉴</b>를 누릅니다.</li>' +
        '<li><b>「앱 설치」</b> 또는 <b>「홈 화면에 추가」</b>를 누릅니다.</li>' +
        '<li>메뉴에 없으면 이미 설치된 것입니다. 홈 화면(앱 목록)에서 <b>연산진단</b> 아이콘을 찾아 보세요.</li></ol>';
    var o = document.createElement('div');
    o.id = 'appInstallOverlay';
    o.innerHTML = '<div class="box"><h3>📲 앱으로 설치하기</h3>' + steps +
      '<div style="font-size:13px;color:#64748b;margin-bottom:12px;">설치하면 홈 화면의 <b>연산진단</b> 아이콘으로 주소창 없이 넓게 열려요.</div>' +
      '<div style="text-align:right;"><button type="button">알겠어요</button></div></div>';
    o.onclick = function (ev) { if (ev.target === o || ev.target.tagName === 'BUTTON') o.remove(); };
    document.body.appendChild(o);
  }

  function addTopLink(id, text, title, onClick) {
    var bar = document.querySelector('.top-links');
    if (!bar || $(id)) return null;
    var s = document.createElement('span');
    s.id = id;
    s.className = 'top-link';
    s.title = title;
    s.textContent = text;
    s.style.cssText = 'cursor:pointer;user-select:none;';
    s.onclick = onClick;
    bar.insertBefore(s, bar.firstChild);
    return s;
  }

  ready(function () {
    if (standalone) {
      // ---- 2) 앱 창의 새로고침 단추 ----
      addTopLink('appReloadBtn', '🔄 새로고침', '화면을 새로 불러와요', function () {
        if (busy() && !confirm('문제를 푸는 중이에요. 새로고침하면 지금 쓴 답이 사라질 수 있어요.\n그래도 새로고침할까요?')) return;
        location.reload();
      });
    } else {
      addTopLink('appInstallBtn', '📲 앱 설치', '태블릿 홈 화면에 앱처럼 설치해요', function () {
        if (installEvt) {
          var e = installEvt;
          installEvt = null;
          e.prompt();
          if (e.userChoice) e.userChoice.then(function (c) {
            if (c && c.outcome === 'accepted') { var b = $('appInstallBtn'); if (b) b.style.display = 'none'; }
          });
        } else {
          guide();
        }
      });
    }

    // ---- 3) 숫자 자판 ----
    numericAll(document);
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var added = list[i].addedNodes;
        for (var j = 0; j < added.length; j++) if (added[j].nodeType === 1) numericAll(added[j]);
      }
    }).observe(document.body, { childList: true, subtree: true });

    // ---- 4) 푸는 동안 화면 꺼짐 막기 ----
    var nav = $('nav-menu');
    if (nav && 'wakeLock' in navigator) {
      new MutationObserver(syncWake).observe(nav, { attributes: true, attributeFilter: ['style', 'class'] });
      document.addEventListener('visibilitychange', syncWake);
    }
  });

  // 한두 자리 숫자 칸(maxlength 1~3, 또는 세로셈 칸 .cell-input)에 숫자 자판을 붙임
  function numericAll(root) {
    var list = [];
    if (root.matches && root.matches('input')) list.push(root);
    if (root.querySelectorAll) list = list.concat(Array.prototype.slice.call(root.querySelectorAll('input')));
    list.forEach(function (el) {
      if (el.hasAttribute('inputmode') || el.readOnly) return;
      var t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t !== 'text') return;
      var ml = parseInt(el.getAttribute('maxlength'), 10);
      if (!((ml >= 1 && ml <= 3) || el.classList.contains('cell-input'))) return;
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('autocomplete', 'off');
      el.setAttribute('autocorrect', 'off');
      el.setAttribute('autocapitalize', 'off');
      el.setAttribute('spellcheck', 'false');
    });
  }

  var lock = null;
  function syncWake() {
    var want = busy() && document.visibilityState === 'visible';
    if (want && !lock) {
      navigator.wakeLock.request('screen').then(function (l) {
        lock = l;
        l.addEventListener('release', function () { if (lock === l) lock = null; });
        if (!busy()) { lock = null; l.release().catch(function () {}); }
      }).catch(function () {});
    } else if (!want && lock) {
      var l = lock; lock = null;
      l.release().catch(function () {});
    }
  }
})();
