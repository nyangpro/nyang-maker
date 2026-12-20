/* 냥이 만들기 — 홈 화면 설치(PWA)용 서비스 워커
   · HTML(index/about/privacy)은 network-first: 온라인일 때 항상 최신 + GA4/AdSense/Polar 최신 스크립트.
   · 정적 자산(아이콘·매니페스트·sfx)은 cache-first (런타임 캐시).
   · 외부 출처(googletagmanager, google-analytics, googlesyndication, supabase, polar 등)는
     아예 가로채지 않습니다(fetch 리스너가 즉시 return → 브라우저가 그대로 처리, 캐시도 안 함). */
'use strict';

var CACHE_VERSION = 'nyang-pwa-v2';
var HTML_CACHE = CACHE_VERSION + '-html';
var STATIC_CACHE = CACHE_VERSION + '-static';

var PRECACHE_HTML = ['./', './index.html', './about.html', './privacy.html'];
var PRECACHE_STATIC = [
  './manifest.webmanifest',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    Promise.all([
      caches.open(HTML_CACHE).then(function (c) { return c.addAll(PRECACHE_HTML); }),
      caches.open(STATIC_CACHE).then(function (c) { return c.addAll(PRECACHE_STATIC); })
    ]).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf(CACHE_VERSION) !== 0) return caches.delete(k);
        return Promise.resolve();
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isHtmlPath(pathname) {
  return pathname.charAt(pathname.length - 1) === '/' || /\.html$/i.test(pathname);
}

function isStaticPath(pathname) {
  return /\/sfx\/[^/]+\.(m4a|mp3)$/i.test(pathname) ||
    /\/(icon-192\.png|icon-512\.png|icon-512-maskable\.png|apple-touch-icon\.png|favicon\.svg|manifest\.webmanifest)$/i.test(pathname);
}

function networkFirstHtml(request) {
  return caches.open(HTML_CACHE).then(function (cache) {
    return fetch(request).then(function (response) {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(function () {});
      }
      return response;
    }).catch(function () {
      return cache.match(request, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return cache.match('./').then(function (shell) {
          if (shell) return shell;
          return new Response('오프라인 상태예요. 연결되면 다시 열어 주세요.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      });
    });
  });
}

function cacheFirstStatic(request) {
  return caches.open(STATIC_CACHE).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(request).then(function (response) {
        // 200 전체 응답만 캐시(206 Partial·오류 응답은 캐시하지 않음)
        if (response && response.status === 200 && response.type === 'basic') {
          cache.put(request, response.clone()).catch(function () {});
        }
        return response;
      }).catch(function () {
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  // 외부 출처는 절대 가로채지 않음 (분석·광고·결제·Supabase 등)
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' || isHtmlPath(url.pathname)) {
    event.respondWith(networkFirstHtml(request));
    return;
  }
  if (isStaticPath(url.pathname)) {
    event.respondWith(cacheFirstStatic(request));
  }
});
