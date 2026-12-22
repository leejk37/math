/*
 * frac-kit.js — 분수·소수 단원 페이지 공통 도우미
 *
 * 각 분수 페이지(3162.html 등)는 원래 혼자 열리는 연습 앱입니다.
 * 이 파일을 붙이면 두 가지 방식으로 동작합니다.
 *  1) 진단 모드: 진단시스템(index.html)의 분수 탭에서 열렸을 때
 *     → 학생 정보 표시, 첫 입력에 타이머 시작, "제출 및 채점하기" → 구글 시트 저장 → 입력 잠금
 *  2) 연습 모드: 파일만 따로 열었을 때
 *     → 기록 없이 원래처럼 정답 확인·새 문제 사용
 *
 * 페이지 맨 아래에서 FracKit.init({...}) 한 번만 부르면 됩니다.
 *   check   : 정답 확인 버튼 선택자 ('#checkAllBtn'),  'create'면 버튼을 새로 만듦
 *   newBtn  : 새 문제 버튼 선택자 (진단 모드에서는 숨김)
 *   grade   : 채점 함수. 문제별 맞음/틀림을 [true,false,...] 배열로 돌려줘야 함
 *   hideInDiagnostic : 진단 모드에서 숨길 요소 선택자 배열 (문제별 개별 확인 버튼 등)
 *   activity: true면 채점 없는 활동 페이지 (제출 버튼 없음)
 *   methods : (선택) 문제별로 고른 풀이 방법을 ['받아내림','가분수 변환',...] 배열로 돌려주는 함수.
 *             주면 시트 '종합평가결과'의 '풀이방법' 칸에 함께 저장됩니다. (4215·4216은 FracKit.cardMethods 사용)
 */
