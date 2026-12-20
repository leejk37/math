/*
 * m421-common.js — 4학년 2학기 1단원 '분수의 덧셈과 뺄셈'(M421) 공통 도우미
 *   4211 진분수의 덧셈 → 4212 대분수의 덧셈 → 4213 진분수의 뺄셈
 *   → 4214a 대분수의 뺄셈(자연수끼리·분수끼리) → 4214b 대분수의 뺄셈(가분수로 바꾸어)
 *
 * frac/m423-common.js(화면 모양·입력칸·채점)와 frac/m5f-common.js(분수 빈칸 F.fn·F.ff, 보기 F.one, F.gen)를
 * 그대로 쓰고, 4학년에 맞게 바꾼 것만 더합니다.  → 페이지에서 m423-common.js, m5f-common.js 다음에 불러 주세요.
 *  - 4학년은 분모가 같은 분수만 다루고 약분을 배우지 않으므로, 답칸(G.ans)은 약분하지 않은 모양 그대로입니다.
 *    (계산 결과가 가분수이면 대분수로 나타냄. 5학년 F.ans는 기약분수로 바꾸므로 쓰지 않음)
 *  - 분수 막대 그림: 덧셈(G.addBars, 두 가지 색), 뺄셈(G.subBar, 덜어 낸 칸에 ×)
 *
 * ※ 이 파일을 고치면 4211~4214b.html의 <script src="m421-common.js?v=…"> 의 v 값도 바꿔 주세요.
 */
