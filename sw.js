/*
 * sw.js — 태블릿에서 '앱으로 설치'할 수 있게 하는 서비스 워커 (2026-12-20)
 *
 *  - 화면이나 문제 파일을 저장(캐시)해 두지 않습니다. 언제나 서버에서 새로 받습니다.
 *    → 새 버전 배포·update-check.js의 자동 새로고침은 예전과 똑같이 작동합니다.
 *  - 하는 일은 하나뿐: 인터넷이 끊겨 화면을 못 받으면 하얀 오류 화면 대신 '인터넷 연결을 확인해 주세요' 안내를 보여 줍니다.
 *  - 문제를 풀던 중에 잠깐 끊긴 경우는 해당 없음(이미 열린 화면은 그대로). 새 화면을 열 때만 해당됩니다.
 *  - 이 파일을 지우려면: 파일을 비우지 말고, 아래 내용 대신 self.registration.unregister() 한 줄만 남겨 배포하세요.
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

var OFFLINE = '<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"><title>연결 끊김</title></head>' +
  '<body style="font-family:\'Malgun Gothic\',sans-serif;background:#f0f2f5;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0;">' +
  '<div style="background:#fff;border-radius:12px;padding:32px 28px;text-align:center;box-shadow:0 4px 12px rgba(0,0,0,.1);max-width:420px;">' +
  '<div style="font-size:48px;">📶</div><h2 style="color:#003366;margin:10px 0;">인터넷 연결을 확인해 주세요</h2>' +
  '<p style="color:#475569;line-height:1.6;">와이파이가 연결되면 아래 단추를 눌러 주세요.</p>' +
  '<button onclick="location.reload()" style="font-size:18px;font-weight:bold;padding:12px 28px;border:none;border-radius:8px;background:#003366;color:#fff;">🔄 다시 열기</button>' +
  '</div></body></html>';

self.addEventListener('fetch', function (e) {
  if (e.request.mode !== 'navigate') return;          // 화면(페이지) 열기만 지켜봄, 나머지는 손대지 않음
  e.respondWith(fetch(e.request).catch(function () {
    return new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }));
});
