/**
 * mathwork.js — ✏️ 풀이 과정 실시간 보기 · 오류 위치 진단 · 풀이 기록 (2026-12-01)
 *
 * 학생 화면(index.html)에서 칸에 숫자를 넣을 때마다
 *  ① 그 문제 카드의 모양(칸과 값)을 Firebase 실시간 DB  work/날짜/학년_반/번호/세션  에 보냅니다 (0.4초 묶음)
 *     → 선생님 현황판(live.html)에서 학생을 누르면 세로셈이 채워지는 모습을 그대로 봅니다.
 *  ② 나눗셈은 칸마다 정답과 맞대어 오류 단계(몫·곱·빼기·내림·나머지·검산)를 가립니다.
 *     처음 틀린 단계를 '원인 오류'로 봅니다(그 뒤 칸은 앞 실수에 이어진 것일 수 있음).
 *  ③ [시각, 칸, 값] 입력 순서를 모아 두었다가 제출할 때 시트의 '풀이과정' 탭에 문항마다 한 줄로 남깁니다.
 *
 * 실시간 전송은 실패해도 학생 화면·채점·시트 저장에 영향이 없습니다(조용히 넘어감).
 * 쓰는 곳: index.html (나눗셈). 다른 영역도 start/input/finish 세 줄로 붙일 수 있게 만듦.
 * Firebase 규칙: 'work' 노드 (학생은 자기 세션만 쓰기, 읽기는 teachers 목록의 선생님만)
 */
(function () {
  'use strict';

  var A = null;          // 지금 풀고 있는 한 회(세션)의 상태
  var LAST = null;       // 마지막으로 제출한 풀이 기록 (서버 저장이 실패해 다시 제출할 때 그대로 다시 보냄)
  var LOG_MAX = 600;     // 문항 하나에 남기는 입력 기록 최대 개수
  var WAIT = 400;        // 실시간 전송을 묶는 시간(ms)

  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }

  /* ---------- 카드 모양 찍기 (표 = 칸 배열, 표가 없으면 글자·입력칸 순서) ---------- */
  function snapshot(card, keyOf) {
    if (!card) return null;
    var tbl = card.querySelector('table');
    if (tbl) {
      return { t: 1, rows: Array.prototype.map.call(tbl.rows, function (tr) {
        return Array.prototype.map.call(tr.cells, function (td) {
          var st = td.getAttribute('style') || '', f = 0;
          if (/border-bottom:\s*2px solid/.test(st)) f |= 1;              // 가로 실선
          if (/border-right:\s*2px solid/.test(st)) f |= 2;               // 나눗셈 괄호
          if (/carry-cell/.test(td.className)) f |= 8;                    // 받아올림 칸(작게)
          var inp = td.querySelector('input');
          if (inp) return [inp.value, f | 4, keyOf(inp.id) || ''];
          return [td.textContent.replace(/\s+/g, ' ').trim(), f];
        });
      }) };
    }
    var toks = [];
    (function walk(node) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) { var s = n.nodeValue.replace(/ /g, ' ').replace(/\s+/g, ' ').trim(); if (s) toks.push([s]); return; }
        if (n.nodeType !== 1) return;
        if (n.matches('.question-num, .help-bar, button, script, style')) return;
        if (n.tagName === 'INPUT') { toks.push([n.value, 4, keyOf(n.id) || '']); return; }
        if (/check-badge/.test(n.className)) { toks.push(['|']); }
        walk(n);
      });
    })(card);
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
        var g = snapshot(document.getElementById(a.o.cardId(q)), a.o.keyOf);
        var dg = a.o.diagnose ? a.o.diagnose(q, !done) : null;
        up['p/' + q + '/g'] = JSON.stringify(g || {}).slice(0, 6000);
        up['p/' + q + '/x'] = String(a.o.problemText ? a.o.problemText(q) : '').slice(0, 40);
        up['p/' + q + '/e'] = JSON.stringify(dg ? { e: dg.errs, k: dg.rk } : {}).slice(0, 1000);
        up['p/' + q + '/r'] = String(dg && dg.root || '').slice(0, 10);
      });
      return d.update(a.ref, up);
    }).catch(function (e) { if (window.console) console.warn('풀이 실시간 전송 실패:', e && e.message); });
  }

  /* ---------- 바깥에서 부르는 세 함수 ---------- */
  // o = { op, level, n(문항 수), cardId(q), keyOf(id) → 'step1_0' 같은 칸 이름, qOf(id) → 문항 번호,
  //       diagnose(q, live) → { ok, root, errs:{칸:유형}, rk:[원인 칸] }, problemText(q) }
  function start(o) {
    LAST = null;
    A = { o: o, t0: Date.now(), logs: [], dirty: new Set(), timer: null, conn: null,
      stu: { grade: val('grade'), classNum: val('classNum'), num: val('studentNum') } };
    for (var i = 0; i < o.n; i++) { A.logs.push([]); A.dirty.add(i); }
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

  // 제출할 때: 문항마다 { q, x, ok, root, errs, final, log } 를 돌려주고 실시간 세션을 '제출함'으로 닫음
  function finish(results) {
    var a = A;
    if (!a) return LAST;
    var out = [];
    for (var q = 0; q < a.o.n; q++) {
      var dg = a.o.diagnose ? a.o.diagnose(q, false) : null;
      var ok = results && results[q] ? String(results[q]).toUpperCase() === 'O' : !!(dg && dg.ok);
      var root = dg && dg.root ? dg.root : '';
      if (!ok && !root) root = '빈칸·기타';
      var final = {};
      var card = document.getElementById(a.o.cardId(q));
      if (card) Array.prototype.forEach.call(card.querySelectorAll('input'), function (el) { var k = a.o.keyOf(el.id); if (k) final[k] = el.value; });
      out.push({ q: q + 1, x: a.o.problemText ? a.o.problemText(q) : '', ok: ok, root: ok ? '' : root,
        errs: dg ? dg.errs : {}, final: final, log: a.logs[q] });
      a.dirty.add(q);
    }
    flush(true);
    A = null;
    LAST = out;
    return out;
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
      if (rk.length) push(rk, '나머지', eq(rk, p.remainder));
    }

    var lastAns = -1;
    items.forEach(function (it, n) { if (it.ok !== null) lastAns = n; });
    var errs = {}, root = '', rootKs = [];
    items.forEach(function (it, n) {
      if (it.ok !== false) return;
      if (live && n === lastAns && !full(it.ks)) return;   // 쓰는 중인 마지막 줄은 아직 판정하지 않음
      if (!root) { root = it.type; rootKs = it.ks; }
      it.ks.forEach(function (k) { if (!errs[k]) errs[k] = it.type; });
    });
    return { ok: items.length > 0 && items.every(function (it) { return it.ok === true; }),
      root: root, errs: errs, rk: rootKs };
  }

  window.MathWork = { start: start, input: input, finish: finish, snapshot: snapshot, divDiagnose: divDiagnose };
})();
