/*
 * msg.js — 선생님 메시지 받기 (실시간 현황판 live.html의 💬 보내기 → 학생 화면에 말풍선)
 *  - help.js가 자동으로 불러옵니다(도움 버튼이 있는 화면 = 진단시스템·분수 페이지). 따로 <script>를 넣지 않아도 됩니다.
 *  - Firebase 'msg/날짜/익명uid/' 를 듣습니다. 이 기기의 익명 로그인(uid)은 풀이 과정(work/)·도움 요청(help/)과 같은 것이라,
 *    선생님 현황판은 그 기록에 남은 uid로 이 학생에게 보냅니다. 다른 학생은 읽을 수 없습니다(규칙: 본인 uid만 읽기).
 *  - 학생은 답장하지 않고 [확인]만 누릅니다 → seenAt이 기록되어 현황판에 ✓ 확인함으로 보입니다.
 *  - 30분이 지난 메시지는 띄우지 않습니다(같은 기기를 나중에 다른 학생이 쓸 때를 생각해서).
 *  - 규칙(firebase.rules.json)에 msg 노드가 아직 없으면 권한 오류 → 조용히 아무 일도 하지 않습니다.
 *  - 🎙️ 음성 메시지(2026-12-20): 메시지에 voice(초)가 있으면 'voice/날짜/uid/id'에서 녹음을 받아 말풍선이 뜰 때 한 번 틀고,
 *    [🔊 다시 듣기]로 또 들을 수 있습니다. 브라우저가 저절로 틀기를 막으면 단추가 깜박이며 누르기를 기다립니다.
 */
