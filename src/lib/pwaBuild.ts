import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildManifestJson, SW_CACHE_PREFIX } from './pwa.ts';

const PRECACHE_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.webmanifest',
  '.json',
  '.svg',
  '.png',
  '.ico',
  '.webp',
  '.woff',
  '.woff2',
]);

export interface DistAssetEntry {
  urlPath: string;
  absPath: string;
  content: Buffer;
}

/**
 * Collect all indispensable own build assets from distDir (including lazy chunks).
 * Excludes sw.js itself and source maps.
 */
export function collectDistAssets(distDir: string): DistAssetEntry[] {
  const results: DistAssetEntry[] = [];

  function walk(currentDir: string) {
    if (!fs.existsSync(currentDir)) return;
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(absPath);
        continue;
      }
      if (!entry.isFile()) continue;

      const relPosix = path.relative(distDir, absPath).split(path.sep).join('/');
      if (relPosix === 'sw.js' || relPosix.endsWith('.map')) {
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!PRECACHE_EXTENSIONS.has(ext)) {
        continue;
      }
      results.push({
        urlPath: `/${relPosix}`,
        absPath,
        content: fs.readFileSync(absPath),
      });
    }
  }

  walk(distDir);
  results.sort((a, b) => a.urlPath.localeCompare(b.urlPath));
  return results;
}

export function computePrecacheVersion(entries: Array<{ urlPath: string; content: Buffer }>): string {
  const hash = crypto.createHash('sha256');
  const sorted = [...entries].sort((a, b) => a.urlPath.localeCompare(b.urlPath));
  for (const item of sorted) {
    hash.update(item.urlPath);
    hash.update('\0');
    hash.update(item.content);
    hash.update('\0');
  }
  return `${SW_CACHE_PREFIX}${hash.digest('hex').slice(0, 16)}`;
}

export function generateServiceWorkerSource(params: {
  cacheVersion: string;
  precachePaths: string[];
}): string {
  const uniquePaths = Array.from(new Set(params.precachePaths)).sort((a, b) => a.localeCompare(b, 'en'));
  return `/* Native production-only Service Worker for Opportunity Planbook */
const CACHE_NAME = ${JSON.stringify(params.cacheVersion)};
const CACHE_PREFIX = ${JSON.stringify(SW_CACHE_PREFIX)};
const PRECACHE_URLS = ${JSON.stringify(uniquePaths, null, 2)};

function classifyRequest(request) {
  if (request.method !== 'GET') return 'bypass';
  var parsed;
  try {
    parsed = new URL(request.url);
  } catch (e) {
    return 'bypass';
  }
  if (parsed.origin !== self.location.origin) return 'bypass';
  if (parsed.pathname === '/api' || parsed.pathname.indexOf('/api/') === 0) return 'bypass';
  if (PRECACHE_URLS.indexOf(parsed.pathname) !== -1) return 'precache-asset';
  if (request.mode === 'navigate') {
    var lastSegment = parsed.pathname.split('/').pop() || '';
    var hasExt = /\\.[a-z0-9]+$/i.test(lastSegment);
    if (!hasExt || lastSegment.slice(-5).toLowerCase() === '.html') {
      return 'navigation-fallback';
    }
  }
  return 'bypass';
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    Promise.all(
      PRECACHE_URLS.map(function (assetPath) {
        return fetch(new Request(assetPath, { cache: 'reload', credentials: 'same-origin' })).then(function (response) {
          if (!response || !response.ok || response.type !== 'basic') {
            throw new Error('Falha ao armazenar ativo indispensável no cache offline: ' + assetPath);
          }
          return { assetPath: assetPath, response: response };
        });
      })
    ).then(function (fetchedAssets) {
      return caches.has(CACHE_NAME).then(function (existedBefore) {
        return caches.open(CACHE_NAME).then(function (cache) {
          return Promise.all(
            fetchedAssets.map(function (entry) {
              return cache.put(entry.assetPath, entry.response);
            })
          ).catch(function (putErr) {
            if (!existedBefore) {
              return caches.delete(CACHE_NAME).then(function () {
                throw putErr;
              });
            }
            throw putErr;
          });
        });
      });
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME;
            })
            .map(function (oldKey) {
              return caches.delete(oldKey);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'CHECK_OFFLINE_READY') {
    var replyPort = event.ports && event.ports[0];
    function sendReply(payload) {
      if (replyPort) {
        replyPort.postMessage(payload);
      } else if (event.source && event.source.postMessage) {
        event.source.postMessage(payload);
      }
    }
    caches
      .has(CACHE_NAME)
      .then(function (exists) {
        if (!exists) {
          sendReply({
            type: 'OFFLINE_READY_STATUS',
            ready: false,
            version: CACHE_NAME,
            cachedCount: 0,
            expectedCount: PRECACHE_URLS.length
          });
          return;
        }
        return caches
          .open(CACHE_NAME)
          .then(function (cache) {
            return Promise.all(
              PRECACHE_URLS.map(function (assetPath) {
                return cache.match(assetPath);
              })
            );
          })
          .then(function (matches) {
            var cachedCount = matches.filter(function (res) {
              return Boolean(res && (res.ok === undefined || res.ok));
            }).length;
            sendReply({
              type: 'OFFLINE_READY_STATUS',
              ready: cachedCount === PRECACHE_URLS.length && PRECACHE_URLS.length > 0,
              version: CACHE_NAME,
              cachedCount: cachedCount,
              expectedCount: PRECACHE_URLS.length
            });
          });
      })
      .catch(function () {
        sendReply({
          type: 'OFFLINE_READY_STATUS',
          ready: false,
          version: CACHE_NAME,
          cachedCount: 0,
          expectedCount: PRECACHE_URLS.length
        });
      });
  }
});

self.addEventListener('fetch', function (event) {
  var decision = classifyRequest(event.request);
  if (decision === 'bypass') return;

  var targetKey = decision === 'navigation-fallback' ? '/index.html' : new URL(event.request.url).pathname;
  event.respondWith(
    caches.has(CACHE_NAME).then(function (exists) {
      if (!exists) return fetch(event.request);
      return caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(targetKey).then(function (cached) {
          return cached || fetch(event.request);
        });
      });
    })
  );
});
`;
}

/**
 * Emit manifest.webmanifest and versioned sw.js into distDir after Vite build finishes.
 */
export function emitProductionPwaArtifacts(distDir: string): {
  cacheVersion: string;
  precachePaths: string[];
} {
  const manifestAbs = path.join(distDir, 'manifest.webmanifest');
  fs.writeFileSync(manifestAbs, buildManifestJson(), 'utf-8');

  const assets = collectDistAssets(distDir);
  const cacheVersion = computePrecacheVersion(assets);
  const precachePaths = Array.from(new Set(assets.map((a) => a.urlPath))).sort((a, b) => a.localeCompare(b, 'en'));
  if (!precachePaths.includes('/index.html')) {
    throw new Error('Build inválido: /index.html ausente para precache offline.');
  }

  const swAbs = path.join(distDir, 'sw.js');
  const swCode = generateServiceWorkerSource({ cacheVersion, precachePaths });
  fs.writeFileSync(swAbs, swCode, 'utf-8');

  return { cacheVersion, precachePaths };
}
