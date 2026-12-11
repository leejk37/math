/**
 * fixup.js — ✏️ 틀린 문제 고쳐 풀기 · 반성 (2026-12-11, 덧셈 전 단계부터)
 *
 * 제출하고 채점한 뒤 틀린 문제가 있으면
 *  ① 맞은 문제 칸은 잠그고, 틀린 문제 카드 아래에 「왜 틀렸을까요?」 고르기 단추와 직접 쓰는 칸을 붙입니다.
 *  ② 학생이 틀린 문제를 고치고 이유를 고른 뒤 [다시 채점하기]를 누르면 그 단계 채점 함수를 다시 돌립니다.
 *     맞게 고친 문제는 「✔ 고쳤어요」로 바뀌고 잠깁니다. 못 고친 문제는 다시 고칠 수 있습니다.
 *  ③ 다시 채점할 때마다 서버(GAS 고쳐풀기.gs → 시트 '고쳐풀기' 탭)에 문항별로 저장합니다.
 *     처음 점수(종합평가결과)는 바꾸지 않습니다.
 *  선생님은 실시간 현황판(live.html)의 「✏️ 고쳐 풀기·반성」에서 반 학생들의 틀린 문제와 반성을 한눈에 봅니다.
 *
 * 쓰는 법(index.html): 제출 저장이 끝난 뒤
 *   FixUp.begin({ op:'덧셈', level, grid, grade: 채점함수, results, work, score, color, after: 패널을 붙일 요소 })
 *   다른 단계·다시 풀기로 넘어갈 때 FixUp.end()
 */