(function () {
  if (window.__msgJs) return;
  window.__msgJs = true;
  var FRESH = 30 * 60000;
  var shown = {};          // 화면에 띄운 메시지 id → 요소
  var box = null;

  var css = document.createElement('style');
  css.textContent =
    '.tmsg-box{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483000;display:flex;flex-direction:column;gap:8px;width:min(520px,calc(100vw - 24px));pointer-events:none}' +
    '.tmsg{pointer-events:auto;display:flex;align-items:center;gap:12px;background:#fffbea;border:2px solid #f5b400;border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px rgba(16,24,40,.18);font-size:18px;line-height:1.4;color:#1f2937;animation:tmsgIn .35s ease-out}' +
    '.tmsg .ic{font-size:30px;flex:none}' +
    '.tmsg .tx{flex:1;min-width:0;word-break:keep-all;overflow-wrap:anywhere}' +
    '.tmsg .who{display:block;font-size:13px;color:#92400e;font-weight:bold;margin-bottom:2px}' +
    '.tmsg button{flex:none;font:inherit;font-size:16px;font-weight:bold;padding:8px 16px;border-radius:12px;border:none;background:#16a34a;color:#fff;cursor:pointer}' +
    '.tmsg button:disabled{opacity:.6;cursor:wait}' +
    '.tmsg button.play{background:#f5b400;color:#3b2a00}' +
    '.tmsg button.play.wait{animation:tmsgPulse 1s ease-in-out infinite}' +
    '.tmsg .bts{display:flex;flex-direction:column;gap:6px;flex:none}' +
    '@keyframes tmsgPulse{0%,100%{box-shadow:0 0 0 0 rgba(245,180,0,.7)}50%{box-shadow:0 0 0 8px rgba(245,180,0,0)}}' +
    '@keyframes tmsgIn{0%{transform:translateY(-20px);opacity:0}60%{transform:translateY(3px);opacity:1}100%{transform:none}}';
  (document.head || document.documentElement).appendChild(css);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ensureBox() {
    if (!box) { box = document.createElement('div'); box.className = 'tmsg-box'; document.body.appendChild(box); }
    return box;
  }

  function show(fb, path, id, m) {
    var el = document.createElement('div');
    el.className = 'tmsg';
    el.innerHTML = '<span class="ic">' + (m.voice ? '🎤' : '👩‍🏫') + '</span><span class="tx"><span class="who">선생님 ' + (m.voice ? '음성 ' : '') + '메시지 · ' + esc(m.num) + '번' +
      (m.q ? ' · 문제 ' + esc(m.q) : '') + '</span>' + esc(m.text) + '</span><span class="bts">' +
      (m.voice ? '<button type="button" class="play wait" disabled>⏳ 받는 중</button>' : '') +
      '<button type="button" class="ok">확인</button></span>';
    var btn = el.querySelector('button.ok');
    btn.onclick = function () {
      btn.disabled = true;
      if (el._audio) { try { el._audio.pause(); } catch (e) { /* 무시 */ } }
      fb.d.set(fb.d.ref(fb.db, path + '/' + id + '/seenAt'), fb.d.serverTimestamp())
        .catch(function (e) { if (window.console) console.warn('메시지 확인 기록 실패:', e && e.message); })
        .then(function () { remove(id); });
    };
    ensureBox().appendChild(el);
    shown[id] = el;
    if (m.voice) voice(fb, path.replace(/^msg\//, 'voice/') + '/' + id, el);
  }
  // 🎙️ 녹음 받아서 한 번 틀기 → [🔊 다시 듣기]
  function voice(fb, vpath, el) {
    var pb = el.querySelector('button.play');
    fb.d.get(fb.d.ref(fb.db, vpath)).then(function (snap) {
      var d = snap.val();
      if (typeof d !== 'string' || d.indexOf('data:audio/') !== 0) { pb.textContent = '소리 없음'; return; }
      var a = new Audio(d);
      el._audio = a;
      var mime = d.slice(5, d.indexOf(';base64') > 0 ? d.indexOf(';base64') : d.indexOf(','));
      if (a.canPlayType && !a.canPlayType(mime.split(';')[0]) && !a.canPlayType(mime)) {
        pb.textContent = '이 기기는 재생 못 함'; return;
      }
      var idle = function () { pb.disabled = false; pb.classList.remove('wait'); pb.textContent = '🔊 다시 듣기'; };
      var play = function () {
        try { a.currentTime = 0; } catch (e) { /* 무시 */ }
        pb.disabled = true; pb.classList.remove('wait'); pb.textContent = '🔊 듣는 중';
        var p = a.play();
        if (p && p.catch) p.catch(function () {          // 저절로 틀기가 막힘 → 학생이 누르면 틈
          pb.disabled = false; pb.classList.add('wait'); pb.textContent = '▶ 눌러서 듣기';
        });
      };
      a.onended = idle;
      a.onerror = function () { pb.disabled = true; pb.classList.remove('wait'); pb.textContent = '재생 오류'; };
      pb.onclick = play;
      play();
    }).catch(function () { pb.textContent = '소리를 못 받음'; pb.classList.remove('wait'); });
  }
  function remove(id) {
    var el = shown[id];
    if (el && el._audio) { try { el._audio.pause(); } catch (e) { /* 무시 */ } }
    if (el && el.parentNode) el.parentNode.removeChild(el);
    delete shown[id];
  }

  function listen() {
    // 진단시스템 화면(index.html) 안의 iframe(분수·소수 페이지)이면 바깥 화면이 이미 듣고 있으므로 말풍선을 두 번 띄우지 않음
    try { if (window.parent !== window && window.parent.__msgJs) return; } catch (e) { /* 다른 주소의 부모 → 직접 들음 */ }
    var c = window.liveConnect && window.liveConnect();
    if (!c) return;   // Firebase 설정 없음
    c.then(function (fb) {
      if (!fb.uid) return;
      var path = 'msg/' + window.liveToday() + '/' + fb.uid;
      fb.d.onValue(fb.d.ref(fb.db, path), function (snap) {
        var all = snap.val() || {}, now = Date.now();
        Object.keys(shown).forEach(function (id) { if (!all[id] || all[id].seenAt) remove(id); });
        Object.keys(all).sort().forEach(function (id) {
          var m = all[id];
          if (!m || m.seenAt || shown[id] || typeof m.at !== 'number' || now - m.at > FRESH) return;
          show(fb, path, id, m);
        });
      }, function () { /* msg 규칙이 아직 없음 → 조용히 */ });
    }).catch(function () { /* 연결 실패: 메시지 없이 그대로 */ });
  }

  function start() { setTimeout(listen, 1500); }   // 첫 화면을 먼저 그리고 연결
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
