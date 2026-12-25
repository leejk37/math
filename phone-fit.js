/*
 * phone-fit.js — 스마트폰·태블릿 세로 화면에서 문제 칸이 잘리지 않게 배치 (2026-12-25)
 *  - 덧셈·뺄셈·곱셈·나눗셈 문제판(…-quizGrid)에만 적용.
 *  - 스마트폰(너비 700px 이하): 한 줄에 2문제씩 놓고, 식이 길어 반쪽에 안 들어가는 문제는 한 줄을 다 씀.
 *  - 그보다 넓은 화면: 5문제가 한 줄에 다 들어가면 그대로 두고, 잘릴 때만 위 3문제·아래 2문제로 나눔.
 *  - 되돌리려면 index.html 에서 phone-fit.js 를 부르는 줄만 지우면 됩니다.
 */
(function () {
  const PHONE = window.matchMedia('(max-width: 700px)');

  const st = document.createElement('style');
  st.textContent = `
    @media screen and (max-width: 700px) {
      .grid[id$="-quizGrid"] { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
      .grid[id$="-quizGrid"] > .math-card { margin-bottom: 0; min-width: 0; }
      .grid[id$="-quizGrid"] > .math-card.pf-wide { grid-column: 1 / -1; }
      /* 나눗셈 7단계(검산식): 나눗셈 줄 / 확인(검산) / 검산식 줄로 나눔 */
      .check-row-all { flex-wrap: wrap; gap: 6px 2px; font-size: 17px; }
      .check-row-all .check-badge { flex: 0 0 100%; box-sizing: border-box; text-align: center; }
      .check-row-all .step7-input { width: 30px !important; }
      .check-row-all .step7-input.is-remainder { width: 24px !important; }
      .check-row-all > :nth-child(n+6) { font-size: 15px; }
      /* 곱셈·나눗셈 위쪽 상자: 단계 / 안내 / 진행 시간을 위아래로 쌓음 */
      #mul-curriculumControls, #div-curriculumControls { grid-template-columns: minmax(0, 1fr) !important; row-gap: 8px; padding: 10px 14px !important; }
      #mul-timerGroup, #div-timerGroup { grid-column: 1 !important; grid-row: 3 !important; }
      #mul-workNote, #div-workNote { margin-top: 0 !important; }
      #mul-curriculumControls .ctrl-item label, #div-curriculumControls .ctrl-item label { white-space: nowrap; }
    }
    @media screen and (min-width: 701px) {
      .grid.pf-tab { grid-template-columns: repeat(6, minmax(0, 1fr)) !important; }
      .grid.pf-tab > .math-card { grid-column: span 2; margin-bottom: 0; min-width: 0; }
      .grid.pf-tab > .math-card:nth-child(4), .grid.pf-tab > .math-card:nth-child(5) { grid-column: span 3; }
    }`;
  document.head.appendChild(st);

  // 카드 안 내용이 실제로 차지하는 너비
  function contentWidth(card) {
    let l = Infinity, r = -Infinity;
    card.querySelectorAll('*').forEach(function (e) {
      const q = e.getBoundingClientRect();
      if (q.width) { l = Math.min(l, q.left); r = Math.max(r, q.right); }
    });
    return r > l ? r - l : 0;
  }

  function fit(grid) {
    const cards = [...grid.children].filter(function (c) { return c.classList.contains('math-card'); });
    if (!cards.length || !grid.getClientRects().length) return;
    grid.classList.remove('pf-tab');
    cards.forEach(function (c) {
      c.classList.remove('pf-wide');
      const m = c.querySelector('.mix-canvas'); if (m) m.style.zoom = '';
    });
    if (!PHONE.matches) {
      const over = grid.scrollWidth > grid.clientWidth + 1 || cards.some(function (c) { return contentWidth(c) > c.clientWidth; });
      if (cards.length === 5 && over) grid.classList.add('pf-tab');
      return;
    }

    const wide = cards.map(function (c) { return !!c.querySelector('.check-row-all') || contentWidth(c) > c.clientWidth - 4; });
    let left = true;   // 다음 문제가 왼쪽 자리인지
    cards.forEach(function (c, i) {
      const alone = left && (i === cards.length - 1 || wide[i + 1]);   // 짝이 없으면 한 줄을 다 씀
      if (wide[i] || alone) { c.classList.add('pf-wide'); left = true; } else left = !left;
    });
    // 뺄셈 9단계(세 수의 혼합계산) 그림은 크기가 정해져 있어 화면에 맞게 줄임
    cards.forEach(function (c) {
      const m = c.querySelector('.mix-canvas');
      if (m && m.offsetWidth > c.clientWidth - 8) m.style.zoom = String((c.clientWidth - 8) / m.offsetWidth);
    });
  }

  function start() {
    const grids = [...document.querySelectorAll('.grid[id$="-quizGrid"]')];
    const all = function () { grids.forEach(fit); };
    let wait = 0;
    const later = function () { cancelAnimationFrame(wait); wait = requestAnimationFrame(all); };
    const ob = new MutationObserver(later);   // 새 문제가 그려질 때마다 다시 맞춤
    grids.forEach(function (g) { ob.observe(g, { childList: true, subtree: true }); });
    let w = window.innerWidth;                // 글자판이 올라와 높이만 바뀔 때는 다시 맞추지 않음
    window.addEventListener('resize', function () { if (window.innerWidth !== w) { w = window.innerWidth; later(); } });
    all();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
