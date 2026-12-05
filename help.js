/*
 * help.js — 문제 옆 도움 버튼 (🤔 도움 버튼 · 기본은 🤔 도움 하나)
 *  - 사칙연산 문제 칸(.math-card)이 화면에 나타나면 자동으로 도움 버튼을 붙입니다. (각 단계 코드는 고치지 않음)
 *  - 누르면: ① Firebase로 교사 현황판(live.html)에 바로 알림  ② GAS로 평가데이터 '도움요청' 시트에 한 줄 기록
 *  - 다시 누르면 취소. 선생님이 현황판에서 [해결]을 누르면 "선생님이 확인했어요"가 뜨고 버튼이 원래대로 돌아옵니다.
 *  - 다른 학생은 누가 요청했는지 볼 수 없습니다. Firebase에는 이름을 보내지 않습니다.
 *  - api.js 다음에 불러와야 합니다: <script src="api.js"></script> <script src="help.js"></script>
 *  - 분수 페이지(frac/*.html)에서는 frac-kit.js 다음에 <script src="../help.js"></script>로 불러옵니다.
 *    진단 모드(진단시스템에서 열었을 때)에서만 각 문제 카드(.quiz-card)의 '문제 N' 옆에 버튼이 붙습니다.
 */
(function () {
  var MY_SRC = (document.currentScript && document.currentScript.src) || '';
  var GRIDS = {
    'add-quizGrid': { op: '덧셈', prefix: 'add' },
    'sub-quizGrid': { op: '뺄셈', prefix: 'sub' },
    'mul-quizGrid': { op: '곱셈', prefix: 'mul' }
    // 나눗셈은 2026-12-02부터 도움 버튼 없음 (문제 5 풀이 칸 자리를 넓히려고) — 다시 쓰려면 위 줄 끝에 쉼표를 붙이고 아래 줄의 // 를 지움
    // 'div-quizGrid': { op: '나눗셈', prefix: 'div' }
  };
  var TYPES = {
    unknown: { icon: '🤔', label: '도움', tip: '모르겠어요 — 선생님께 도움을 요청합니다' },
    check: { icon: '🙋', label: '확인', tip: '다 풀었어요 — 선생님께 확인을 요청합니다' }
  };

  // 학생 화면에 보일 버튼. 기본은 '도움' 하나.
  // 채점 없는 활동 페이지처럼 '확인'도 필요하면, help.js보다 먼저 window.HELP_BUTTONS = ['unknown', 'check']; 를 적어 둡니다.
  var SHOW = (Array.isArray(window.HELP_BUTTONS) ? window.HELP_BUTTONS : ['unknown'])
    .filter(function (t) { return TYPES[t]; });
  if (!SHOW.length) SHOW = ['unknown'];

  var css = document.createElement('style');
  css.textContent =
    '.help-bar{display:flex;gap:4px;align-self:stretch;justify-content:flex-end;margin:-2px 0 6px;flex-wrap:wrap}' +
    '.help-btn{font:inherit;font-size:12px;line-height:1.2;padding:3px 8px;min-width:58px;text-align:center;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#334155;cursor:pointer;white-space:nowrap}' +
    '.help-btn:hover{border-color:#94a3b8}' +
    '.help-btn.sending{opacity:.6;cursor:wait}' +
    '.help-btn.sent.unknown{background:#fff4e5;border-color:#f59e0b;color:#92400e;font-weight:bold}' +
    '.help-btn.sent.check{background:#e8f0fe;border-color:#3b6fd8;color:#1e3a8a;font-weight:bold}' +
    '.help-btn.done{background:#dcfce7;border-color:#16a34a;color:#166534;font-weight:bold}' +
    '.math-card.help-waiting{box-shadow:0 0 0 2px #f59e0b inset}' +
    '.math-card{position:relative}.math-card>.help-bar{position:absolute;top:5px;right:5px;margin:0}' +
    '.quiz-card.help-waiting{box-shadow:0 0 0 3px #f59e0b inset!important}' +
    '.quiz-card .help-bar{margin:0;align-self:center;flex:0 0 auto;flex-direction:column;align-items:stretch;gap:4px}' +
    '.quiz-card .help-btn{font-size:13px;padding:4px 10px}' +
    // 공통 틀(m324/m423-common.js)이 없는 옛 분수 페이지(4215·4216): '문제 N' 상자 안 아래쪽에 작게 붙임
    '.quiz-card .quiz-number>.help-bar{display:flex;flex-direction:row;justify-content:center;align-self:center;margin:6px 0 0}' +
    '.quiz-card .quiz-number>.help-bar .help-btn{font-size:12px;font-weight:normal;padding:2px 8px;min-width:0}' +
    '.quiz-card .quiz-number>.help-bar .help-btn.sent,.quiz-card .quiz-number>.help-bar .help-btn.done{font-weight:bold}';
  document.head.appendChild(css);

  function val(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }
  function levelText(prefix) {
    var s = document.getElementById(prefix + '-subLevel');
    return (s && s.selectedIndex >= 0 && s.options[s.selectedIndex]) ? s.options[s.selectedIndex].text : '';
  }

  /* 버튼 상태 바꾸기 */
  function setIdle(card) {
    card.classList.remove('help-waiting');
    card.querySelectorAll('.help-btn').forEach(function (b) {
      var t = TYPES[b.dataset.type];
      b.className = 'help-btn';
      b.disabled = false;
      b.style.display = '';
      b.textContent = t.icon + ' ' + t.label;
      b.title = t.tip;
    });
  }
  function setSent(card, type) {
    card.classList.add('help-waiting');
    card.querySelectorAll('.help-btn').forEach(function (b) {
      var t = TYPES[b.dataset.type];
      b.disabled = false;
      if (b.dataset.type === type) {
        b.className = 'help-btn sent ' + type;
        b.textContent = '⏳ 대기';
        b.title = '선생님을 기다리는 중 · 다시 누르면 취소';
      } else {
        b.className = 'help-btn';
        b.textContent = t.icon + ' ' + t.label;
        b.title = t.tip;
      }
    });
  }
  function setDone(card) {
    card.classList.remove('help-waiting');
    card.querySelectorAll('.help-btn').forEach(function (b, i) {
      b.disabled = true;
      if (i === 0) { b.className = 'help-btn done'; b.textContent = '✓ 완료'; b.title = '선생님이 확인했어요'; }
      else b.style.display = 'none';
    });
    setTimeout(function () { if (!card._help) setIdle(card); }, 3000);
  }

  /* 요청 정리: 감시 끊기 */
  function clear(card) {
    var h = card._help;
    card._help = null;
    if (h && h.unsub) { try { h.unsub(); } catch (e) {} }
    return h;
  }

  function cancel(card) {
    var h = clear(card);
    setIdle(card);
    if (h && h.fb && h.ref) h.fb.d.remove(h.ref).catch(function () {});
    if (h && h.id && window.callApi) { // 시트의 그 줄에 '취소' 표시
      window.callApi('markHelpRequest', [{ id: h.id, status: 'cancel' }])
        .catch(function (e) { if (window.console) console.warn('도움요청 취소 기록 실패:', e && e.message); });
    }
  }

  /* 요청마다 하나씩: 시트의 줄과 Firebase 기록을 잇는 무작위 ID (Firebase 키로 쓸 수 있는 글자만) */
  function newId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function send(card, type, q, meta) {
    var who = meta.who ? meta.who() : { grade: val('grade'), classNum: val('classNum'), studentNum: val('studentNum'), level: levelText(meta.prefix) };
    var g = who.grade, c = who.classNum, n = who.studentNum;
    if (!g || !c || !n) { alert('학년, 반, 번호를 먼저 골라 주세요.'); return; }

    if (card._help) cancel(card); // 같은 문제에 다른 종류로 바꾸는 경우
    var level = who.level || '';

    card.querySelectorAll('.help-btn').forEach(function (b) {
      b.disabled = true;
      if (b.dataset.type === type) b.classList.add('sending');
    });

    // ② 시트 기록 (실패해도 버튼 동작에는 영향 없음)
    var id = newId();
    if (window.callApi) {
      window.callApi('submitHelpRequest', [{ grade: g, classNum: c, studentNum: n, operation: meta.op, level: level, q: q, type: type, id: id }])
        .catch(function (e) { if (window.console) console.warn('도움요청 시트 기록 실패:', e && e.message); });
    }

    // ① 교사 현황판 알림
    var conn = window.liveConnect && window.liveConnect();
    if (!conn) { // Firebase 설정이 비어 있으면 시트 기록만
      setSent(card, type);
      card._help = { type: type, id: id };
      return;
    }
    conn.then(function (fb) {
      var d = fb.d;
      var path = 'help/' + window.liveToday() + '/' + window.liveKey(g) + '_' + window.liveKey(c) + '/' + window.liveKey(n);
      var ref = d.ref(fb.db, path + '/' + id);
      var h = { fb: fb, ref: ref, type: type, id: id, unsub: null };
      card._help = h;
      return d.set(ref, {
        type: type,
        op: String(meta.op).slice(0, 40),
        level: String(level).slice(0, 120),
        q: Math.max(1, Math.min(20, Number(q) || 1)),
        uid: String(fb.uid || ''),
        at: d.serverTimestamp()
      }).then(function () {
        if (card._help !== h) return; // 그 사이 취소됨
        setSent(card, type);
        h.unsub = d.onValue(ref, function (snap) {
          var v = snap.val();
          if (card._help !== h) return;
          if (!v) { clear(card); setIdle(card); return; }           // 선생님이 지움
          if (v.done) { clear(card); setDone(card); }                // 선생님이 해결
        }, function () {
          if (card._help === h) { clear(card); setIdle(card); }      // 읽기 권한이 사라짐 = 지워짐
        });
      });
    }).catch(function (e) {
      if (window.console) console.warn('도움 요청 전송 실패:', e && e.message);
      clear(card);
      setIdle(card);
      alert('도움 요청을 보내지 못했어요. 손을 들어 선생님을 불러 주세요.');
    });
  }

  function decorate(grid, meta, cardSel, numSel) {
    meta = meta || GRIDS[grid.id];
    grid.querySelectorAll(cardSel || '.math-card').forEach(function (card) {
      if (card.querySelector('.help-bar')) return;
      var qn = card.querySelector(numSel || '.question-num');
      var m = qn && qn.textContent.match(/(\d+)/);
      if (!m) return;
      var q = Number(m[1]);
      var bar = document.createElement('div');
      bar.className = 'help-bar';
      SHOW.forEach(function (type) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'help-btn';
        b.dataset.type = type;
        b.tabIndex = -1; // 답 칸 사이 Tab 이동을 방해하지 않게
        b.textContent = TYPES[type].icon + ' ' + TYPES[type].label;
        b.title = TYPES[type].tip;
        b.addEventListener('click', function (ev) {
          ev.preventDefault();
          var h = card._help;
          if (h && h.type === type) cancel(card);
          else send(card, type, q, meta);
        });
        bar.appendChild(b);
      });
      // 공통 틀이 있는 분수 페이지(window.M)·사칙연산 페이지: 카드 오른쪽 위(문제 번호 뒤)에 붙임
      // 공통 틀이 없는 옛 분수 페이지: 카드가 grid/flex 칸으로 짜여 있어 칸이 밀리므로 '문제 N' 상자 안에 넣음
      if (cardSel === '.quiz-card' && !window.M) qn.appendChild(bar);
      else qn.insertAdjacentElement('afterend', bar);
    });
  }

  /* 분수 페이지: frac-kit.js의 진단 모드일 때만 */
  function startFrac() {
    var K = window.FracKit;
    if (!K || !K.isDiagnostic || !K.session) return false;
    var s = K.session;
    var meta = {
      op: s.operation || '분수',
      who: function () { return { grade: s.grade, classNum: s.classNum, studentNum: s.studentNum, level: s.level || '' }; }
    };
    var run = function () { decorate(document.body, meta, '.quiz-card', '.quiz-number'); };
    run();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    return true;
  }

  function start() {
    if (window.FracKit) { startFrac(); return; }
    Object.keys(GRIDS).forEach(function (id) {
      var grid = document.getElementById(id);
      if (!grid) return;
      decorate(grid);
      new MutationObserver(function () { decorate(grid); }).observe(grid, { childList: true, subtree: true });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  // 💬 선생님 메시지 받기(msg.js)를 help.js와 같은 폴더에서 함께 불러옴 — 페이지마다 <script>를 넣지 않으려고
  if (MY_SRC && !window.__msgJs) {
    var ms = document.createElement('script');
    ms.src = MY_SRC.replace(/help\.js(\?.*)?$/, 'msg.js$1');
    (document.head || document.documentElement).appendChild(ms);
  }
})();
