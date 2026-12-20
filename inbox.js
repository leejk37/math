/*
 * inbox.js — 학생 첫 화면의 「📬 선생님 메시지」 받은 메시지함 (2026-12-20)
 *  - 선생님이 실시간 현황판(live.html) 💬 메시지 창에서 받는 곳을 「📬 메시지함」으로 골라 보낸 메시지를 보여 줍니다.
 *  - 학생 기기가 아니라 학생 계정으로 오므로, 지난 풀이에 대한 메시지도 다음에 어느 기기에서 로그인하든 뜹니다.
 *  - 학생이 로그인하면(login.js가 window.onInboxLogin을 부름) Firebase 'inbox/이메일키'를 듣습니다.
 *    이메일키 = 학교 계정 이메일을 소문자로, 점(.)을 쉼표(,)로. 다른 학생의 메시지함은 읽을 수 없습니다(firebase.rules.json).
 *  - 확인하지 않은 메시지가 있으면 '평가자 선택' 줄 아래에 알림 줄이 생기고, 로그인할 때 메시지 창이 한 번 저절로 열립니다.
 *  - 메시지마다 어느 풀이(날짜·영역·단계·문제)인지, 선생님이 고른 문제의 풀이 카드(현황판 모양), 음성 메시지(▶)가 보입니다.
 *  - [확인]을 누를 때까지 남습니다. 확인하면 선생님 현황판의 메시지 창에 「✓ 확인함」으로 보입니다.
 *  - 풀이 카드는 선생님 화면이 만든 글자(HTML)라, 넣기 전에 정해진 태그·속성만 남기고 모두 지웁니다.
 */