(function () {
  // 확인 창을 누른 자리 가까이 띄우는 공통 파일(../confirm-near.js)을 불러옴. 아직 못 불러왔으면 기본 confirm 사용.
  (function () {
    if (window.confirmNear) return;
    var me = document.currentScript;
    var sc = document.createElement('script');
    sc.src = new URL('../confirm-near.js', me ? me.src : location.href).href;
    document.head.appendChild(sc);
  })();
  function askNear(msg) {
    return window.confirmNear ? window.confirmNear(msg) : Promise.resolve(confirm(msg));
  }
  var SESSION_KEY = 'frac_session';
  var params = new URLSearchParams(location.search);
  var nonce = params.get('s');
  var session = null;
  try {
    var saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (saved && nonce && saved.nonce === nonce) session = saved;
  } catch (e) {}

  var embedded = window.parent && window.parent !== window;
  var K = window.FracKit = { isDiagnostic: !!session, session: session, embedded: embedded };

  // ✏️ 풀이 과정 실시간 보기(../mathwork.js)를 진단 모드에서만 불러옴 (2026-12-05)
  //  학생이 칸에 쓰거나 고르기 단추를 누를 때마다 그 문제 카드 모양을 현황판(live.html)으로 보냄.
  //  칸마다 맞음/틀림도 실시간으로 판정함(2026-12-05): 페이지의 채점 함수를 '연습 삼아' 돌려
  //  칸에 칠해지는 초록/빨강을 읽고 화면 색은 곧바로 되돌림. 실패해도 문제 풀이·채점·저장에는 영향이 없음.
  if (session) (function () {
    if (window.MathWork) return;
    var me = document.currentScript;
    var sc = document.createElement('script');
    // ?v=10분 단위 번호 (2026-12-20): 브라우저에 저장해 둔 예전 파일을 쓰지 않고, 배포하면 늦어도 10분 안에 새 파일을 받음
    //   (GitHub Pages는 파일을 10분 동안 저장해 두게 해서, 배포 직후에 연 문제 화면이 예전 풀이 전송 파일을 쓰던 일이 있었음)
    sc.src = new URL('../mathwork.js?v=' + Math.floor(Date.now() / 600000), me ? me.src : location.href).href;
    document.head.appendChild(sc);
  })();
  var work = null;   // { cards, ids: { 칸 id: [문항, 칸 이름] } }
  var gradeFn = null, marks = new Map();   // 페이지 채점 함수, 칸마다 맞음(true)/틀림(false)
  function isText(el) { return el.tagName === 'INPUT' && el.type !== 'radio' && el.type !== 'checkbox'; }
  // 채점 함수를 돌려 칸 테두리가 초록(#22c55e)인지 빨강(#ef4444)인지 읽은 뒤, 카드 안 모든 요소의 style을 원래대로 되돌림
  // (칠하지 않는 칸 — 숨긴 칸, 비워 둔 받아올림 칸 — 은 판정하지 않음)
  function dryMarks() {
    var res = new Map();
    if (!gradeFn || !work) return res;
    var els = [];
    work.cards.forEach(function (c) { els.push(c); Array.prototype.push.apply(els, c.querySelectorAll('*')); });
    var saved = els.map(function (e) { return e.getAttribute('style'); });
    var ins = els.filter(isText);
    var col = function (str) {   // 칠한 색 → 맞음 true / 틀림 false / 칠하지 않음 null
      var b = String(str || '').toLowerCase().replace(/\s/g, '');
      return /rgb\(34,197,94\)|#22c55e/.test(b) ? true : /rgb\(239,68,68\)|#ef4444/.test(b) ? false : null;
    };
    var one = els.filter(function (e) { return e.classList && e.classList.contains('choice-group'); });
    var many = els.filter(function (e) { return e.classList && e.classList.contains('multi-group'); });
    try {
      ins.forEach(function (e) { e.style.borderColor = ''; });
      one.forEach(function (g) { var b = g.querySelector('.choice-btn.selected'); if (b) b.style.borderColor = ''; });
      many.forEach(function (g) { g.style.outline = ''; });
      gradeFn();
      ins.forEach(function (e) { var v = col(e.style.borderColor); if (v != null) res.set(e, v); });
      // 고르기(하나): 고른 단추의 테두리 색 · 여러 개 고르기: 묶음 테두리 색 (고르지 않은 묶음은 판정하지 않음)
      one.forEach(function (g) { var b = g.querySelector('.choice-btn.selected'), v = b && col(b.style.borderColor); if (b && v != null) res.set(g, v); });
      many.forEach(function (g) { var v = col(g.style.outline); if (g.querySelector('.choice-btn.selected') && v != null) res.set(g, v); });
    } catch (x) { if (window.console) console.warn('풀이 진단 실패:', x && x.message); }
    finally { els.forEach(function (e, i) { if (saved[i] == null) e.removeAttribute('style'); else e.setAttribute('style', saved[i]); }); }
    return res;
  }
  // 틀린 칸의 오류 이름 (원인 오류 집계에 쓰임)
  function cellType(el) {
    if (el.dataset.err) return el.dataset.err;   // 페이지가 정한 이름 (혼합 계산: 순서 / 계산, 2026-12-22)
    var cn = String(el.className || '');
    if (el.dataset.kind === 'carry' || /carry/.test(cn)) return '받아올림';
    if (/borrow/.test(cn)) return '받아내림';
    var f = el.closest('.fraction, .fi, .frac-part');
    if (f && window.MathWork) {
      var pr = window.MathWork.fracParts(f);
      if (pr[1] && pr[1].contains(el)) return '분모';
      return '분자';   // 분모가 아니면 분자 (분자 칸에 따로 이름이 없는 4215·4216 포함)
    }
    if (el.closest('.mixed-frac, .mixed, .whole') || /whole/.test(cn)) return '자연수';   // 대분수의 자연수 부분
    if (el.classList.contains('choice-group') || el.classList.contains('multi-group')) return '고르기';
    if (/dec/.test(cn) || el.dataset.kind === 'dec' || el.dataset.kind === 'exact') return '소수';
    return '답';
  }
  function workCards() { return Array.prototype.slice.call(document.querySelectorAll('.quiz-card')); }
  function workKey(el) {   // 칸마다 문항 번호와 이름(i0, i1 …)을 붙임. id가 없으면 fk_q문항_i번호로 붙임
    if (!work) return null;
    if (el.id && work.ids[el.id]) return work.ids[el.id];
    var card = el.closest && el.closest('.quiz-card'), q = work.cards.indexOf(card);
    if (q < 0) return null;
    var n = (work.cnt[q] = (work.cnt[q] || 0) + 1) - 1;
    if (!el.id) el.id = 'fk_q' + q + '_i' + n;
    return (work.ids[el.id] = [q, 'i' + n]);
  }
  function workStart() {
    if (work || !K.isDiagnostic || !window.MathWork || !window.liveConnect) return !!work;
    var cards = workCards();
    if (!cards.length) return false;
    work = { cards: cards, ids: {}, cnt: {} };
    cards.forEach(function (c) { c.querySelectorAll('input, .choice-btn').forEach(workKey); });
    var s = session;
    window.MathWork.start({
      op: String(s.operation || '분수'), level: String(s.level || ''), n: Math.min(cards.length, 20), frac: true,
      stu: { grade: s.grade, classNum: s.classNum, num: s.studentNum },
      cardId: function (q) { var c = work.cards[q]; if (c && !c.id) c.id = 'fk-card-' + q; return c ? c.id : ''; },
      qOf: function (id) { var k = work.ids[id]; return k ? k[0] : null; },
      keyOf: function (id) { var k = work.ids[id]; return k ? k[1] : ''; },
      problemText: function (q) {
        var c = work.cards[q];
        if (!c) return '';
        var cl = c.cloneNode(true);
        cl.querySelectorAll('.quiz-number, .hint-btn, .hint-box, .help-bar, button, svg, script, style').forEach(function (x) { x.remove(); });
        cl.querySelectorAll('input').forEach(function (x) { x.replaceWith(' □ '); });
        Array.prototype.slice.call(cl.querySelectorAll('.fraction, .fi, .frac-part')).reverse().forEach(function (f) {   // 안쪽 분수부터
          var pr = window.MathWork.fracParts(f);
          f.replaceWith(' ' + (pr[0] ? pr[0].textContent.trim() : '') + '/' + (pr[1] ? pr[1].textContent.trim() : '') + ' ');
        });
        return cl.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
      },
      // 실시간 채점: 쓴 칸을 계산 순서(화면 순서)대로 판정, 처음 틀린 칸이 원인 오류
      prepare: function () { marks = dryMarks(); },
      // 글자 칸과 고르기 묶음을 화면 순서대로. 고르기 묶음은 '고른 단추'를 칸처럼 다룸(안 골랐으면 빈 칸)
      cells: function (q) {
        var c = work.cards[q];
        if (!c) return [];
        return Array.prototype.map.call(c.querySelectorAll('input, .choice-group, .multi-group'), function (el) {
          if (el.tagName === 'INPUT') return isText(el) && workKey(el) ? el : null;
          var sel = el.querySelector('.choice-btn.selected');
          if (sel) workKey(sel);
          return { id: sel ? sel.id : '', value: sel ? '✔' : '', maxLength: 0, grp: el };
        }).filter(Boolean);
      },
      judge: function (el) {
        var g = el.grp || el;
        if (!marks.has(g)) return null;
        var ok = marks.get(g);
        return { ok: ok, type: ok ? '' : cellType(g) };
      }
    });
    return true;
  }
  function workInput(e) {   // 칸 입력·고르기·그림 누르기 → 그 문항을 다시 보냄
    if (submitted || !e.target || !e.target.closest || !workStart()) return;
    var t = e.target;
    if (t.tagName === 'INPUT' && t.type !== 'radio' && t.type !== 'checkbox') {   // 글자 칸은 input 때만
      if (e.type === 'input' && workKey(t)) window.MathWork.input(t);
      return;
    }
    if (e.type === 'input') return;
    var card = t.closest('.quiz-card'), q = work.cards.indexOf(card);
    if (q >= 0) setTimeout(function () { window.MathWork.touch(q); }, 0);   // 단추가 'selected'를 바꾼 뒤에 찍음
  }

  // ---------- 공통 스타일 ----------
  var css = '' +
    '#fk-bar{position:sticky;top:0;z-index:50;display:flex;flex-wrap:wrap;align-items:center;gap:10px;' +
    'background:#fff7ed;border:2px solid #fdba74;border-radius:12px;padding:10px 14px;margin:0 0 18px;' +
    'font-family:"Malgun Gothic","맑은 고딕",sans-serif;font-size:15px;color:#7c2d12;box-shadow:0 2px 6px rgba(0,0,0,.05);width:100%;box-sizing:border-box}' +
    '#fk-bar.fk-practice{background:#f1f5f9;border-color:#cbd5e1;color:#475569}' +
    '#fk-who{font-weight:bold}' +
    '#fk-timer{font-weight:bold;font-variant-numeric:tabular-nums;margin-left:auto}' +
    '#fk-msg{flex-basis:100%;font-weight:bold;display:none}' +
    '#fk-msg.ok{display:block;color:#15803d}#fk-msg.bad{display:block;color:#b91c1c}#fk-msg.info{display:block;color:#334155}' +
    '.fk-btn{border:none;border-radius:8px;padding:8px 14px;font-size:14px;font-weight:bold;cursor:pointer;font-family:inherit}' +
    '.fk-btn-main{background:#ea580c;color:#fff}.fk-btn-sub{background:#e2e8f0;color:#334155}.fk-btn-blue{background:#3b82f6;color:#fff}.fk-btn:disabled{opacity:.5;cursor:wait}' +
    '#fk-actions{display:flex;gap:8px;flex-wrap:wrap}' +
    '#fk-bottom{margin:22px 0 10px;display:flex;justify-content:center}' +
    '#fk-bottom .fk-btn{font-size:17px;padding:12px 28px}' +
    '.fk-locked svg,.fk-locked .piece,.fk-locked .choice-btn,.fk-locked .op-btn{pointer-events:none}' +
    '.fk-hidden{display:none!important}';
  if (embedded) {
    // iframe 안에서는 페이지 높이를 내용에 맞추어야 부모 화면이 높이를 정확히 맞출 수 있음
    css += 'html,body{height:auto!important;min-height:0!important;overflow:visible!important}';
  }
  var styleEl = document.createElement('style');
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  // ---------- 타이머 ----------
  var startTime = 0, timerId = null, started = false, submitted = false;
  function fmt(sec) {
    return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
  }
  function elapsed() { return started ? Math.floor((Date.now() - startTime) / 1000) : 0; }
  function startTimer() {
    if (started || submitted || !K.isDiagnostic) return;
    started = true;
    startTime = Date.now();
    timerId = setInterval(function () {
      var t = document.getElementById('fk-timer');
      if (t) t.textContent = '⏱ ' + fmt(elapsed());
    }, 1000);
  }

  // ---------- 부모(index.html)에 높이·종료 알리기 ----------
  function post(msg) {
    if (!embedded) return;
    try { window.parent.postMessage(msg, location.origin); } catch (e) {}
  }
  function reportHeight() {
    var h = Math.ceil(document.body.getBoundingClientRect().height) + 60;
    post({ type: 'frac-height', h: h });
  }

  function setMsg(text, kind) {
    var m = document.getElementById('fk-msg');
    if (!m) return;
    m.textContent = text;
    m.className = kind || '';
    reportHeight();
  }

  function $(sel) { return sel ? document.querySelector(sel) : null; }

  // ---------- 제출 후 잠금 ----------
  function lockPage() {
    document.body.classList.add('fk-locked');
    document.querySelectorAll('input, select, textarea, button').forEach(function (el) {
      if (el.closest('#fk-bar')) return;
      if (el.tagName === 'INPUT' && el.type !== 'radio' && el.type !== 'checkbox') el.readOnly = true;
      else el.disabled = true;
    });
  }

  // ---------- 시트로 저장 ----------
  // 제출 순간의 결과(점수·소요 시간)를 한 번만 만들어 두고, 다시 저장할 때도 똑같이 보냅니다.
  // (예전에는 다시 저장할 때마다 소요 시간을 새로 재서, 기다린 시간이 더해지고 서버의 중복 막기가 작동하지 않았음)
  function makePayload(results, methods) {
    var s = K.session;
    var correct = results.filter(Boolean).length;
    var score = Math.round(correct / results.length * 100);
    var sec = elapsed();
    var payload = {
      targetSheet: '종합평가결과',
      grade: s.grade, classNum: s.classNum, studentNum: s.studentNum, name: s.name,
      operation: s.operation, level: s.level,
      score: score, timeString: fmt(sec), timeSeconds: sec,
      results: results.map(function (r) { return r ? 'O' : 'X'; })
    };
    if (Array.isArray(methods) && methods.length) payload.methods = methods.map(function (m) { return String(m || '').slice(0, 20); });
    return { payload: payload, summary: results.length + '문제 중 ' + correct + '개 정답 · ' + score + '점 · ' + fmt(sec) };
  }
  var saving = false;
  function submit(pack, onDone) {
    if (saving) return;            // 저장 중에는 다시 보내지 않음
    saving = true;
    onDone('saving');
    setMsg('저장 중입니다... ⏳', 'info');
    callApi('submitDiagnostic', [pack.payload], {
      onRetry: function (n, max, wait) {
        setMsg('친구들이 한꺼번에 저장하고 있어요. ' + wait + '초 뒤에 자동으로 다시 저장합니다 (' + n + '/' + max + ') ⏳ — 버튼을 누르지 말고 기다려 주세요', 'info');
      }
    }).then(function () {
      saving = false;
      setMsg(pack.summary + ' — 저장되었습니다 ✔', 'ok');
      onDone(true);
    }).catch(function (err) {
      saving = false;
      setMsg('저장하지 못했습니다: ' + err.message + ' (잠시 뒤 💾 다시 저장을 한 번만 눌러 주세요)', 'bad');
      onDone(false);
    });
  }

  // ---------- 초기화 ----------
  K.init = function (opts) {
    opts = opts || {};
    if (!opts.activity && typeof opts.grade === 'function') gradeFn = opts.grade;
    var s = K.session;

    // 상단 막대
    var bar = document.createElement('div');
    bar.id = 'fk-bar';
    if (!K.isDiagnostic) bar.className = 'fk-practice';
    bar.innerHTML =
      '<span id="fk-who"></span>' +
      '<span id="fk-timer"></span>' +
      '<span id="fk-actions"></span>' +
      '<div id="fk-msg"></div>';
    document.body.insertBefore(bar, document.body.firstChild);

    var who = document.getElementById('fk-who');
    var timerEl = document.getElementById('fk-timer');
    var actions = document.getElementById('fk-actions');

    if (K.isDiagnostic) {
      who.textContent = '👤 ' + s.grade + '학년 ' + s.classNum + ' ' + s.studentNum + '번 ' + s.name + '  ·  ' + s.level;
      timerEl.textContent = opts.activity ? '' : '⏱ 00:00';
    } else {
      who.textContent = opts.activity ? '🧩 활동 페이지' : '📝 연습 모드 — 기록이 저장되지 않습니다';
    }

    function addAction(label, cls, fn) {
      var b = document.createElement('button');
      b.className = 'fk-btn ' + cls;
      b.textContent = label;
      b.onclick = fn;
      actions.appendChild(b);
      return b;
    }
    if (embedded) addAction('↩ 단계 선택으로', 'fk-btn-sub', function () {
      if (!(K.isDiagnostic && started && !submitted)) { post({ type: 'frac-exit' }); return; }
      askNear('풀던 문제가 저장되지 않습니다. 단계 선택으로 돌아갈까요?').then(function (ok) {
        if (ok) post({ type: 'frac-exit' });
      });
    });

    // 진단 모드에서 숨길 것들
    if (K.isDiagnostic) {
      (opts.hideInDiagnostic || []).forEach(function (sel) {
        document.querySelectorAll(sel).forEach(function (el) { el.classList.add('fk-hidden'); });
      });
      var nb = $(opts.newBtn);
      if (nb) nb.classList.add('fk-hidden');
    }

    if (!opts.activity && typeof opts.grade === 'function') {
      // 정답 확인 버튼 찾기 (없으면 새로 만듦)
      var checkBtn = opts.check === 'create' ? null : $(opts.check);
      if (!checkBtn) {
        var wrap = document.createElement('div');
        wrap.id = 'fk-bottom';
        checkBtn = document.createElement('button');
        checkBtn.className = 'fk-btn fk-btn-main';
        checkBtn.textContent = '전체 정답 확인';
        wrap.appendChild(checkBtn);
        document.body.appendChild(wrap);
      }
      if (K.isDiagnostic) checkBtn.textContent = '제출 및 채점하기 ✔️';

      // 첫 입력·클릭에 타이머 시작 (제출 버튼·상단 막대는 제외)
      ['input', 'change', 'pointerdown'].forEach(function (evt) {
        document.addEventListener(evt, function (e) {
          if (!e.target || !e.target.closest) return;
          if (e.target.closest('#fk-bar') || e.target === checkBtn) return;
          startTimer();
        }, true);
      });

      if (K.isDiagnostic) {
        document.addEventListener('input', workInput, true);
        document.addEventListener('change', workInput, true);
        document.addEventListener('click', workInput, true);
      }

      checkBtn.onclick = function () {
        if (!K.isDiagnostic) {
          var r = opts.grade();
          var c = r.filter(Boolean).length;
          setMsg(r.length + '문제 중 ' + c + '개 정답', c === r.length ? 'ok' : 'bad');
          return;
        }
        if (submitted) return;
        if (!started) { alert('아직 풀이를 시작하지 않았습니다.'); return; }
        askNear('제출하면 고칠 수 없습니다. 제출할까요?').then(function (ok) { if (ok) doSubmit(); });
      };
      function doSubmit() {
        if (submitted) return;

        submitted = true;
        clearInterval(timerId);
        var results = opts.grade();
        // ✏️ 실시간 풀이를 '제출함'으로 닫음 (현황판 기록 창에서 이 제출의 풀이 과정을 볼 수 있게)
        try { if (work && window.MathWork) window.MathWork.finish(results.map(function (r) { return r ? 'O' : 'X'; })); } catch (e) { /* 무시 */ }
        var methods = null;
        if (typeof opts.methods === 'function') { try { methods = opts.methods(); } catch (e) { methods = null; } }
        lockPage();
        checkBtn.classList.add('fk-hidden');

        var pack = makePayload(results, methods);
        var retryBtn = null;
        function afterSave(state) {
          if (state === 'saving') { if (retryBtn) retryBtn.disabled = true; return; }
          if (state === true) {
            if (retryBtn) retryBtn.remove();
            addAction('🔄 이번 단계 다시 풀기', 'fk-btn-blue', function () { location.reload(); });
          } else if (!retryBtn) {
            retryBtn = addAction('💾 다시 저장', 'fk-btn-main', function () { submit(pack, afterSave); });
          } else {
            retryBtn.disabled = false;
          }
          reportHeight();
        }
        submit(pack, afterSave);
      };
    }

    // iframe 높이 알리기
    reportHeight();
    if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(document.body);
    window.addEventListener('load', reportHeight);
  };

  // ---------- 풀이 방법 읽기: 카드마다 name="method-N" 라디오(m1 받아내림 / m2 가분수 변환)가 있는 4215·4216용 ----------
  var METHOD_NAMES = { m1: '받아내림', m2: '가분수 변환' };
  K.cardMethods = function (cardSel) {
    return Array.prototype.map.call(document.querySelectorAll(cardSel), function (card) {
      var r = card.querySelector('input[type="radio"][name^="method-"]:checked');
      return r ? (METHOD_NAMES[r.value] || r.value) : '';
    });
  };

  // ---------- 채점 도우미: 입력칸에 정답이 data-속성으로 들어 있는 카드형 페이지(4215·4216)용 ----------
  K.gradeCards = function (cardSel, attr, visibleOnly) {
    return Array.prototype.map.call(document.querySelectorAll(cardSel), function (card) {
      var ok = true;
      card.querySelectorAll('.ans-box').forEach(function (inp) {
        if (visibleOnly && inp.offsetParent === null) return;
        var exp = parseInt(inp.getAttribute(attr), 10);
        var act = parseInt(inp.value, 10);
        var good = !isNaN(act) && act === exp;
        if (!good) ok = false;
        inp.style.borderColor = good ? '#22c55e' : '#ef4444';
        inp.style.backgroundColor = good ? '#f0fdf4' : '#fef2f2';
      });
      card.style.borderColor = ok ? '#22c55e' : '#ef4444';
      card.style.boxShadow = ok ? '0 4px 12px rgba(34,197,94,.15)' : '0 4px 12px rgba(239,68,68,.15)';
      return ok;
    });
  };
})();