(function () {
  var css = '' +
    '.fraction .num.expr{height:auto;min-height:32px;gap:4px;padding:4px 6px 6px}' +   // 분자 자리에 '□ + □' 같은 식
    '.fraction .num.expr .op{font-size:20px}' +
    '.paren{font-size:30px;font-weight:normal;color:#64748b;margin:0 1px}' +
    '.bar-legend{font-size:15px;color:#475569;font-weight:bold;display:flex;gap:16px;justify-content:center;flex-wrap:wrap}' +
    '.bar-legend i{display:inline-block;width:14px;height:14px;border:1.5px solid #475569;vertical-align:-2px;margin-right:4px}' +
    // (2026-12-20) 6단계(4215)와 같은 규칙: 한 화면에 더 많이 보이게 간격·숫자 크기를 줄임
    'body{padding:8px 16px}' +
    '.header-text{font-size:20px;margin:2px 0 4px}.sub-text{margin-bottom:6px}' +
    '.rule-box{padding:6px 14px;margin-bottom:2px}.rule-title{font-size:16px;margin-bottom:2px}.rule-line{font-size:14px;margin:2px 0;line-height:1.45}' +
    '.quiz-container{gap:8px;margin-bottom:8px}' +
    '.quiz-card{gap:6px}' +
    '.quiz-card.inline-q{padding-top:8px;padding-bottom:10px}' +
    '.inline-q>.quiz-number{top:10px}' +
    '.inline-q>.q-head{padding-right:170px;font-size:16px}' +
    '.inline-q>.hint-btn,.inline-q>.help-bar{top:8px;bottom:auto}' +
    '.q-text{font-size:16px;line-height:1.5}' +
    '.eq{font-size:18px}.fraction .num,.fraction .den{font-size:18px;height:26px;min-width:24px}' +
    '.mixed .whole{font-size:21px}' +
    '.ans-box{width:34px;height:28px;font-size:17px}' +
    '.fraction:has(.ans-box) .frac-line{min-width:40px}' +
    '.fraction .num:has(.ans-box){padding:2px 4px 3px}.fraction .den:has(.ans-box){padding:3px 4px 2px}' +
    '.qbox{padding:4px 14px}' +
    '.word{padding:6px 14px!important;font-size:15px}' +
    // (2026-12-20) <body class="row-cards"> 페이지(4214a·4214b): 6·7단계처럼 카드 한 줄 — 왼쪽 문제 번호, 가운데 식, 오른쪽 힌트·도움
    // 제목 옆 [📘 규칙 보기] (4211~4214b 모두)
    '.top-row{display:flex;align-items:center;justify-content:center;gap:8px 16px;flex-wrap:wrap;margin-bottom:6px}' +
    '.top-row .header-text{margin:0}' +
    '.rule-fold>summary{cursor:pointer;font-size:14px;font-weight:bold;color:#1d4ed8;background:#eff6ff;border:1.5px solid #93c5fd;border-radius:999px;padding:3px 12px;list-style:none}' +
    '.rule-fold>summary::-webkit-details-marker{display:none}' +
    '.rule-fold[open]{flex-basis:100%;text-align:center}.rule-fold[open]>summary{display:inline-block;margin-bottom:4px}' +
    '.row-cards .quiz-container{gap:6px}' +
    '.row-cards .quiz-card{flex-direction:row;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:6px 16px;padding:6px 12px!important;min-height:0}' +
    '.row-cards .quiz-card>.quiz-number{position:static;flex:0 0 auto}' +
    '.row-cards .quiz-card>.eq,.row-cards .quiz-card>.line1,.row-cards .quiz-card>.word{flex:1 1 auto;margin:0}' +
    '.row-cards .quiz-card>.word{flex:0 1 420px;font-size:14px;line-height:1.6!important}' +
    '.row-cards .quiz-card>.hint-btn,.row-cards .quiz-card>.help-bar{position:static;flex:0 0 auto;margin:0}' +
    '.row-cards .quiz-card>*{order:1}.row-cards .quiz-card>.quiz-number{order:0}.row-cards .quiz-card>.hint-btn{order:2;margin-left:auto}.row-cards .quiz-card>.help-bar{order:3}' +
    '.row-cards .quiz-card>.hint-box{flex-basis:100%;order:9}' +
    // (2026-12-20) 인지적으로 어려운 문제(넘어야 할 고비) 카드는 주황 배경: 페이지에서 카드에 'hurdle' 붙임
    '.quiz-card.hurdle{background:#ffedd5;border-color:#f97316}.quiz-card.hurdle.current{border-color:#3b82f6}' +
    '.row-cards .qbox{padding:2px 12px}.row-cards .line1{gap:8px 24px}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  // (2026-12-20) 6단계와 같은 규칙: 답 칸은 정답 자릿수만큼 쓰면 저절로 다음 칸, 빈칸에서 백스페이스는 앞 칸을 지움 (m423-common.js가 읽음)
  M.autoByAnswer = true;
  // 진단 모드로 열리면 첫 화면 위쪽(제목·학생 정보 줄)을 감춤
  if (window.FracKit && FracKit.isDiagnostic && FracKit.embedded) try { window.parent.postMessage({ type: 'frac-play' }, location.origin); } catch (e) {}

  var G = window.G = {};
  var OP = F.OP, EQ = '<span class="op">=</span>';
  G.EQ = EQ;
  G.PLUS = OP['+'];
  G.MINUS = OP['-'];

  /* ---------- 글자 ---------- */
  // 대분수(자연수가 0이면 진분수) 글자
  G.mx = function (w, n, d) { return w ? M.mixed(w, n, d) : M.frac(n, d); };
  // 보기·문장용 글자: '3/7', '2 1/5'
  G.t = function (w, n, d) { return (w ? w + ' ' : '') + n + '/' + d; };
  // 가분수 n/d → 대분수(약분 없이) 글자: '1 2/7', '5/7', '2'
  G.tm = function (n, d) {
    var w = Math.floor(n / d), r = n % d;
    if (!r) return String(w);
    return (w ? w + ' ' : '') + r + '/' + d;
  };
  // 분자 자리에 식(예: 5 − 2)을 쓴 분수
  G.exfrac = function (top, d) {
    return '<span class="fraction"><span class="num expr">' + top + '</span><span class="frac-line"></span><span class="den">' + d + '</span></span>';
  };
  G.par = function (inner) { return '<span class="paren">(</span>' + inner + '<span class="paren">)</span>'; };

  /* ---------- 답칸 (약분하지 않음) ---------- */
  // 결과 n/d (가분수일 수 있음)를 대분수로 쓰는 칸. 분모·분자 모두 빈칸 (분모끼리 더하는 실수를 찾기 위해)
  G.ans = function (n, d) {
    var w = Math.floor(n / d), r = n % d;
    if (!r) return M.box(w);
    return w ? '<span class="mixed"><span class="whole">' + M.box(w) + '</span>' + F.ff(r, d) + '</span>' : F.ff(r, d);
  };
  // 같은 칸이지만 분모는 보여 줌 (풀이 과정 줄에서)
  G.ansN = function (n, d) {
    var w = Math.floor(n / d), r = n % d;
    if (!r) return M.box(w);
    return w ? '<span class="mixed"><span class="whole">' + M.box(w) + '</span>' + F.fn(r, d) + '</span>' : F.fn(r, d);
  };
  // 식 = 답칸
  G.calc = function (left, n, d) { return '<div class="eq">' + left + EQ + G.ans(n, d) + '</div>'; };

  /* ---------- 그림 ---------- */
  var C1 = '#93c5fd', C2 = '#fdba74';
  function bar(d, fill, w) {
    var h = 34, cw = w / d, out = '<svg width="' + (w + 4) + '" height="' + (h + 4) + '" viewBox="0 0 ' + (w + 4) + ' ' + (h + 4) + '">';
    for (var i = 0; i < d; i++) {
      var x = 2 + i * cw, f = fill(i);
      out += '<rect x="' + x + '" y="2" width="' + cw + '" height="' + h + '" fill="' + (f.c || '#fff') + '" stroke="#475569" stroke-width="1.5"/>';
      if (f.x) out += '<path d="M' + (x + 5) + ' 7L' + (x + cw - 5) + ' ' + (h - 3) + 'M' + (x + cw - 5) + ' 7L' + (x + 5) + ' ' + (h - 3) + '" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round"/>';
    }
    return out + '</svg>';
  }
  // 덧셈 그림: 1을 d칸으로 나눈 막대에 a칸(파랑) 다음 b칸(주황). 합이 1보다 크면 막대가 2개
  G.addBars = function (d, a, b, w, labels) {
    w = w || 320;
    var n = Math.max(1, Math.ceil((a + b) / d)), out = '<div style="display:flex;flex-direction:column;gap:6px;align-items:center">';
    for (var k = 0; k < n; k++) {
      out += bar(d, function (i) { var p = k * d + i; return { c: p < a ? C1 : (p < a + b ? C2 : '') }; }, w);
    }
    out += '</div>';
    if (labels) out += '<div class="bar-legend"><span><i style="background:' + C1 + '"></i>' + labels[0] + '</span><span><i style="background:' + C2 + '"></i>' + labels[1] + '</span></div>';
    return out;
  };
  // 뺄셈 그림: a칸 색칠, 그중 끝의 b칸에 × (덜어 냄)
  G.subBar = function (d, a, b, w) {
    return bar(d, function (i) { return { c: i < a ? C1 : '', x: i >= a - b && i < a }; }, w || 320);
  };

  /* ---------- 문제 만들기 ---------- */
  // 분모가 d인 진분수 분자 두 개 (test로 조건)
  G.pair = function (dLo, dHi, test) {
    return F.gen(function () { var d = M.rand(dLo, dHi); return { d: d, a: M.rand(1, d - 1), b: M.rand(1, d - 1) }; }, test);
  };
})();