(function () {
  if (window.__inboxJs) return;
  window.__inboxJs = true;
  var FB_VER = '10.12.2';
  var box = null, dim = null, fb = null, key = '', list = [], opened = false, unsub = null, audio = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var css = document.createElement('style');
  css.textContent =
    '#inboxBar{margin:-12px 0 20px;width:calc(100% - 30px);padding:12px 15px;border-radius:10px;background:#eff8ff;border:2px solid #2e90fa;color:#1f2937;font-size:16px;box-sizing:content-box;display:flex;align-items:center;gap:12px;cursor:pointer;animation:ibxPulse 1.6s ease-in-out 3}' +
    '#inboxBar b{font-size:17px;color:#175cd3}' +
    '#inboxBar button{margin-left:auto;font:inherit;font-weight:bold;padding:6px 16px;border-radius:10px;border:none;background:#2e90fa;color:#fff;cursor:pointer}' +
    '@keyframes ibxPulse{0%,100%{box-shadow:0 0 0 0 rgba(46,144,250,.6)}50%{box-shadow:0 0 0 8px rgba(46,144,250,0)}}' +
    '#inboxDim{position:fixed;inset:0;background:rgba(16,24,40,.45);z-index:2147482000;display:none;align-items:flex-start;justify-content:center;padding:30px 12px;overflow:auto}' +
    '#inboxDim.show{display:flex}' +
    '#inboxModal{background:#fff;border-radius:16px;width:min(720px,100%);padding:18px 20px;box-shadow:0 20px 50px rgba(16,24,40,.3);font-size:17px;color:#1f2937;--sub:#667085;--ink:#1f2937}' +
    '#inboxModal h3{margin:0 0 12px;font-size:20px}' +
    '.ibx{border:2px solid #f5b400;background:#fffbea;border-radius:14px;padding:12px 14px;margin-bottom:12px}' +
    '.ibx .hd{font-size:13px;color:#92400e;font-weight:bold;margin-bottom:4px}' +
    '.ibx .tx{font-size:18px;line-height:1.45;word-break:keep-all;overflow-wrap:anywhere}' +
    '.ibx .card{margin-top:10px;background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:10px;overflow:auto}' +
    '.ibx .card .wki{font-size:17px}' +
    '.ibx .card table.wkg td{width:22px;height:24px;font-size:16px}' +
    '.ibx .bts{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}' +
    '.ibx .bts button{font:inherit;font-size:16px;font-weight:bold;padding:8px 18px;border-radius:12px;border:none;cursor:pointer}' +
    '.ibx .ok{background:#16a34a;color:#fff}' +
    '.ibx .play{background:#f5b400;color:#3b2a00}' +
    '.ibx button:disabled{opacity:.6;cursor:wait}' +
    '.ibx .card .wki .opt{padding:1px 6px;border:1.5px dashed #d0d5dd;border-radius:6px;color:#667085;background:#fff;font-weight:600}' +
    '.ibx .card .wki .opt.long{white-space:normal;text-align:left;word-break:keep-all}' +
    '.ibx .card .wki .seg.row{flex-basis:100%;justify-content:center}' +
    '#inboxModal .ft{text-align:right}' +
    '#inboxModal .ft button{font:inherit;padding:6px 16px;border-radius:10px;border:1px solid #d0d5dd;background:#fff;cursor:pointer}' +
    'table.wkg td.sl { text-decoration: line-through; text-decoration-color: #ef4444; text-decoration-thickness: 2px; } .wki table.wkg { margin: 0; } .wki { flex-direction: column; gap: 4px; } .wki .ln { display: flex; flex-wrap: wrap; gap: 2px; align-items: center; justify-content: center; } .wki .ln .in, .wki .ln .tile { min-width: 15px; padding: 0 3px; } .wki .ln.lab { align-self: stretch; justify-content: flex-start; margin-top: 3px; padding-top: 3px; border-top: 1px dashed #e4e7ec; } .wki .ln.lab .lb { font-size: .8em; font-weight: 600; color: var(--sub); margin-right: 4px; white-space: nowrap; } .wki .tile { min-width: 17px; padding: 1px 4px; border: 1px solid #d0d5dd; border-radius: 5px; background: #fff; color: var(--ink); text-align: center; } table.wkg { border-collapse: collapse; margin: 0 auto; font-family: \'Courier New\', monospace; } table.wkg td { width: 15px; height: 16px; text-align: center; font-size: 11.5px; font-weight: 700; border: 1px dashed #d0d5dd; padding: 0; } table.wkg td.in { color: #0e7ad1; background: #f5faff; } table.wkg td.lb { border-bottom: 2px solid #344054; } table.wkg td.lr { border-right: 2px solid #344054; } table.wkg td.cy { font-size: 9px; height: 11px; border: none; } table.wkg td.gz { color: #98a2b3; font-weight: 400; outline: 1px dashed #98a2b3; outline-offset: -3px; } table.wkg td.err, .wki .in.err { background: #fee4e2; color: #b42318; } table.wkg td.root, .wki .in.root { background: #f04438; color: #fff; } .wki { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; min-height: 30px; } .wki .fr { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; margin: 0 2px; } .wki .fr > span { display: flex; gap: 2px; justify-content: center; align-items: center; padding: 1px 2px; } .wki .fr .fn { border-bottom: 2px solid #344054; } .wki .in { min-width: 17px; padding: 1px 4px; border: 1.5px solid #84caff; border-radius: 5px; color: #0e7ad1; background: #f5faff; text-align: center; } .wki .mx { display: inline-flex; align-items: center; gap: 1px; white-space: nowrap; } .wki .seg { display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; } .wki .seg { flex-shrink: 0; } .wki .ln { max-width: 100%; } .wki .in.long { white-space: normal; text-align: left; word-break: keep-all; overflow-wrap: anywhere; } .wki .seg:has(> .long) { white-space: normal; flex-shrink: 1; min-width: 0; } .wki svg.pic { display: inline-block; vertical-align: middle; margin: 2px 6px; }';
  (document.head || document.documentElement).appendChild(css);

  // ---------- 풀이 카드 정리 (정해진 태그·속성만) ----------
  var TAGS = { DIV: 1, SPAN: 1, TABLE: 1, TBODY: 1, TR: 1, TD: 1, B: 1, SMALL: 1, BR: 1,
    svg: 1, rect: 1, circle: 1, ellipse: 1, line: 1, path: 1, polygon: 1, polyline: 1, text: 1 };
  var ATTRS = { 'class': 1, title: 1, viewBox: 1, width: 1, height: 1, x: 1, y: 1, rx: 1, ry: 1, cx: 1, cy: 1, r: 1,
    x1: 1, y1: 1, x2: 1, y2: 1, d: 1, points: 1, fill: 1, stroke: 1, 'stroke-width': 1, 'font-size': 1, 'text-anchor': 1, 'font-weight': 1 };
  function clean(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html || '');
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !TAGS[c.tagName] && !TAGS[c.tagName.toUpperCase()]) { c.remove(); return; }
        Array.prototype.slice.call(c.attributes).forEach(function (a) {
          if (!ATTRS[a.name] || /javascript:|url\(/i.test(a.value)) c.removeAttribute(a.name);
        });
        walk(c);
      });
    })(t.content);
    var d = document.createElement('div');
    d.appendChild(t.content);
    return d.innerHTML;
  }

  // ---------- 화면 ----------
  function bar() {
    var unseen = list.filter(function (m) { return !m.seenAt; });
    if (!unseen.length) { if (box) { box.remove(); box = null; } return; }
    if (!box) {
      var b = $('grade') && $('grade').parentNode;
      if (!b) return;
      box = document.createElement('div');
      box.id = 'inboxBar';
      box.onclick = openList;
      var anchor = $('taskBox') || b;
      anchor.parentNode.insertBefore(box, anchor.nextSibling);
    }
    box.innerHTML = '<span style="font-size:26px">📬</span><span><b>선생님 메시지 ' + unseen.length + '개</b> — 눌러서 보고 [확인]을 눌러 주세요</span><button type="button">보기</button>';
  }
  function when(m) {
    var parts = [];
    if (m.day) { var d = m.day.split('-'); parts.push(Number(d[1]) + '월 ' + Number(d[2]) + '일'); }
    if (m.op) parts.push(m.op + ' ' + String(m.level || '').replace(/\s*\(.*$/, ''));
    if (m.q) parts.push('문제 ' + m.q);
    return parts.join(' · ');
  }
  function openList() {
    if (!dim) {
      dim = document.createElement('div');
      dim.id = 'inboxDim';
      dim.innerHTML = '<div id="inboxModal"></div>';
      dim.addEventListener('click', function (e) { if (e.target === dim) close(); });
      document.body.appendChild(dim);
    }
    draw();
    dim.classList.add('show');
  }
  function close() { if (dim) dim.classList.remove('show'); if (audio) { audio.pause(); audio = null; } }
  function draw() {
    if (!dim) return;
    var unseen = list.filter(function (m) { return !m.seenAt; });
    var mo = $('inboxModal');
    if (!unseen.length) { close(); return; }
    mo.innerHTML = '<h3>📬 선생님 메시지 ' + unseen.length + '개</h3>' + unseen.map(function (m) {
      var at = new Date(m.at);
      var w = when(m);
      return '<div class="ibx" data-id="' + esc(m.id) + '"><div class="hd">' + (m.voice ? '🎤 ' : '👩‍🏫 ') + (at.getMonth() + 1) + '월 ' + at.getDate() + '일 선생님 메시지' + (w ? ' · ' + esc(w) : '') + '</div>' +
        '<div class="tx">' + esc(m.text) + '</div>' +
        (m.card ? '<div class="card">' + clean(m.card) + '</div>' : '') +
        '<div class="bts">' + (m.voice ? '<button type="button" class="play">▶ 선생님 목소리 듣기 (' + Number(m.voice) + '초)</button>' : '') +
        '<button type="button" class="ok">확인</button></div></div>';
    }).join('') + '<div class="ft"><button type="button" id="inboxLater">나중에 보기</button></div>';
    $('inboxLater').onclick = close;
    mo.querySelectorAll('.ibx').forEach(function (el) {
      var id = el.dataset.id;
      var ok = el.querySelector('.ok'), pb = el.querySelector('.play');
      ok.onclick = function () {
        ok.disabled = true;
        if (audio) { audio.pause(); audio = null; }
        fb.d.set(fb.d.ref(fb.db, 'inbox/' + key + '/' + id + '/seenAt'), fb.d.serverTimestamp())
          .catch(function (e) { ok.disabled = false; alert('확인을 저장하지 못했어요. 잠시 후 다시 눌러 주세요.'); });
      };
      if (pb) pb.onclick = function () { play(id, pb); };
    });
  }
  function play(id, pb) {
    if (audio) { audio.pause(); audio = null; }
    var label = pb.textContent;
    pb.disabled = true; pb.textContent = '⏳ 받는 중';
    fb.d.get(fb.d.ref(fb.db, 'inboxVoice/' + key + '/' + id)).then(function (snap) {
      var d = snap.val();
      if (typeof d !== 'string' || d.indexOf('data:audio/') !== 0) { pb.textContent = '소리 없음'; return; }
      var a = new Audio(d);
      audio = a;
      a.onended = function () { pb.disabled = false; pb.textContent = label; if (audio === a) audio = null; };
      a.onerror = function () { pb.textContent = '이 기기는 재생 못 함'; };
      pb.textContent = '🔊 듣는 중';
      var p = a.play();
      if (p && p.catch) p.catch(function () { pb.disabled = false; pb.textContent = label; });
    }).catch(function () { pb.disabled = false; pb.textContent = '소리를 못 받음'; });
  }

  // ---------- 연결 ----------
  function listen(email) {
    key = String(email).trim().toLowerCase().split('.').join(',');
    window.loginAuth().then(function (a) {
      return import('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-database.js').then(function (d) {
        fb = { d: d, db: d.getDatabase(a.auth.app, (window.APP_CONFIG.FIREBASE || {}).databaseURL) };
        if (unsub) unsub();
        unsub = d.onValue(d.ref(fb.db, 'inbox/' + key), function (snap) {
          var all = snap.val() || {};
          list = Object.keys(all).map(function (id) { var m = all[id] || {}; m.id = id; return m; })
            .filter(function (m) { return typeof m.at === 'number' && m.text; })
            .sort(function (x, y) { return x.at - y.at; });
          bar();
          if (dim && dim.classList.contains('show')) draw();
          else if (!opened && list.some(function (m) { return !m.seenAt; })) { opened = true; openList(); }   // 로그인할 때 한 번 저절로
        }, function () { /* 규칙에 inbox가 아직 없음 → 조용히 */ });
      });
    }).catch(function () { /* 연결 실패: 메시지함 없이 그대로 */ });
  }

  // 로그아웃하면 메시지함을 비움 (교실 기기를 다른 학생이 쓸 때)
  window.onInboxLogout = function () {
    if (unsub) { unsub(); unsub = null; }
    list = []; key = ''; opened = false;
    close(); bar();
  };

  // login.js가 학생 로그인을 확인한 뒤 부름 (u = 구글 로그인 사용자)
  window.onInboxLogin = function (res, u) {
    if (!u || !u.email || !window.APP_CONFIG || !window.APP_CONFIG.FIREBASE) return;
    listen(u.email);
  };
})();