(function () {
  'use strict';

  var REASONS = {
    '덧셈': ['받아올림을 안 적었어요', '받아올림을 더하지 않았어요', '더하기 셈을 잘못했어요', '자리를 잘못 맞췄어요',
      '급하게 풀었어요', '문제를 잘못 봤어요', '잘 모르겠어요'],
    '뺄셈': ['받아내림을 안 했어요', '받아내린 뒤 1 작은 수를 안 썼어요', '빼기 셈을 잘못했어요', '큰 수에서 작은 수를 거꾸로 뺐어요',
      '급하게 풀었어요', '문제를 잘못 봤어요', '잘 모르겠어요']
  };
  var S = null;

  function css() {
    if (document.getElementById('fx-style')) return;
    var st = document.createElement('style');
    st.id = 'fx-style';
    st.textContent =
      '.fx-box{margin-top:10px;padding:8px;border-top:2px dashed #fca5a5;text-align:left}' +
      '.fx-t{font-size:13px;font-weight:bold;color:#b91c1c;margin-bottom:6px}' +
      '.fx-chips{display:flex;flex-wrap:wrap;gap:4px}' +
      '.fx-chip{font-size:12px;padding:4px 8px;border-radius:14px;border:1px solid #cbd5e1;background:#fff;color:#334155;cursor:pointer;line-height:1.3}' +
      '.fx-chip.on{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:bold}' +
      '.fx-memo{width:100%;box-sizing:border-box;margin-top:6px;font-size:13px;padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px}' +
      '.fx-st{font-size:12px;margin-top:6px;color:#64748b}' +
      '.fx-done .fx-t{color:#15803d}.fx-done{border-top-color:#86efac}' +
      '.fx-panel{margin-top:14px;padding:12px 14px;border:2px solid #fca5a5;background:#fff7ed;border-radius:10px;display:flex;flex-wrap:wrap;align-items:center;gap:10px}' +
      '.fx-panel.ok{border-color:#86efac;background:#f0fdf4}' +
      '.fx-msg{flex:1;min-width:220px;font-size:14px;line-height:1.5;color:#7c2d12}' +
      '.fx-panel.ok .fx-msg{color:#166534}' +
      '.fx-go{padding:10px 18px;font-size:15px;font-weight:bold;border:none;border-radius:8px;color:#fff;cursor:pointer}' +
      '.fx-go:disabled{background:#94a3b8 !important;cursor:default}' +
      '.fx-need{outline:3px solid #f59e0b;outline-offset:2px;border-radius:10px}';
    document.head.appendChild(st);
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // 카드에 학생이 쓴 답 → '63 (받아올림 1)' / 그 밖의 칸은 차례대로 '3, 7'
  function answerText(card) {
    var ins = Array.prototype.slice.call(card.querySelectorAll('input'));
    var ans = ins.filter(function (el) { return /_ans_\d+$/.test(el.id); })
      .sort(function (a, b) { return Number(/_ans_(\d+)$/.exec(a.id)[1]) - Number(/_ans_(\d+)$/.exec(b.id)[1]); });
    var carry = ins.filter(function (el) { return /carry/.test(el.className) && el.value !== '' && el.value !== '0'; });
    if (ans.length) {
      var t = ans.map(function (el) { return el.value === '' ? '□' : el.value; }).join('').replace(/^0+(?=\d)/, '');
      return t + (carry.length ? ' (받아올림 ' + carry.map(function (el) { return el.value; }).join(',') + ')' : '');
    }
    return ins.map(function (el) { return el.value === '' ? '□' : el.value; }).join(', ');
  }

  // '45 + 8' 같은 식이면 바른 답을 계산해 둠 (현황판에서 바로 비교)
  function rightAnswer(x) {
    var m = /^\s*(\d+)\s*([+−-])\s*(\d+)\s*$/.exec(x || '');
    if (!m) return '';
    return String(m[2] === '+' ? Number(m[1]) + Number(m[3]) : Number(m[1]) - Number(m[3]));
  }

  function lock(card, on) {
    Array.prototype.forEach.call(card.querySelectorAll('input'), function (el) {
      el.readOnly = !!on;
      if (on) el.setAttribute('tabindex', '-1'); else el.removeAttribute('tabindex');
    });
  }

  function cardsOf(grid) { return Array.prototype.slice.call(grid.querySelectorAll('.math-card')); }

  function begin(o) {
    end();
    var res = (o.results || []).map(function (r) { return String(r).trim().toUpperCase() === 'O'; });
    var cards = cardsOf(o.grid);
    var wrong = [];
    res.forEach(function (ok, q) { if (!ok && cards[q]) wrong.push(q); });
    if (!wrong.length) return;
    css();
    var work = Array.isArray(o.work) ? o.work : [];
    S = { o: o, cards: cards, items: {}, sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), busy: false };

    cards.forEach(function (card, q) { if (res[q]) lock(card, true); });
    var reasons = REASONS[o.op] || REASONS['덧셈'];
    wrong.forEach(function (q) {
      var card = cards[q], w = work[q] || {};
      var it = S.items[q] = { q: q + 1, x: w.x || '', root: w.root || '', first: answerText(card), why: [], memo: '', fixed: false, tries: 0, now: '' };
      it.right = rightAnswer(it.x);
      var box = document.createElement('div');
      box.className = 'fx-box';
      box.innerHTML = '<div class="fx-t">🤔 왜 틀렸을까요? (골라 보세요)</div><div class="fx-chips">' +
        reasons.map(function (r) { return '<button type="button" class="fx-chip">' + esc(r) + '</button>'; }).join('') +
        '</div><input class="fx-memo" maxlength="60" placeholder="직접 써도 돼요" autocomplete="off"><div class="fx-st">틀린 칸을 고친 뒤 아래 [다시 채점하기]를 눌러요.</div>';
      card.appendChild(box);
      it.box = box;
      Array.prototype.forEach.call(box.querySelectorAll('.fx-chip'), function (b) {
        b.addEventListener('click', function () {
          if (it.fixed) return;
          b.classList.toggle('on');
          it.why = Array.prototype.map.call(box.querySelectorAll('.fx-chip.on'), function (x) { return x.textContent; });
          card.classList.remove('fx-need');
        });
      });
      var memo = box.querySelector('.fx-memo');
      memo.addEventListener('input', function () { it.memo = memo.value.trim(); if (it.memo) card.classList.remove('fx-need'); });
      memo.addEventListener('keydown', function (e) { e.stopPropagation(); });   // 문제 칸 이동 키와 섞이지 않게
    });

    var panel = document.createElement('div');
    panel.className = 'fx-panel';
    panel.id = 'fx-panel';
    panel.innerHTML = '<div class="fx-msg"></div><button type="button" class="fx-go" style="background:' + (o.color || '#2563eb') + '">✏️ 다시 채점하기</button>';
    (o.after && o.after.parentNode ? o.after : o.grid).insertAdjacentElement('afterend', panel);
    S.panel = panel;
    S.go = panel.querySelector('.fx-go');
    S.go.addEventListener('click', regrade);
    msg('틀린 문제 <b>' + wrong.length + '개</b>를 고쳐 보세요. 문제마다 <b>왜 틀렸는지</b> 고르거나 쓴 뒤 [다시 채점하기]를 누르면 선생님께 저장돼요.<br><small>처음 점수는 바뀌지 않아요.</small>');
    var first = cards[wrong[0]];
    if (first && first.scrollIntoView) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function msg(html, ok) { if (!S) return; S.panel.querySelector('.fx-msg').innerHTML = html; S.panel.classList.toggle('ok', !!ok); }

  function open() { return S ? Object.keys(S.items).map(Number).filter(function (q) { return !S.items[q].fixed; }) : []; }

  function regrade() {
    if (!S || S.busy) return;
    var todo = open();
    var need = todo.filter(function (q) { var it = S.items[q]; return !it.why.length && it.memo.length < 2; });
    if (need.length) {
      need.forEach(function (q) { S.cards[q].classList.add('fx-need'); });
      S.cards[need[0]].scrollIntoView({ behavior: 'smooth', block: 'center' });
      msg('⚠️ 문제 ' + need.map(function (q) { return q + 1; }).join(', ') + '번은 <b>왜 틀렸는지</b> 먼저 골라 주세요.');
      return;
    }
    var r = null;
    try { r = S.o.grade(); } catch (e) { if (window.console) console.warn('다시 채점 실패:', e); }
    if (!r || !Array.isArray(r.results)) { msg('다시 채점하지 못했어요. 선생님께 알려 주세요.'); return; }
    var nowFixed = [];
    todo.forEach(function (q) {
      var it = S.items[q], card = S.cards[q];
      it.tries++;
      it.now = answerText(card);
      if (String(r.results[q] || '').toUpperCase() === 'O') {
        it.fixed = true; nowFixed.push(q + 1);
        lock(card, true);
        it.box.classList.add('fx-done');
        it.box.querySelector('.fx-t').textContent = '✔ 고쳤어요! (이유: ' + (it.why.concat(it.memo ? [it.memo] : []).join(', ')) + ')';
        it.box.querySelector('.fx-chips').style.display = 'none';
        it.box.querySelector('.fx-memo').style.display = 'none';
        it.box.querySelector('.fx-st').textContent = '';
      } else {
        it.box.querySelector('.fx-st').innerHTML = '<b style="color:#b91c1c">아직 틀렸어요.</b> 빨간 칸을 다시 살펴봐요. (다시 채점 ' + it.tries + '번)';
      }
    });
    // 맞은 문제 카드 색은 그대로, 잠금 유지
    var left = open();
    if (left.length) msg((nowFixed.length ? '👍 ' + nowFixed.join(', ') + '번을 고쳤어요! ' : '') + '아직 <b>' + left.map(function (q) { return q + 1; }).join(', ') + '번</b>이 남았어요. 다시 고쳐 봐요.');
    else msg('🎉 틀린 문제를 모두 고쳤어요! 반성한 내용이 선생님께 저장돼요.', true);
    save(!left.length);
  }

  function save(allDone) {
    var o = S.o, s = S;
    var items = Object.keys(s.items).map(function (k) {
      var it = s.items[k];
      return { q: it.q, x: it.x, right: it.right, first: it.first, root: it.root, fixed: it.fixed, now: it.now, tries: it.tries, why: it.why, memo: it.memo };
    });
    var val = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var data = { sid: s.sid, grade: val('grade'), classNum: val('classNum'), studentNum: val('studentNum'), name: val('studentName'),
      operation: o.op, level: o.level, firstScore: o.score, items: items };
    if (!window.callApi) return;
    s.busy = true; s.go.disabled = true; s.go.textContent = '저장 중...⏳';
    window.callApi('submitReflection', [data]).then(function () {
      if (S !== s) return;
      s.go.textContent = allDone ? '✔ 저장했어요' : '✏️ 다시 채점하기';
      s.go.disabled = !!allDone;
    }).catch(function (e) {
      if (S !== s) return;
      s.go.textContent = '✏️ 다시 채점하기'; s.go.disabled = false;
      msg('저장하지 못했어요: ' + esc(e && e.message ? e.message : e) + '<br>잠시 뒤 [다시 채점하기]를 한 번 더 눌러 주세요.');
    }).then(function () { if (S === s) s.busy = false; });
  }

  function end() {
    if (!S) return;
    if (S.panel && S.panel.parentNode) S.panel.parentNode.removeChild(S.panel);
    S.cards.forEach(function (c) { lock(c, false); c.classList.remove('fx-need'); });
    Object.keys(S.items).forEach(function (k) { var b = S.items[k].box; if (b && b.parentNode) b.parentNode.removeChild(b); });
    S = null;
  }

  window.FixUp = { begin: begin, end: end, active: function () { return !!S; } };
})();
