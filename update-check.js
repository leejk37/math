/**
 * update-check.js — 새 버전 자동 적용 (2026-12-01)
 *
 * 문제: 새 코드를 배포해도 이미 열어 둔 학생 화면은 옛 코드 그대로 돌아감
 *       (예: 곱셈 풀이 과정 기능을 배포했는데, 배포 전에 연 화면에서 곱셈을 풀면 풀이 과정이 오지 않음)
 * 하는 일: 2분마다 서버의 이 페이지가 바뀌었는지 확인하고,
 *          바뀌었으면 문제를 풀고 있지 않을 때(단계 고르는 화면) 새 버전으로 다시 불러옴.
 *          문제를 푸는 중이면 기다렸다가 끝난 뒤에 바꿈 → 풀던 답이 사라지지 않음.
 *  - 비교: 서버 응답의 Last-Modified(배포 시각)를 지금 화면을 받은 시각(document.lastModified)과 비교,
 *          Last-Modified가 없으면 처음 확인한 ETag와 비교
 *  - 다시 불러오기 전에 이 페이지가 쓰는 같은 서버의 .js 파일을 새로 받아 브라우저 캐시를 바꿔 둠
 *    (GitHub Pages는 파일을 10분 동안 캐시하게 해서, 그냥 새로고침하면 옛 .js가 남을 수 있음)
 */
(function () {
  'use strict';
  if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
  var EVERY = 2 * 60000;
  var pageTime = Date.parse(document.lastModified) || 0;
  var firstTag = null, pending = false;

  function busy() {                         // 문제를 푸는 중: 메뉴가 숨겨져 있음
    var nav = document.getElementById('nav-menu');
    return !!nav && getComputedStyle(nav).display === 'none';
  }
  function head() {
    return fetch(location.pathname + '?v=' + Date.now(), { method: 'HEAD', cache: 'no-store' })
      .then(function (r) { return r.ok ? { lm: Date.parse(r.headers.get('last-modified') || '') || 0, tag: r.headers.get('etag') || '' } : null; })
      .catch(function () { return null; });
  }
  function sameOriginScripts() {
    return Array.prototype.map.call(document.scripts, function (s) { return s.src; })
      .filter(function (u) { try { return u && new URL(u).origin === location.origin; } catch (e) { return false; } });
  }
  function apply() {
    if (busy()) return;                     // 다음 확인 때 다시
    var files = sameOriginScripts().concat([location.pathname]);
    Promise.all(files.map(function (u) { return fetch(u, { cache: 'reload' }).catch(function () {}); }))
      .then(function () { location.reload(); });
  }
  function check() {
    if (document.visibilityState === 'hidden') return;
    if (pending) { apply(); return; }
    head().then(function (h) {
      if (!h) return;
      var newer = (h.lm && pageTime && h.lm - pageTime > 1000) ||
        (!h.lm && h.tag && firstTag !== null && h.tag !== firstTag);
      if (firstTag === null) firstTag = h.tag;
      if (newer) { pending = true; apply(); }
    });
  }
  setTimeout(check, 5000);
  setInterval(check, EVERY);
})();
