/**
 * mathwork.js — ✏️ 풀이 과정 실시간 보기 · 오류 위치 진단 · 풀이 기록 (2026-12-01)
 *
 * 학생 화면(index.html)에서 칸에 숫자를 넣을 때마다
 *  ① 그 문제 카드의 모양(칸과 값)을 Firebase 실시간 DB  work/날짜/학년_반/번호/세션  에 보냅니다 (0.4초 묶음)
 *     → 선생님 현황판(live.html)에서 학생을 누르면 세로셈이 채워지는 모습을 그대로 봅니다.
 *  ② 칸마다 정답과 맞대어 오류 단계를 가립니다.
 *     나눗셈: 몫·곱·빼기·내림·나머지·검산 / 곱셈: O의 자리 곱·올림 안 더함·올림·두 곱 더하기
 *     덧셈·뺄셈: O의 자리 더하기(빼기)·받아올림·받아내림·모으기·가르기·10 만들기 등
 *     처음 틀린 단계를 '원인 오류'로 봅니다(그 뒤 칸은 앞 실수에 이어진 것일 수 있음).
 *  ③ [시각, 칸, 값] 입력 순서를 모아 두었다가 제출할 때 시트의 '풀이과정' 탭에 문항마다 한 줄로 남깁니다.
 *
 * 실시간 전송은 실패해도 학생 화면·채점·시트 저장에 영향이 없습니다(조용히 넘어감).
 * 쓰는 곳: index.html (나눗셈 2026-12-01, 곱셈·덧셈·뺄셈 2026-12-01 추가).
 *   덧셈·뺄셈은 그 단계 채점 함수를 화면 색을 바꾸지 않고 돌려 칸마다 맞음/틀림을 받아 오므로,
 *   새 단계를 만들어도 채점 함수가 markSubCell(칸, 맞음)을 부르기만 하면 진단이 따라옵니다.
 * Firebase 규칙: 'work' 노드 (학생은 자기 세션만 쓰기, 읽기는 teachers 목록의 선생님만)
 */
