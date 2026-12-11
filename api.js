/*
 * api.js — 화면(GitHub Pages)과 서버(GAS)를 이어 주는 파일
 *  1) callApi('함수이름', [인자...]) : GAS에 요청하고 결과를 받습니다.
 *  2) google.script.run 대체품 : 기존 Index.html 코드를 거의 고치지 않고 그대로 쓰도록
 *     google.script.run.withSuccessHandler(…).withFailureHandler(…).함수(…) 형태를 흉내 냅니다.
 *  3) 학생이 제출(submitDiagnostic)하면 교사용 실시간 현황판(live.html)으로도 결과를 보냅니다.
 *     (config.js의 FIREBASE가 채워져 있을 때만)
 */
(function () {
  var STORE_KEY = 'math_api_url';
  var ADMIN_KEY = 'math_admin_pw';

  // 주소 뒤 ?api=… 로 들어오면 이 기기에 저장
  try {
    var p = new URLSearchParams(location.search).get('api');
    if (p) localStorage.setItem(STORE_KEY, p);
  } catch (e) {}

  function getApiUrl() {
    var fromConfig = (window.APP_CONFIG && window.APP_CONFIG.API_URL) || '';
    if (fromConfig) return fromConfig;
    try { return localStorage.getItem(STORE_KEY) || ''; } catch (e) { return ''; }
  }

  function getAdminPassword() {
    try { return sessionStorage.getItem(ADMIN_KEY) || ''; } catch (e) { return ''; }
  }
  window.setAdminPassword = function (pw) {
    try { if (pw) sessionStorage.setItem(ADMIN_KEY, pw); else sessionStorage.removeItem(ADMIN_KEY); } catch (e) {}
  };

  // ---- 실시간 현황판(Firebase)으로 제출 결과 보내기 ----
  // 학생이 제출하면 시트 저장과 별도로 Firebase에도 짧은 기록을 보냅니다.
  // 이름은 보내지 않습니다(학년·반·번호만). 현황판이 이름을 학생명부에서 붙입니다.
  // config.js에 FIREBASE가 비어 있으면 아무 일도 하지 않습니다.
  var FB_VER = '10.12.2';
  var liveConn = null;

  function liveKey(v) {
    // '4학년' → '4' (\uD559\uB144 = '학년'. 페이지 문자 인코딩과 상관없이 작동하도록 코드로 적음)
    var s = String(v == null ? '' : v).replace(/\uD559\uB144/g, '').trim().replace(/[.#$\[\]\/]/g, '_');
    return s || '-';
  }
  window.liveKey = liveKey;

  window.liveToday = function () {
    var tz = (window.APP_CONFIG && window.APP_CONFIG.TIME_ZONE) || 'Asia/Seoul';
    try { return new Intl.DateTimeFormat('sv-SE', { timeZone: tz }).format(new Date()); } // 2026-11-03
    catch (e) { return new Date().toISOString().slice(0, 10); }
  };

  function liveConnect() {
    var cfg = window.APP_CONFIG && window.APP_CONFIG.FIREBASE;
    if (!cfg || !cfg.apiKey || !cfg.databaseURL) return null;
    if (!liveConn) {
      var base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
      liveConn = Promise.all([
        import(base + 'firebase-app.js'),
        import(base + 'firebase-auth.js'),
        import(base + 'firebase-database.js')
      ]).then(function (m) {
        var app = m[0].initializeApp(cfg, 'live-report');
        var auth = m[1].getAuth(app);
        // 학생 기기는 '익명 로그인'으로 쓰기 권한만 얻습니다(읽기는 불가).
        return auth.authStateReady()
          .then(function () { return auth.currentUser || m[1].signInAnonymously(auth); })
          .then(function () { return { db: m[2].getDatabase(app), d: m[2], uid: auth.currentUser && auth.currentUser.uid }; });
      });
      liveConn.catch(function () { liveConn = null; }); // 실패하면 다음 제출 때 다시 시도
    }
    return liveConn;
  }

  window.liveConnect = liveConnect; // help.js(도움 버튼)도 같은 연결을 씁니다
  window.reportLive = function (data) { reportLive(data); }; // 시트에 저장하지 않는 화면(gugudan.html)이 현황판에만 보낼 때 씀

  function reportLive(data) {
    if (!data) return;
    var conn = liveConnect();
    if (!conn) return;
    conn.then(function (fb) {
      var d = fb.d;
      var path = 'live/' + window.liveToday() + '/' + liveKey(data.grade) + '_' + liveKey(data.classNum) + '/' + liveKey(data.studentNum);
      var marks = (Array.isArray(data.results) ? data.results : [])
        .slice(0, 20).map(function (r) { return String(r).trim().toUpperCase() === 'O' ? 'O' : 'X'; }).join('');
      return d.push(d.ref(fb.db, path), {
        op: String(data.operation || '').slice(0, 40),
        level: String(data.level || '').slice(0, 120),
        score: Math.max(0, Math.min(100, Number(data.score) || 0)),
        sec: Math.max(0, Math.min(36000, Math.round(Number(data.timeSeconds) || 0))),
        results: marks,
        at: d.serverTimestamp()
      });
    }).catch(function (e) {
      // 현황판 전송이 실패해도 학생 화면과 시트 저장에는 영향이 없습니다.
      if (window.console) console.warn('실시간 현황판 전송 실패:', e && e.message ? e.message : e);
    });
  }

  // ---- 학생 구글 로그인 (2026-12-02) ----
  // 첫 화면(login.js)과 문제 화면(iframe·단원평가 등)이 같은 'student-login' 로그인을 씁니다.
  // 같은 주소(github.io)라 한 번 로그인하면 다른 화면에서도 그 로그인이 그대로 이어집니다.
  var loginConn = null;
  window.loginAuth = function () {
    var cfg = window.APP_CONFIG && window.APP_CONFIG.FIREBASE;
    if (!cfg || !cfg.apiKey) return Promise.reject(new Error('로그인 설정(FIREBASE)이 없습니다.'));
    if (!loginConn) {
      var base = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
      loginConn = Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]).then(function (m) {
        return { am: m[1], auth: m[1].getAuth(m[0].initializeApp(cfg, 'student-login')) };
      });
      loginConn.catch(function () { loginConn = null; });
    }
    return loginConn;
  };
  // 로그인 증표(없으면 '') — 서버가 이것으로 누구인지 확인하고 본인 기록만 저장합니다
  //  - 증표는 1시간마다 새로 받아야 해서, 오래 풀다가 제출하면 그 순간 새로 받습니다. 인터넷이 잠깐 끊겨 못 받으면
  //    예전에는 빈 증표를 보내 '로그인을 해야 저장돼요'가 떴음(로그인했는데도) → 두 번 더 받아 보고,
  //    그래도 안 되면 '잠깐 안 됐어요, 다시 시도'로 알림 (진단 결과 저장은 자동으로 다시 시도함) (2026-12-07)
  function loginToken() {
    var conn;
    try { conn = window.loginAuth(); } catch (e) { return Promise.resolve(''); }
    return conn.catch(function () { return null; }).then(function (a) {
      if (!a) return '';
      return a.auth.authStateReady().then(function () {
        var u = a.auth.currentUser;
        if (!u || u.isAnonymous) return '';            // 정말 로그인하지 않음 → 서버가 '로그인해야 저장돼요'
        var tries = 0;
        function get(force) {
          return u.getIdToken(force).catch(function (err) {
            if (tries++ >= 2) {
              var e = new Error('로그인 확인이 잠깐 안 됐어요(인터넷 연결). 푼 것은 그대로 있으니 잠시 후 다시 제출해 주세요.');
              e.retryable = true;
              throw e;
            }
            return new Promise(function (ok) { setTimeout(ok, 1500 * tries); }).then(function () { return get(true); });
          });
        }
        return get(false);
      });
    });
  }
  // 서버(계정.gs LEARN_GUARDED)가 로그인을 확인하는 저장
  var NEED_TOKEN = { submitDiagnostic: 1, submitHundred: 1, submitGugudan: 1, submitUnitTest: 1, submitHelpRequest: 1, submitReflection: 1 };

  // 서버에 한 번 요청
  function callOnce(action, args) {
    var url = getApiUrl();
    if (!url) return Promise.reject(new Error('서버 주소가 설정되지 않았습니다. config.js의 API_URL을 채워 주세요.'));
    return (NEED_TOKEN[action] ? loginToken() : Promise.resolve('')).then(function (idToken) {
      var body = { action: action, args: args || [], adminPassword: getAdminPassword() };
      if (idToken) body.idToken = idToken;
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // CORS 사전요청을 피하는 방식
        body: JSON.stringify(body)
      });
    })
      .then(function (r) {
        if (!r.ok) { var e = new Error('서버 연결에 실패했습니다 (' + r.status + ')'); e.retryable = (r.status === 429 || r.status >= 500); throw e; }
        return r.json();
      }, function (netErr) {
        if (netErr && netErr.retryable) throw netErr;   // 로그인 증표를 못 받은 경우: 그 안내를 그대로
        var e = new Error('인터넷 연결이 잠깐 끊겼습니다.'); e.retryable = true; throw e; // 네트워크 오류
      })
      .then(function (res) {
        if (!res || !res.ok) {
          var msg = (res && res.error) || '서버 응답이 올바르지 않습니다.';
          var e = new Error(msg);
          // 서버가 '한꺼번에 저장 중'(LOCK_BUSY)이거나 잠깐 탈이 난 경우만 다시 시도
          e.retryable = /한꺼번에|잠시 후 다시/.test(msg);
          throw e;
        }
        return res.result;
      });
  }

  // 진단 결과 저장(submitDiagnostic)은 실패해도 자동으로 몇 번 더 시도합니다. (2026-11-04)
  //  - 반 전체가 동시에 제출해 서버가 붐빌 때, 학생이 '다시 저장'을 연달아 눌러 요청이 폭주하지 않도록
  //  - 기다리는 간격을 점점 늘리고(4→8→15→25→40초), 기기마다 조금씩 어긋나게(±30%) 해서 한꺼번에 몰리지 않게 함
  //  - 같은 결과를 그대로 다시 보내므로 서버의 '2분 안 같은 결과는 한 번만 저장'이 작동해 중복 줄이 생기지 않음
  var RETRY_WAIT = [4, 8, 15, 25, 40];
  window.callApi = function (action, args, opts) {
    opts = opts || {};
    if (action !== 'submitDiagnostic') return callOnce(action, args);
    try { reportLive(args && args[0]); } catch (e) { /* 무시 — 현황판은 한 번만 보냄 */ }
    var attempt = 0;
    function run() {
      return callOnce(action, args).catch(function (err) {
        if (!err.retryable || attempt >= RETRY_WAIT.length) throw err;
        var wait = Math.round(RETRY_WAIT[attempt] * (0.7 + Math.random() * 0.6));
        attempt++;
        if (typeof opts.onRetry === 'function') { try { opts.onRetry(attempt, RETRY_WAIT.length, wait, err); } catch (e) {} }
        return new Promise(function (ok) { setTimeout(ok, wait * 1000); }).then(run);
      });
    }
    return run();
  };

  // ---- google.script.run 대체품 ----
  function makeRunner(onSuccess, onFailure) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (fn) { return makeRunner(fn, onFailure); };
        if (name === 'withFailureHandler') return function (fn) { return makeRunner(onSuccess, fn); };
        if (name === 'withUserObject') return function () { return makeRunner(onSuccess, onFailure); };
        return function () {
          var args = Array.prototype.slice.call(arguments);
          window.callApi(String(name), args)
            .then(function (result) { if (onSuccess) onSuccess(result); })
            .catch(function (err) {
              if (onFailure) onFailure(err);
              else alert(err.message);
            });
        };
      }
    });
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = makeRunner(null, null);
})();
