/*
 * tasks.js — 학생 첫 화면의 '📌 오늘의 과제' (2026-12-08, 서버: GAS 과제.gs)
 *  - 선생님이 실시간 현황판의 '📝 과제 기준'에서 곱셈·나눗셈 단계마다 기준을 정하면,
 *    그날 평균이 기준에 못 미친 학생에게 서버가 저절로 과제를 냅니다.
 *  - 학생이 로그인하면(login.js가 window.onStudentLogin을 부름) 과제를 받아 '평가자 선택' 줄 아래에 보여 줍니다.
 *  - 진단을 제출하면(callApi('submitDiagnostic')) 몇 초 뒤 다시 받아 통과 횟수를 고칩니다. 과제를 끝내면 🎉 알림.
 *  - [바로 가기]를 누르면 그 영역·단계를 골라 줍니다.
 */
(function () {
  var box = null, last = null, busy = false, on = false;
  var SCREEN = { '곱셈': 'mul', '나눗셈': 'div' };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mmss(s) { s = Math.round(Number(s) || 0); return Math.floor(s / 60) + '분' + (s % 60 ? ' ' + (s % 60) + '초' : ''); }

  var css = document.createElement('style');
  css.textContent =
    '#taskBox{margin:-12px 0 20px;width:calc(100% - 30px);padding:12px 15px;border-radius:10px;background:#fffbeb;border:2px solid #f59e0b;color:#1f2937;font-size:15px;box-sizing:content-box}' +
    '#taskBox h4{margin:0 0 6px;font-size:16px;color:#92400e}' +
    '#taskBox .tk{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:6px 0;border-top:1px dashed #fcd34d}' +
    '#taskBox .tk:first-of-type{border-top:none}' +
    '#taskBox .tk b{font-size:16px}' +
    '#taskBox .goal{color:#475569}' +
    '#taskBox .cnt{font-weight:bold;color:#b45309}' +
    '#taskBox .dots{letter-spacing:2px}' +
    '#taskBox button{font:inherit;font-size:14px;font-weight:bold;padding:5px 12px;border-radius:8px;border:none;background:#f59e0b;color:#fff;cursor:pointer}' +
    '#taskBox .done{color:#166534}' +
    '#taskBox .why{flex-basis:100%;font-size:12px;color:#94a3b8}' +
    '.task-toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483001;background:#dcfce7;border:2px solid #16a34a;color:#14532d;border-radius:14px;padding:12px 18px;font-size:18px;font-weight:bold;box-shadow:0 8px 24px rgba(16,24,40,.18)}';
  (document.head || document.documentElement).appendChild(css);

  function ensureBox() {
    if (box) return box;
    var bar = $('evaluatorBar');
    if (!bar) return null;
    box = document.createElement('div');
    box.id = 'taskBox';
    box.style.display = 'none';
    bar.parentNode.insertBefore(box, bar.nextSibling);
    return box;
  }

  function render(tasks) {
    var b = ensureBox();
    if (!b) return;
    if (!tasks.length) { b.style.display = 'none'; b.innerHTML = ''; return; }
    var open = tasks.filter(function (t) { return t.state === '진행중'; });
    var done = tasks.filter(function (t) { return t.state === '완료'; });
    var html = '<h4>📌 오늘의 과제' + (open.length ? ' (' + open.length + '개)' : ' — 모두 끝냈어요! 👏') + '</h4>';
    open.forEach(function (t) {
      var dots = '';
      for (var i = 0; i < t.need; i++) dots += i < t.done ? '🟢' : '⚪';
      html += '<div class="tk"><b>' + esc(t.op) + ' ' + esc(t.stage) + '</b>' +
        '<span class="goal">' + t.score + '점 이상' + (t.sec ? ', ' + mmss(t.sec) + ' 안에' : '') + ' 풀기를 ' + t.need + '번</span>' +
        '<span class="cnt"><span class="dots">' + dots + '</span> ' + t.done + '/' + t.need + '</span>' +
        (SCREEN[t.op] ? '<button type="button" data-op="' + esc(t.op) + '" data-code="' + esc(t.code) + '">바로 가기</button>' : '') +
        (t.why ? '<span class="why">과제가 생긴 까닭: ' + esc(t.why) + '</span>' : '') + '</div>';
    });
    done.forEach(function (t) {
      html += '<div class="tk done">✅ ' + esc(t.op) + ' ' + esc(t.stage) + ' — 과제를 끝냈어요</div>';
    });
    b.innerHTML = html;
    b.style.display = 'block';
    [].forEach.call(b.querySelectorAll('button[data-op]'), function (btn) {
      btn.onclick = function () { go(btn.getAttribute('data-op'), btn.getAttribute('data-code')); };
    });
  }

  // 그 영역 화면을 열고 단계를 골라 줌 (문제는 학생이 [시작]을 눌러야 나옴)
  function go(op, code) {
    var scr = SCREEN[op];
    if (!scr || typeof window.switchScreen !== 'function') return;
    window.switchScreen(scr);
    var sel = $(scr + '-subLevel');
    if (sel) {
      var hit = [].filter.call(sel.options, function (o) { return o.text.indexOf('(' + code + ')') !== -1 || o.value.indexOf('(' + code + ')') !== -1; })[0];
      if (hit) { sel.value = hit.value; sel.dispatchEvent(new Event('change')); }
      try { sel.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* 무시 */ }
    }
  }

  function toast(text) {
    var t = document.createElement('div');
    t.className = 'task-toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 5000);
  }

  function load() {
    if (!on || busy || typeof window.loginToken !== 'function' || typeof window.callApi !== 'function') return;
    busy = true;
    window.loginToken().then(function (tok) {
      return window.callApi('getMyTasks', [{ idToken: tok }]);
    }).then(function (r) {
      if (!r || r.status === 'error' || !on) return;
      var tasks = r.tasks || [];
      // 방금 끝낸 과제 → 축하
      if (last) {
        tasks.forEach(function (t) {
          var before = last.filter(function (x) { return x.id === t.id; })[0];
          if (t.state === '완료' && before && before.state === '진행중') toast('🎉 ' + t.op + ' ' + t.stage + ' 과제를 끝냈어요!');
        });
      }
      last = tasks;
      render(tasks);
    }).catch(function (e) {
      if (window.console) console.warn('과제를 불러오지 못했어요:', e && e.message);   // 서버에 과제 기능이 아직 없을 때 등 → 조용히
    }).then(function () { busy = false; });
  }

  window.onStudentLogin = function () { on = true; last = null; load(); };
  window.onStudentLogout = function () { on = false; last = null; render([]); };

  // 진단을 제출하면 서버가 과제를 고친 뒤(저장 안에서 처리) 다시 받아 옴
  function wrap() {
    var orig = window.callApi;
    if (typeof orig !== 'function' || orig.__task) return;
    var w = function (action, args, opts) {
      var p = orig.apply(this, arguments);
      if (action === 'submitDiagnostic' && on) p.then(function () { setTimeout(load, 1500); }, function () {});
      return p;
    };
    w.__task = true;
    window.callApi = w;
  }
  wrap();
  // 화면으로 돌아오면(다른 탭에 있다가) 다시 받아 옴
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