(function () {
  'use strict';

  var A = null;          // 지금 풀고 있는 한 회(세션)의 상태
  var LAST = null;       // 마지막으로 제출한 풀이 기록 (서버 저장이 실패해 다시 제출할 때 그대로 다시 보냄)
  var LOG_MAX = 600;     // 문항 하나에 남기는 입력 기록 최대 개수
  var WAIT = 400;        // 실시간 전송을 묶는 시간(ms)

  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }

  /* ---------- 카드 모양 찍기 ----------
   * 카드에 표 하나뿐이면 { t:1, rows } (나눗셈·세로셈)
   * 그 밖에는 { t:2, toks } — 글자·입력칸·표를 나온 순서대로 (가로셈 "34 + 58 =" 뒤 답 칸, 모으기·가르기, 혼합 계산)
   *   toks 한 개: [글자] · [값, 4, 칸 이름] · ['', 32, rows](표) · [수, 64](주어진 수 상자) · ['', 128](줄 바꿈) · [이름, 512](풀이 줄 이름)
   *            · ['', 2048, 작은 svg 글자](분수·소수 페이지의 그림)
   * 칸 표시(f): 1 가로 실선 · 2 나눗셈 괄호 · 4 입력칸 · 8 받아올림·받아내림 칸(작게) · 16 사선(빌려준 자리) · 1024 곱 줄의 자릿값 0 칸(점선)
   */
  function cellFlags(td) {
    var st = td.getAttribute('style') || '', cn = td.className || '', f = 0;
    if (/border-bottom:\s*2px solid/.test(st) || /add-vline-cell/.test(cn)) f |= 1;   // 가로 실선
    if (/border-right:\s*2px solid/.test(st)) f |= 2;                                 // 나눗셈 괄호
    if (/carry-cell|carry-row-cell/.test(cn)) f |= 8;                                 // 받아올림·받아내림 칸(작게)
    var sl = td.querySelector('[id*="_slash"]');
    if (sl && sl.style.display === 'block') f |= 16;                                  // 빌려준 자리 사선
    return f;
  }
  function tableRows(tbl, keyOf, fr) {
    return Array.prototype.map.call(tbl.rows, function (tr) {
      return Array.prototype.map.call(tr.cells, function (td) {
        var f = cellFlags(td), inp = td.querySelector('input');
        if (fr) {   // 분수·소수 세로셈(m423-common.js의 .vt): 가로 실선 = td.ln, 받아올림·받아내림 칸 = input.carry/.borrow
          if (/\bln\b/.test(td.className || '')) f |= 1;
          if (inp && /\b(carry|borrow)\b/.test(inp.className || '')) f |= 8;
        }
        if (inp && /_z\d+$/.test(inp.id)) f |= 1024;                                       // 곱 줄의 자릿값 0 칸 (점선, 학생이 씀)
        if (inp) return [inp.value, f | 4, keyOf(inp.id) || ''];
        return [td.textContent.replace(/\s+/g, ' ').trim(), f];
      });
    });
  }
  /* ---------- 분수 그림(svg)을 현황판용으로 작게 (2026-12-18) ----------
   * 막대·원·모눈 같은 그림을 도형·색만 남긴 짧은 svg 글자로 바꿈. 색은 화면에 그려진 색(getComputedStyle)이라
   * 학생이 색칠한 칸도 그대로 보임. 점선·커서·이름표 같은 속성은 뺌.
   * 너무 길면(100칸 모눈 등) 색칠한 조각·글자만 남기고 바깥 테두리를 하나 그림 → 그래도 길면 '' (현황판에 🖼)
   */
  var PIC_TAGS = { rect: ['x', 'y', 'width', 'height', 'rx'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'],
    line: ['x1', 'y1', 'x2', 'y2'], path: ['d'], polygon: ['points'], polyline: ['points'],
    text: ['x', 'y', 'font-size', 'text-anchor', 'font-weight'] };
  var PIC_MAX = 3200;    // 그림 하나 최대 글자 수 (수직선 눈금 30여 개가 들어가게)
  function picHex(c) {
    if (!c || c === 'none') return 'none';
    var m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
    if (!m) return '#cccccc';                                    // url(#무늬) 같은 것은 회색으로
    if (m[4] !== undefined && Number(m[4]) === 0) return 'none';  // 투명
    return '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + Number(v).toString(16)).slice(-2); }).join('');
  }
  function picNum(v) {   // 소수는 한 자리까지, 따옴표·괄호 같은 글자는 뺌
    return String(v).replace(/[^-#\w .,%]/g, '').replace(/-?\d*\.\d+/g, function (x) { return String(Math.round(parseFloat(x) * 10) / 10); });
  }
  function svgMini(svg, room) {
    var vb = svg.getAttribute('viewBox');
    if (!vb) { var bb = svg.getBoundingClientRect(); vb = '0 0 ' + Math.round(bb.width) + ' ' + Math.round(bb.height); }
    vb = picNum(vb);
    var els = Array.prototype.slice.call(svg.querySelectorAll('*'));
    function build(lite) {
      var out = '';
      els.forEach(function (el) {
        var tag = el.tagName.toLowerCase(), keys = PIC_TAGS[tag];
        if (!keys || el.closest('defs, clipPath, mask, pattern')) return;
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        var fill = picHex(cs.fill), stroke = picHex(cs.stroke), isLine = tag === 'line' || tag === 'polyline';
        if (lite && !isLine && tag !== 'text' && (fill === 'none' || fill === '#ffffff')) return;   // 줄일 때: 색칠 안 한 조각은 뺌
        var a = '<' + tag;
        keys.forEach(function (k) { var v = el.getAttribute(k); if (v != null && v !== '') a += ' ' + k + "='" + picNum(v) + "'"; });
        if (!isLine) a += " fill='" + fill + "'";                                  // 선은 칠할 것이 없음
        if (stroke !== 'none' && tag !== 'text' && (isLine || !lite)) {             // 줄일 때도 선(눈금 등)의 색은 남김
          var sw = parseFloat(cs.strokeWidth) || 1;
          a += " stroke='" + stroke + "'" + (sw !== 1 ? " stroke-width='" + picNum(String(sw)) + "'" : '');
        }
        if (tag === 'text') a += '>' + el.textContent.trim().slice(0, 12).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</text>';
        else a += '/>';
        out += a;
      });
      if (lite) {
        var v = vb.split(/[\s,]+/);
        out += "<rect x='" + v[0] + "' y='" + v[1] + "' width='" + v[2] + "' height='" + v[3] + "' fill='none' stroke='#1e293b' stroke-width='2'/>";
      }
      return "<svg viewBox='" + vb + "'>" + out + '</svg>';
    }
    // 줄인 그림 (2026-12-20, 4학년 분수·소수 8~15단계의 100칸 모눈·수직선·막대): 칸마다 그리지 않고
    //   ① 같은 색으로 칠한 칸은 이어 붙여 큰 네모 몇 개로, ② 칸이 30개 이하이면 칸 테두리를 선 하나(path)로,
    //   ③ 눈금·모눈 선은 색·굵기가 같은 것끼리 선 하나(path)로 → 100칸 모눈도 1천~2천 자 안
    function compact() {
      var rects = [], lines = {}, rest = '', n = function (v) { return Math.round((parseFloat(v) || 0) * 10) / 10; };
      els.forEach(function (el) {
        var tag = el.tagName.toLowerCase();
        if (!PIC_TAGS[tag] || el.closest('defs, clipPath, mask, pattern')) return;
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        var fill = picHex(cs.fill), stroke = picHex(cs.stroke), sw = n(parseFloat(cs.strokeWidth) || 1);
        if (tag === 'rect') {
          rects.push({ x: n(el.getAttribute('x')), y: n(el.getAttribute('y')), w: n(el.getAttribute('width')), h: n(el.getAttribute('height')), fill: fill });
        } else if (tag === 'line') {
          if (stroke === 'none') return;
          var k = stroke + '|' + sw;
          var x1 = n(el.getAttribute('x1')), y1 = n(el.getAttribute('y1')), x2 = n(el.getAttribute('x2')), y2 = n(el.getAttribute('y2'));
          // 눈금(세로선)은 'M x y V y2', 가로선은 'M x y H x2'로 짧게
          lines[k] = (lines[k] || '') + 'M' + x1 + ' ' + y1 + (x1 === x2 ? 'V' + y2 : y1 === y2 ? 'H' + x2 : 'L' + x2 + ' ' + y2);
        } else {
          var a = '<' + tag;
          PIC_TAGS[tag].forEach(function (kk) { var v = el.getAttribute(kk); if (v != null && v !== '') a += ' ' + kk + "='" + picNum(v) + "'"; });
          if (tag !== 'polyline') a += " fill='" + fill + "'";
          if (stroke !== 'none' && tag !== 'text') a += " stroke='" + stroke + "'" + (sw !== 1 ? " stroke-width='" + sw + "'" : '');
          if (tag === 'text') a += '>' + el.textContent.trim().slice(0, 12).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</text>';
          else a += '/>';
          rest += a;
        }
      });
      var big = rects.filter(function (r) { return r.w * r.h > 0; });
      var cells = big.length > 1 ? big.slice() : [];
      // 칠한 칸: 색마다 세로로 이어 붙이고, 그다음 가로로 이어 붙임
      var out = '', byFill = {};
      big.forEach(function (r) { if (r.fill !== 'none' && r.fill !== '#ffffff') (byFill[r.fill] = byFill[r.fill] || []).push({ x: r.x, y: r.y, w: r.w, h: r.h }); });
      var near = function (a, b) { return Math.abs(a - b) < 0.6; };
      Object.keys(byFill).forEach(function (f) {
        var l = byFill[f].sort(function (a, b) { return a.x - b.x || a.y - b.y; }), v = [];
        l.forEach(function (r) { var p = v[v.length - 1]; if (p && near(p.x, r.x) && near(p.w, r.w) && near(p.y + p.h, r.y)) p.h = n(p.h + r.h); else v.push(r); });
        v.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
        var hz = [];
        v.forEach(function (r) { var p = hz[hz.length - 1]; if (p && near(p.y, r.y) && near(p.h, r.h) && near(p.x + p.w, r.x)) p.w = n(p.w + r.w); else hz.push(r); });
        hz.forEach(function (r) { out += "<rect x='" + r.x + "' y='" + r.y + "' width='" + r.w + "' height='" + r.h + "' fill='" + f + "'/>"; });
      });
      if (cells.length && cells.length <= 30) {   // 막대처럼 칸이 적으면 칸 테두리도 (몇 칸인지 셀 수 있게)
        out += "<path d='" + cells.map(function (r) { return 'M' + r.x + ' ' + r.y + 'h' + r.w + 'v' + r.h + 'h' + n(-r.w) + 'z'; }).join('') + "' fill='none' stroke='#94a3b8'/>";
      }
      Object.keys(lines).forEach(function (k) { var p = k.split('|'); out += "<path d='" + lines[k] + "' fill='none' stroke='" + p[0] + "'" + (p[1] !== '1' ? " stroke-width='" + p[1] + "'" : '') + '/>'; });
      out += rest;
      if (!cells.length || cells.length > 30) {
        var v = vb.split(/[\s,]+/);
        if (big.length > 30) out += "<rect x='" + v[0] + "' y='" + v[1] + "' width='" + v[2] + "' height='" + v[3] + "' fill='none' stroke='#1e293b' stroke-width='2'/>";
      }
      return "<svg viewBox='" + vb + "'>" + out + '</svg>';
    }
    var lim = Math.min(PIC_MAX, room);
    var s = build(false);
    if (s.length > lim) s = compact();
    if (s.length > lim) s = build(true);
    return s.length > lim ? '' : s;
  }
  // fr: 분수·소수 페이지(frac-kit.js)에서 부를 때 true —
  //   분수(.fraction)는 [ '', 256, [분자 toks, 분모 toks] ]로, 고른 단추(.choice-btn.selected)는 입력칸처럼,
  //   고른 라디오는 ✔ 상자로, 그림(svg)은 🖼로, 화면에 안 보이는 것(힌트 상자 등)은 뺌, 식·문장 줄마다 줄 바꿈
  var FR_BREAK = '.digit-cards, .eq, .q-text, .q-small, .row, .cmp-row, .line1, .pick-v, .place-wrap, .big-num, p, li, h3, h4, .equation-view, .method-selector';
  var FR_SEL = '.fraction, .fi, .frac-part';
  function fracParts(f) {
    var kid = function (sel) { return Array.prototype.filter.call(f.children, function (c) { return c.matches(sel); })[0]; };
    var nu = kid('.num, .frac-num'), de = kid('.den, .frac-den');
    // 분자·분모 중 한쪽만 이름이 있으면(예: 4215·4216의 '분자는 입력칸, 분모는 정해진 수') 나머지는 위·아래 자리로 찾음
    //   그동안 이 경우 분자 칸을 빠뜨려 현황판에 분자가 안 보였음 (2026-12-17)
    var ks = Array.prototype.filter.call(f.children, function (c) { return !c.matches('i, .frac-line, .line, hr'); });
    if (!nu) nu = ks[0] !== de ? ks[0] : null;
    if (!de) de = ks.length > 1 && ks[ks.length - 1] !== nu ? ks[ks.length - 1] : null;
    return [nu, de];
  }
    function snapshot(card, keyOf, fr) {
    if (!card) return null;
    var tables = 0, picRoom = 4000;   // 카드 하나에 넣는 그림 글자 수 (풀이 전체가 6000자로 잘리므로)
    function walk(node, toks) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { var s = n.nodeValue.replace(/ /g, ' ').replace(/\s+/g, ' ').trim(); if (s) toks.push([s]); return; }
        if (n.nodeType !== 1) return;
        if (fr) {
          if (n.matches('.quiz-number, .hint-btn, .hint-box, .fk-hidden')) return;
          if (n.matches('.choice-btn')) {
            // 단추 글자: 분수는 '1/12'처럼 빗금으로(글자만 이으면 '112'가 됨, 2026-12-18),
            //   말풍선 고르기(4234 문제 5 등)의 말한 사람 이름 뒤에는 「: 」 (2026-12-20)
            var cl = n.cloneNode(true);
            cl.querySelectorAll('.who').forEach(function (w) { w.textContent = w.textContent.trim() + ': '; });
            cl.querySelectorAll(FR_SEL).forEach(function (f) {
              var p = fracParts(f);
              f.replaceWith(' ' + (p[0] ? p[0].textContent.trim() : '') + '/' + (p[1] ? p[1].textContent.trim() : ''));
            });
            var bt = cl.textContent.replace(/\s+/g, ' ').trim();
            if (n.classList.contains('selected')) toks.push([bt, 4, keyOf(n.id) || '']);
            else {
              // 고르지 않은 단추도 보냄(2026-12-20): 그전에는 고른 것만 보내 학생이 고르기 전에는 현황판에 아무것도 안 보였음
              //   4096 = 고르지 않은 보기, 8192 = 그 가운데 정답(묶음의 data-ans와 단추의 data-v가 같음) — 현황판에서 선생님만 봄
              var gp = n.closest('.choice-group');
              var ok = gp && gp.hasAttribute('data-ans') && n.hasAttribute('data-v') && String(gp.getAttribute('data-ans')) === String(n.getAttribute('data-v'));
              toks.push([bt, 4096 | (ok ? 8192 : 0)]);
            }
            return;
          }
          if (n.tagName === 'INPUT' && (n.type === 'radio' || n.type === 'checkbox')) { if (n.checked) toks.push(['✔', 64]); return; }
          // 풀이 방법 고르기(4215·4216 '받아내림 / 가분수 변환'): 고른 방법 이름만 '✔ 받아내림'처럼 보냄 (2026-12-17)
          if (n.tagName === 'LABEL' && n.closest('.method-selector')) {
            var rb = n.querySelector('input[type=radio]');
            if (rb && rb.checked) toks.push(['✔ ' + n.textContent.trim(), 64]);
            return;
          }
          if (n.getClientRects && !n.getClientRects().length && n.tagName !== 'INPUT') return;   // 숨긴 것
          if (n.tagName === 'CANVAS') { toks.push(['🖼']); return; }
          if (n.tagName === 'svg' || n.tagName === 'SVG') {   // 그림은 작은 svg로 (2026-12-18, 그전에는 🖼 하나)
            var pic = svgMini(n, picRoom);
            if (pic) { picRoom -= pic.length; toks.push(['', 2048, pic]); } else toks.push(['🖼']);
            return;
          }
          if (n.matches(FR_SEL)) {   // 분수: .fraction(.num/.den) · .fi(span, i, span) · .frac-part(.frac-num/.frac-den)
            var pr = fracParts(n), a = [], b = [];
            if (pr[0]) walk({ childNodes: [pr[0]] }, a);
            if (pr[1]) walk({ childNodes: [pr[1]] }, b);
            toks.push(['', 256, [a, b]]);
            return;
          }
        }
        if (n.matches('.question-num, .help-bar, button, script, style, svg, .divw-sep')) return;
        if (n.matches('.divw-lab')) {   // 나눗셈 문제 5 풀이 칸의 줄 이름('1. 몫 구하기 :')은 따로 한 줄 (현황판에서 작은 글씨)
          if (toks.length && toks[toks.length - 1][1] !== 128) toks.push(['', 128]);
          toks.push([n.textContent.replace(/\s*:\s*$/, '').trim(), 512]); toks.push(['', 128]);
          return;
        }
        if (n.tagName === 'TABLE') { tables++; toks.push(['', 32, tableRows(n, keyOf, fr)]); return; }
        if (n.tagName === 'INPUT') { toks.push([n.value, 4, keyOf(n.id) || '']); return; }
        if (n.matches('.number-tile, .static-box, .digit-card')) { toks.push([n.textContent.trim(), 64]); return; }   // 주어진 수·수 카드 (한 칸씩 상자로, 수 카드는 2026-12-20)
        if (/check-badge/.test(n.className)) { toks.push(['|']); }
        walk(n, toks);
        // 문제 줄·식 줄·모으기 가르기 줄은 줄을 바꿔 그림 (카드에 보이는 모양대로)
        //   분수 바로 옆에 그림이 붙어 있으면(.eq + 막대) 줄을 바꾸지 않고 한 줄로 (2026-12-18)
        var nx = n.nextElementSibling, picNext = fr && nx && /^svg$/i.test(nx.tagName);
        if (!picNext && n.matches(fr ? FR_BREAK : '.problem-display, .formula-row, .tree-row, .div-hexpr, .divw-line, .divw-unit') && toks.length && toks[toks.length - 1][1] !== 128) toks.push(['', 128]);
      });
    }
    var toks = [];
    walk(card, toks);
    while (toks.length && toks[toks.length - 1][1] === 128) toks.pop();
    if (tables === 1 && toks.length === 1) return { t: 1, rows: toks[0][2] };   // 표만 있는 카드 (나눗셈·세로셈)
    return { t: 2, toks: toks };
  }

  /* ---------- Firebase ---------- */
  function fbReady() {
    if (!A || !window.liveConnect) return null;
    if (!A.conn) {
      var c = window.liveConnect();
      if (!c) return null;
      A.conn = c.then(function (fb) {
        var d = fb.d, s = A.stu;
        var base = 'work/' + window.liveToday() + '/' + window.liveKey(s.grade) + '_' + window.liveKey(s.classNum) + '/' + window.liveKey(s.num);
        var ref = d.push(d.ref(fb.db, base));
        A.fb = fb; A.ref = ref;
        return d.set(ref, { uid: String(fb.uid || ''), op: A.o.op.slice(0, 40), level: A.o.level.slice(0, 120), done: false, at: d.serverTimestamp() })
          .then(function () { return fb; });
      });
      A.conn.catch(function (e) { if (window.console) console.warn('풀이 실시간 전송 준비 실패:', e && e.message); });
    }
    return A.conn;
  }

  function flush(done) {
    var a = A;
    if (!a) return Promise.resolve();
    clearTimeout(a.timer);
    var qs = Array.from(a.dirty); a.dirty.clear();
    var conn = fbReady();
    if (!conn) return Promise.resolve();
    return conn.then(function (fb) {
      var d = fb.d, up = { at: d.serverTimestamp() };
      if (done) up.done = true;
      qs.forEach(function (q) {
        var g = snapshot(document.getElementById(a.o.cardId(q)), a.o.keyOf, a.o.frac);
        var dg = diag(a, q, !done);
        if (dg && done && a.results && String(a.results[q] || '').toUpperCase() === 'O') {   // 맞은 문항의 비워 둔 풀이 줄은 빨강으로 안 보이게
          var ke = {}; Object.keys(dg.errs || {}).forEach(function (k) { if (dg.errs[k] !== '빈칸') ke[k] = dg.errs[k]; });
          dg = { ok: dg.ok, root: '', errs: ke, rk: [] };
        }
        up['p/' + q + '/g'] = JSON.stringify(g || {}).slice(0, 6000);
        up['p/' + q + '/x'] = String(a.o.problemText ? a.o.problemText(q) : '').slice(0, 40);
        up['p/' + q + '/e'] = JSON.stringify(dg ? { e: dg.errs, k: dg.rk } : {}).slice(0, 1000);
        up['p/' + q + '/r'] = String(dg && dg.root || '').slice(0, 10);
      });
      return d.update(a.ref, up);
    }).catch(function (e) { if (window.console) console.warn('풀이 실시간 전송 실패:', e && e.message); });
  }

  /* ---------- 진단 고르기 ----------
   * o.diagnose(q, live)      : 문항 하나를 통째로 진단 (나눗셈)
   * o.cells(q) + o.judge(el) : 칸마다 맞음/틀림/모름과 오류 유형을 받아 계산 순서대로 모음 (덧셈·뺄셈·곱셈)
   */
  function diag(a, q, live) {
    if (a.o.diagnose) return a.o.diagnose(q, live);
    if (!a.o.cells || !a.o.judge) return null;
    if (a.o.prepare) a.o.prepare(live);
    var errs = {}, root = '', rk = [], any = false, all = true;
    var cells = a.o.cells(q).filter(Boolean), lastFilled = -1, gapAfter = false;
    cells.forEach(function (el, n) { if (el.value !== '') lastFilled = n; });
    cells.forEach(function (el, n) { if (n > lastFilled && el.value === '') gapAfter = true; });
    cells.forEach(function (el, n) {
      var v = el.value;
      if (live && v === '') { all = false; return; }                                   // 아직 안 쓴 칸
      // 실시간: 문제 안에서 마지막으로 쓴 칸은 다음 칸으로 넘어갈 때까지 판정하지 않음 (10 만들기 짝, 받아올림 앞 칸 등)
      if (live && n === lastFilled && gapAfter) { all = false; return; }
      if (live && el === document.activeElement && el.maxLength > 1 && v.length < el.maxLength) { all = false; return; }   // 쓰고 있는 칸
      var j = a.o.judge(el, live, q);
      if (!j || j.ok == null) return;                                                  // 판정하지 않는 칸 (예: 두 곱이 함께 쓰는 받아올림 칸)
      any = true;
      if (j.ok) return;
      all = false;
      var k = a.o.keyOf(el.id);
      if (!k) return;
      errs[k] = j.type || '답';
      if (!root) { root = errs[k]; rk = [k]; }
    });
    return { ok: any && all, root: root, errs: errs, rk: rk };
  }

  /* ---------- 바깥에서 부르는 함수 ---------- */
  // o = { op, level, n(문항 수), cardId(q), keyOf(id) → 'step1_0' 같은 칸 이름, qOf(id) → 문항 번호, problemText(q),
  //       그리고 diagnose(q, live) → { ok, root, errs:{칸:유형}, rk:[원인 칸] }
  //       또는 cells(q) → 계산 순서대로 입력칸, judge(el, live, q) → { ok: true|false|null, type }, prepare(live) }
  //       grid: 문제판 요소를 주면 그 안의 모든 칸 입력을 알아서 기록 (handler를 고치지 않아도 됨)
  function start(o) {
    LAST = null;
    A = { o: o, t0: Date.now(), logs: [], dirty: new Set(), timer: null, conn: null,
      stu: o.stu || { grade: val('grade'), classNum: val('classNum'), num: val('studentNum') } };
    for (var i = 0; i < o.n; i++) { A.logs.push([]); A.dirty.add(i); }
    if (o.grid && !o.grid._mwListen) {
      o.grid._mwListen = true;
      o.grid.addEventListener('input', function (e) { if (e.target && e.target.tagName === 'INPUT') input(e.target); });
    }
  }

  // 덧셈·뺄셈: 각 단계가 만든 입력 순서 배열(= 계산 순서)을 받아 둠 (attachAddEvents·attachSubEvents에서 부름)
  var ORDER = [];
  function order(arr) { ORDER = Array.from(new Set(Array.prototype.slice.call(arr || []).filter(Boolean))); }
  // 이름(id) 없는 칸에 이름을 붙임: 카드 add-card-3-2 의 두 번째 칸 → add3_q2_in1
  function nameCells(prefix) {
    var seen = {};
    ORDER.forEach(function (el) {
      if (el.id) return;
      var card = el.closest('.math-card'), m = card && /-(\d+)$/.exec(card.id || '');
      if (!m) return;
      var q = m[1], n = seen[q] || 0;
      seen[q] = n + 1;
      el.id = prefix + '_q' + q + '_in' + n;
    });
  }
  function orderedIn(card) { return ORDER.filter(function (el) { return card && card.contains(el); }); }

  // 채점 함수를 '연습 삼아' 돌려 칸마다 맞음/틀림을 받아 옴 (덧셈·뺄셈 채점기는 칸마다 markSubCell(el, 맞음)을 부름)
  // 화면 색은 바꾸지 않음: 잠깐 markSubCell·markSubCard를 기록 함수로 바꿨다가 되돌림
  function dryGrade(fn) {
    var res = new Map();
    if (typeof fn !== 'function') return res;
    var m1 = window.markSubCell, m2 = window.markSubCard;
    try {
      window.markSubCell = function (el, ok) { if (el) res.set(el, !!ok); };
      window.markSubCard = function () {};
      fn();
    } catch (e) { if (window.console) console.warn('풀이 진단 실패:', e && e.message); }
    finally { window.markSubCell = m1; window.markSubCard = m2; }
    return res;
  }

  // 덧셈·뺄셈 칸의 오류 유형 (칸 종류와 자리로 이름 붙임)
  var PLACE = ['일', '십', '백', '천', '만'];
  function addSubType(el, op) {
    var id = el.id || '', cn = el.className || '', card = el.closest('.math-card');
    if (/carry/.test(cn)) return '받아올림';
    if (/sub-borrow-input/.test(cn)) return '받아내림';
    var verb = op === '뺄셈' ? '빼기' : '더하기';
    var m = /_ans_(\d+)$/.exec(id);
    if (m && card) {
      var w = card.querySelectorAll('input[id*="_ans_"]').length;
      return (PLACE[w - 1 - Number(m[1])] || '') + '의 자리 ' + verb;
    }
    if (/_t_ans$/.test(id)) return '십의 자리 ' + verb;
    if (/_u_ans$/.test(id)) return '일의 자리 ' + verb;
    if (/merge-ans/.test(cn)) return '모으기';
    if (/split-ans/.test(cn)) return '가르기';
    if (/_step1$/.test(id)) return '앞 계산';
    if (/_step2$/.test(id)) return '뒤 계산';
    if (/_final$/.test(id)) return '최종 답';
    if (/bg-green/.test(cn)) return '10 만들기';
    if (/ans-input/.test(cn)) {
      var prev = el.previousElementSibling, next = el.nextElementSibling;
      if (prev && /operator/.test(prev.className) && next && /=/.test(next.textContent)) return '□ 구하기';   // 7 + □ = 15
      return op === '뺄셈' ? '차 구하기' : '합 구하기';
    }
    if (/math-input/.test(cn)) return '남은 수';
    return '답';
  }

  // 덧셈·뺄셈 연결: start에 넘길 o를 만들어 줌
  //   op '덧셈'|'뺄셈', lv 단계, grid 문제판, grade 그 단계 채점 함수
  function addSub(op, lv, levelText, grid, grade) {
    var pre = (op === '뺄셈' ? 'sub' : 'add');
    var cards = Array.prototype.slice.call(grid.querySelectorAll('.math-card'));
    var marks = new Map();
    nameCells(pre + lv);
    return {
      op: op, level: levelText, n: cards.length, grid: grid,
      cardId: function (q) { return cards[q] ? cards[q].id : ''; },
      qOf: function (id) { var m = /_q(\d+)_/.exec(id); return m ? Number(m[1]) : null; },
      keyOf: function (id) { var m = /_q\d+_(.+)$/.exec(id || ''); return m ? m[1] : ''; },
      prepare: function () { marks = dryGrade(grade); },
      cells: function (q) { return orderedIn(cards[q]); },
      judge: function (el, live) {
        if (!marks.has(el)) return null;
        // 실시간: 받아올림·받아내림 칸에 0을 적었거나 비워 둔 것은 '없음'으로 같게 봄 → 쓴 칸만 판정
        return { ok: marks.get(el), type: addSubType(el, op) };
      },
      problemText: function (q) {
        var c = cards[q];
        if (!c) return '';
        var h = c.querySelector('.add-hexpr, .problem-display'), t = '';
        if (h && h.matches('.problem-display') && !h.querySelector('.operator'))   // 세 수 더하기: 3 2 8 → 3 + 2 + 8
          t = Array.prototype.map.call(h.querySelectorAll('.number-tile'), function (x) { return x.textContent.trim(); }).join(op === '뺄셈' ? ' − ' : ' + ');
        else if (h) {                                // 학생이 채우는 칸은 □로: 7 + □ = 15
          var cl = h.cloneNode(true);
          var blank = h.matches('.problem-display') ? ' □ ' : '';   // 가로셈 식의 받아내림 칸은 문제에서 뺌
          Array.prototype.forEach.call(cl.querySelectorAll('input'), function (x) { x.replaceWith(blank); });
          t = cl.textContent;
        }
        else {                                       // 세로셈: 입력칸 없는 줄(윗수, 연산 기호와 아랫수)을 이어 붙임
          var tb = c.querySelector('table');
          if (tb) t = Array.prototype.filter.call(tb.rows, function (tr) { return !tr.querySelector('input'); })
            .map(function (tr) { return tr.textContent.replace(/\s+/g, ''); }).filter(Boolean).join('');
        }
        var qn = c.querySelector('.question-num');
        if (!t.trim() && c.querySelector('.tree-container')) {   // 모으기 4, 3 → □ · 가르기 9 → □, 5 (빈칸 자리 그대로)
          var rows = Array.prototype.map.call(c.querySelectorAll('.tree-row'), function (r) {
            return Array.prototype.map.call(r.children, function (x) { return x.tagName === 'INPUT' ? '□' : x.textContent.trim(); }).join(', ');
          });
          t = rows.join(' → ');
        }
        if (!t.trim()) t = c.textContent.replace(qn ? qn.textContent : '', '');   // 혼합 계산 등: 카드의 글자
        return t.replace(/\s+/g, ' ').replace(/=\s*$/, '').trim().slice(0, 40);
      }
    };
  }

  function input(el) {
    var a = A;
    if (!a || !el || !el.id) return;
    var q = a.o.qOf(el.id), k = a.o.keyOf(el.id);
    if (q == null || q < 0 || q >= a.o.n || !k) return;
    var log = a.logs[q];
    if (log.length < LOG_MAX) log.push([Math.round((Date.now() - a.t0) / 100) / 10, k, el.value]);
    a.dirty.add(q);
    clearTimeout(a.timer);
    a.timer = setTimeout(function () { flush(false); }, WAIT);
  }

  // 입력칸이 아닌 것(고르기 단추·그림 칸 누르기)이 바뀐 문항: 칸 모양만 다시 보냄 (분수·소수 페이지)
  function touch(q) {
    var a = A;
    if (!a || q == null || q < 0 || q >= a.o.n) return;
    a.dirty.add(q);
    clearTimeout(a.timer);
    a.timer = setTimeout(function () { flush(false); }, WAIT);
  }

  // 제출할 때: 문항마다 { q, x, ok, root, errs, final, log } 를 돌려주고 실시간 세션을 '제출함'으로 닫음
  function finish(results) {
    var a = A;
    if (!a) return LAST;
    a.results = results;
    var out = [];
    for (var q = 0; q < a.o.n; q++) {
      var dg = diag(a, q, false);
      var ok = results && results[q] ? String(results[q]).toUpperCase() === 'O' : !!(dg && dg.ok);
      var root = dg && dg.root ? dg.root : '';
      if (!ok && !root) root = '빈칸·기타';
      var final = {};
      var card = document.getElementById(a.o.cardId(q));
      if (card) Array.prototype.forEach.call(card.querySelectorAll('input'), function (el) { var k = a.o.keyOf(el.id); if (k) final[k] = el.value; });
      var errs = dg ? dg.errs : {};
      if (ok) {   // 맞은 문항: 비워 둔 풀이 줄('빈칸')은 오류로 남기지 않음
        var keep = {}; Object.keys(errs).forEach(function (k) { if (errs[k] !== '빈칸') keep[k] = errs[k]; }); errs = keep;
      }
      out.push({ q: q + 1, x: a.o.problemText ? a.o.problemText(q) : '', ok: ok, root: ok ? '' : root,
        errs: errs, final: final, log: a.logs[q] });
      a.dirty.add(q);
    }
    flush(true);
    A = null;
    LAST = out;
    return out;
  }

  /* ---------- 곱셈 진단 ----------
   * 칸 이름: carry_c(받아올림, c열 위) · p1_c(일의 자리 곱) · p2_c(십의 자리 곱) · total_c(답). c는 0~4, 4가 일의 자리
   * 한 줄 곱셈(몇십몇×몇, 몇백몇십몇×몇, 몇×몇십몇): 자리마다 곱과 받아올림을 따라가며
   *   답 칸이 '받아올림을 더하지 않은 값'이면 '올림 안 더함', 아니면 'O의 자리 곱'
   * 부분곱 형식(1~3단계 1~3번, 9·10·12단계): 일의 자리 곱 · 십의 자리 곱 · 두 곱 더하기
   *   (두 자리 수를 곱하는 단계는 받아올림 칸이 두 곱에 함께 쓰여 받아올림은 판정하지 않음)
   */
  function mulPlan(i, p, lv) {
    var scaffold = lv <= 3 && i < 3, fb = (lv === 9 || lv === 10 || lv === 12), plan = {};
    function row(name, v, type) {
      var s = String(v);
      for (var c = 0; c < 5; c++) { var pos = c - (5 - s.length); if (pos >= 0) plan[name + '_' + c] = { e: Number(s[pos]), t: type, row: name, v: v }; }
    }
    if (scaffold || fb) {
      row('p1', p.p1, '일의 자리 곱'); row('p2', p.p2, '십의 자리 곱'); row('total', p.total, '두 곱 더하기');
      return plan;
    }
    var A, d, shift = 0;
    if (p.n2 < 10) { A = p.n1; d = p.n2; }
    else if (p.n1 < 10) { A = p.n2; d = p.n1; }
    else { A = p.n1; d = Math.floor(p.n2 / 10); shift = 1; }      // 몇십을 곱하는 단계(7·11단계)
    var a = String(A).split('').reverse().map(Number), cin = 0, cout = [], bare = [];
    a.forEach(function (x) { var pr = x * d + cin; bare.push((x * d) % 10); cout.push(Math.floor(pr / 10)); cin = Math.floor(pr / 10); });
    var s = String(p.total);
    for (var c = 0; c < 5; c++) {
      var pos = c - (5 - s.length);
      if (pos < 0) continue;
      var j = 4 - shift - c;
      plan['total_' + c] = { e: Number(s[pos]), t: (PLACE[4 - c] || '') + '의 자리 곱', row: 'total', v: p.total,
        cin: (j > 0 && j < a.length) ? cout[j - 1] : 0, bare: (j >= 0 && j < a.length) ? bare[j] : null };
    }
    if (shift === 0) for (var k = 0; k < 4; k++) { var jj = 3 - k; if (jj >= 0 && jj < a.length) plan['carry_' + k] = { e: cout[jj], t: '올림' }; }
    return plan;
  }
  function mulJudge(plan, q) {
    function rowVal(name) {
      var s = '', full = true;
      for (var c = 0; c < 5; c++) { var el = document.getElementById('mul_q' + q + '_' + name + '_' + c); if (el) { if (el.value === '') full = false; s += el.value; } }
      return full && s !== '' ? parseInt(s, 10) : null;
    }
    return function (el) {
      var m = /^mul_q\d+_(.+)$/.exec(el.id || ''), k = m ? m[1] : '', pl = plan[k];
      if (!pl || el.value === '') return null;
      var v = Number(el.value);
      if (pl.row) {
        var rv = rowVal(pl.row);
        if (rv !== null && rv === pl.v) return { ok: true };   // 십의 자리 곱의 일의 자리 0을 비운 경우는 칸마다 판정(빈칸은 판정하지 않음). '02010'처럼 밀지 않은 줄은 틀림 (2026-12-11)
      }
      if (v === pl.e) return { ok: true, type: pl.t };
      if (pl.cin > 0 && pl.bare !== null && v === pl.bare) return { ok: false, type: '올림 안 더함' };
      return { ok: false, type: pl.t };
    };
  }
  function mul(levelText, lv, grid, problems) {
    var plans = problems.map(function (p, i) { return mulPlan(i, p, lv); });
    return {
      op: '곱셈', level: levelText, n: problems.length, grid: grid,
      cardId: function (q) { return 'mul-card-' + q; },
      qOf: function (id) { var m = /^mul_q(\d+)_/.exec(id); return m ? Number(m[1]) : null; },
      keyOf: function (id) { var m = /^mul_q\d+_(.+)$/.exec(id || ''); return m ? m[1] : ''; },
      cells: function (q) { return typeof window.getMulFocusSequence === 'function' ? window.getMulFocusSequence(q) : []; },
      judge: function (el, live, q) { return plans[q] ? mulJudge(plans[q], q)(el) : null; },
      problemText: function (q) { return problems[q] ? problems[q].n1 + '×' + problems[q].n2 : ''; }
    };
  }

  /* ---------- 나눗셈 진단 ----------
   * 칸 이름: q_c(몫, 피제수 c번째 자리 위) · stepN_k(N번째 풀이 줄, 홀수=곱, 짝수=뺀 차+내린 수) · r 또는 r_0,r_1(나머지)
   *          7단계: q_0, r, chk_q, chk_p1, chk_p2, chk_r, chk_d (검산식)
   * 줄은 '칸 위치'가 아니라 '줄에 쓴 수'로 맞대어 봅니다(단계마다 칸 배치가 달라도 같은 방법으로 진단).
   */
  function divDiagnose(i, p, lv, live) {
    var pre = 'div_q' + i + '_';
    function has(k) { return !!document.getElementById(pre + k); }
    function raw(k) { var el = document.getElementById(pre + k); return el ? el.value : ''; }
    function num(ks) { var s = ks.map(raw).join(''); return s === '' ? null : parseInt(s, 10); }
    function full(ks) { return ks.every(function (k) { return raw(k) !== ''; }); }
    var items = [];
    function push(ks, type, ok) { items.push({ ks: ks, type: type, ok: ok }); }
    function eq(ks, exp) { var v = num(ks); return v === null ? null : v === exp; }

    var card = document.getElementById('div-card-' + i);
    if (lv === 7) {
      [['q_0', '몫', p.quotient], ['r', '나머지', p.remainder], ['chk_q', '검산', p.quotient],
        ['chk_p1', '검산', p.divisor * p.quotient], ['chk_p2', '검산', p.divisor * p.quotient],
        ['chk_r', '검산', p.remainder], ['chk_d', '검산', p.dividend]]
        .forEach(function (x) { if (has(x[0])) push([x[0]], x[1], eq([x[0]], x[2])); });
    } else if ((lv === 8 || lv === 9) && window.divPlan89 && card && card.querySelector('table')) {
      // 8·9단계: 화면과 같은 줄 계획으로 진단 (몫 가운데 0 자리는 곱·뺄셈 줄 없음)
      var plan = window.divPlan89(p), qi = 0;
      var qPush = function (upto) {
        while (qi < plan.qs.length && plan.qs[qi].idx <= upto) {
          var qq = plan.qs[qi++], kq = 'q_' + qq.idx;
          if (!has(kq)) continue;
          if (qq.exp === null) { if (raw(kq) !== '') push([kq], '몫', parseInt(raw(kq), 10) === 0); }
          else push([kq], '몫', raw(kq) === '' ? null : parseInt(raw(kq), 10) === qq.exp);
        }
      };
      plan.rows.forEach(function (row) {
        var ks = []; for (var c = 0; c < row.width; c++) if (has(row.key + '_' + c)) ks.push(row.key + '_' + c);
        if (row.kind === 'diff') {
          qPush(row.start !== undefined ? row.start : row.end - 1);   // 이 줄 앞에 쓰는 몫(0 포함)
          var w = num(ks);
          if (w === null) push(ks, '빼기', null);
          else if (w === row.exp) push(ks, '빼기', true);
          else push(ks, Math.floor(w / Math.pow(10, row.k)) !== row.rem ? '빼기' : '내림', false);
        } else {
          qPush(row.end);
          var v = num(ks);
          push(ks, '곱', v === null ? null : v === row.exp);
          for (var z = 0; z < (row.zeros || 0); z++) { var kz = row.key + '_z' + z; if (has(kz)) push([kz], '곱', raw(kz) === '' ? null : raw(kz) === '0'); }   // 자릿값 0 (2026-12-11)
        }
      });
      qPush(99);
      if (has('r')) push(['r'], '나머지', eq(['r'], p.remainder));
    } else if (lv === 1 || i === 4 || !(card && card.querySelector('table'))) {
      if (has('q_0')) push(['q_0'], '몫', eq(['q_0'], p.quotient));
      if (has('r')) push(['r'], '나머지', eq(['r'], p.remainder));
    } else {
      var digits = String(p.dividend).split('').map(Number), d = p.divisor;
      var rows = [];
      for (var s = 1; s <= 9; s++) {
        var ks = [];
        for (var c = 0; c < 4; c++) if (has('step' + s + '_' + c)) ks.push('step' + s + '_' + c);
        if (ks.length) rows.push(ks);
      }
      var cur = 0, started = false, ri = 0;
      digits.forEach(function (dg, idx) {
        cur = cur * 10 + dg;
        var qd = Math.floor(cur / d), k = 'q_' + idx, last = idx === digits.length - 1;
        if (!started && qd === 0 && !last) {               // 몫이 서지 않는 앞자리: 비우거나 0
          if (has(k) && raw(k) !== '') push([k], '몫', parseInt(raw(k), 10) === 0);
          return;
        }
        started = true;
        if (has(k)) push([k], '몫', raw(k) === '' ? null : parseInt(raw(k), 10) === qd);
        var prod = qd * d, rem = cur - prod;
        var pr = rows[ri++];
        if (pr) {
          var v = num(pr);
          if (v === null) push(pr, '곱', null);
          else {
            var ok = v === prod, extra = pr.length - String(prod).length;
            for (var z = 1; z <= extra && !ok; z++) if (v === prod * Math.pow(10, z)) ok = true;   // 자리 맞춘 0 허용
            push(pr, '곱', ok);
          }
          var rowKey = pr[0].replace(/_\d+$/, '');   // 곱 줄의 자릿값 0 칸 (2·3·4·5·6단계 몫 두 자리, 12·13단계) — 2026-12-11
          for (var z = 0; z < 3; z++) { var kz = rowKey + '_z' + z; if (has(kz)) push([kz], '곱', raw(kz) === '' ? null : raw(kz) === '0'); }
        }
        if (!last) {
          var dr = rows[ri++];
          if (dr) {
            var w = num(dr), next = digits[idx + 1];
            if (w === null) push(dr, '빼기', null);
            else if (w === rem * 10 + next) push(dr, '빼기', true);
            else push(dr, Math.floor(w / 10) !== rem ? '빼기' : '내림', false);
          }
        }
        cur = rem;
      });
      var rk = has('r') ? ['r'] : ['r_0', 'r_1'].filter(has);
      // 10~13단계(4학년): 마지막 뺄셈의 결과를 나머지 칸에 바로 쓰므로, 이 칸의 오류는 '빼기'로 봄 (2026-12-11)
      if (rk.length) push(rk, lv >= 10 ? '빼기' : '나머지', eq(rk, p.remainder));
    }

    var lastAns = -1;
    items.forEach(function (it, n) { if (it.ok !== null) lastAns = n; });
    var errs = {}, root = '', rootKs = [];
    items.forEach(function (it, n) {
      var type = it.type;
      if (it.ok === null) {
        // 비워 둔 줄(예: 나머지를 안 씀): 푸는 중에는 '아직 안 씀'이라 판정하지 않지만, 제출한 뒤에는 틀림 (2026-12-08)
        if (live) return;
        type = '빈칸';
      } else if (it.ok !== false) return;
      if (live && n === lastAns && !full(it.ks)) return;   // 쓰는 중인 마지막 줄은 아직 판정하지 않음
      if (!root) { root = type; rootKs = it.ks; }
      it.ks.forEach(function (k) { if (!errs[k]) errs[k] = type; });
    });
    return { ok: items.length > 0 && items.every(function (it) { return it.ok === true; }),
      root: root, errs: errs, rk: rootKs };
  }

  window.MathWork = { start: start, input: input, touch: touch, fracParts: fracParts, finish: finish, snapshot: snapshot, divDiagnose: divDiagnose,
    order: order, addSub: addSub, mul: mul, dryGrade: dryGrade, mulPlan: mulPlan,
    diagnose: function (q, live) { return A ? diag(A, q, !!live) : null; } };   // 확인용: 지금 문항 진단
})();
