import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  APP_MANIFEST_CONFIG,
  buildManifestJson,
  classifyCacheRequest,
  shouldDeleteCacheKey,
  SW_CACHE_PREFIX,
} from '../src/lib/pwa';
import {
  collectDistAssets,
  computePrecacheVersion,
  emitProductionPwaArtifacts,
  generateServiceWorkerSource,
} from '../src/lib/pwaBuild';

const asyncTests: Array<{ name: string; fn: () => Promise<'skipped' | void> }> = [];

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function runAsyncTest(name: string, fn: () => Promise<'skipped' | void>) {
  asyncTests.push({ name, fn });
}

class FakeRequest {
  url: string;
  method: string;
  mode: string;
  cache: string;
  credentials: string;

  constructor(
    input: string | FakeRequest,
    init: { method?: string; mode?: string; cache?: string; credentials?: string } = {},
  ) {
    if (typeof input === 'string') {
      this.url = input.startsWith('http://') || input.startsWith('https://')
        ? input
        : new URL(input, 'https://planbook.exemplo.local').toString();
      this.method = (init.method || 'GET').toUpperCase();
      this.mode = init.mode || 'same-origin';
      this.cache = init.cache || 'default';
      this.credentials = init.credentials || 'same-origin';
    } else {
      this.url = input.url;
      this.method = (init.method || input.method).toUpperCase();
      this.mode = init.mode || input.mode;
      this.cache = init.cache || input.cache;
      this.credentials = init.credentials || input.credentials;
    }
  }
}

class FakeResponse {
  body: string;
  status: number;
  ok: boolean;
  type: string;
  headers: Record<string, string>;

  constructor(
    body = '',
    init: { status?: number; type?: string; headers?: Record<string, string> } = {},
  ) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type ?? 'basic';
    this.headers = init.headers ?? {};
  }

  async text() {
    return this.body;
  }

  clone() {
    return new FakeResponse(this.body, {
      status: this.status,
      type: this.type,
      headers: { ...this.headers },
    });
  }
}

function createFakeCacheStorage(origin: string) {
  const store = new Map<string, Map<string, FakeResponse>>();
  let failPutAfterCount: number | null = null;
  let putCalls = 0;

  const normalizeKey = (reqOrUrl: string | FakeRequest): string => {
    const raw = typeof reqOrUrl === 'string' ? reqOrUrl : reqOrUrl.url;
    const parsed = new URL(raw, origin);
    return parsed.pathname + parsed.search;
  };

  const makeCache = (cacheName: string) => {
    let entries = store.get(cacheName);
    if (!entries) {
      entries = new Map<string, FakeResponse>();
      store.set(cacheName, entries);
    }
    return {
      async put(reqOrUrl: string | FakeRequest, response: FakeResponse) {
        putCalls += 1;
        if (failPutAfterCount !== null && putCalls > failPutAfterCount) {
          throw Object.assign(new Error('Quota exceeded in cache.put'), { name: 'QuotaExceededError' });
        }
        entries!.set(normalizeKey(reqOrUrl), response);
      },
      async match(reqOrUrl: string | FakeRequest) {
        return entries!.get(normalizeKey(reqOrUrl));
      },
      async delete(reqOrUrl: string | FakeRequest) {
        return entries!.delete(normalizeKey(reqOrUrl));
      },
      async keys() {
        return Array.from(entries!.keys()).map((k) => new FakeRequest(new URL(k, origin).toString()));
      },
    };
  };

  return {
    store,
    setFailPutAfter(limit: number | null) {
      failPutAfterCount = limit;
      putCalls = 0;
    },
    api: {
      async has(cacheName: string) {
        return store.has(cacheName);
      },
      async open(cacheName: string) {
        return makeCache(cacheName);
      },
      async keys() {
        return Array.from(store.keys());
      },
      async delete(cacheName: string) {
        return store.delete(cacheName);
      },
      async match(reqOrUrl: string | FakeRequest) {
        const key = normalizeKey(reqOrUrl);
        for (const entries of store.values()) {
          const hit = entries.get(key);
          if (hit) return hit;
        }
        return undefined;
      },
    },
  };
}

interface SwHarness {
  cacheStorage: ReturnType<typeof createFakeCacheStorage>;
  fetchCalls: string[];
  getSkipWaitingCount: () => number;
  getClaimCount: () => number;
  setFetchHandler: (fn: (req: FakeRequest) => Promise<FakeResponse>) => void;
  dispatchInstall: () => Promise<void>;
  dispatchActivate: () => Promise<void>;
  dispatchMessage: (data: unknown) => Promise<unknown>;
  dispatchFetch: (url: string, opts?: { method?: string; mode?: string }) => Promise<{
    handled: boolean;
    response?: FakeResponse;
  }>;
  readMetadata: () => { cacheName: string; precacheUrls: string[] };
}

function bootSwInIsolatedVm(swCode: string, origin = 'https://planbook.exemplo.local'): SwHarness {
  const cacheStorage = createFakeCacheStorage(origin);
  const fetchCalls: string[] = [];
  let skipWaitingCount = 0;
  let claimCount = 0;
  let fetchHandler: (req: FakeRequest) => Promise<FakeResponse> = async () => {
    throw new Error('Network offline');
  };

  const listeners = new Map<string, Array<(event: unknown) => void>>();

  const addEventListener = (type: string, fn: (event: unknown) => void) => {
    const arr = listeners.get(type) || [];
    arr.push(fn);
    listeners.set(type, arr);
  };

  const swSelf: Record<string, unknown> = {
    location: new URL(`${origin}/sw.js`),
    caches: cacheStorage.api,
    clients: {
      claim: async () => {
        claimCount += 1;
      },
    },
    skipWaiting: () => {
      skipWaitingCount += 1;
      return Promise.resolve();
    },
    addEventListener,
  };
  swSelf.self = swSelf;

  const sandbox: Record<string, unknown> = {
    self: swSelf,
    caches: cacheStorage.api,
    URL,
    Request: class extends FakeRequest {
      constructor(input: string | FakeRequest, init?: { method?: string; mode?: string; cache?: string; credentials?: string }) {
        if (typeof input === 'string' && !input.startsWith('http://') && !input.startsWith('https://')) {
          super(new URL(input, origin).toString(), init);
        } else {
          super(input, init);
        }
      }
    },
    Response: FakeResponse,
    fetch: (input: string | FakeRequest) => {
      const req = typeof input === 'string' ? new FakeRequest(new URL(input, origin).toString()) : input;
      fetchCalls.push(req.url);
      return fetchHandler(req);
    },
    addEventListener,
  };

  const wrapped = `${swCode}\n;globalThis.__swMeta = { cacheName: CACHE_NAME, precacheUrls: PRECACHE_URLS };`;
  // Test only: load the locally generated worker, never user-provided source.
  const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(wrapped, context, { filename: 'sw.js' });

  return {
    cacheStorage,
    fetchCalls,
    getSkipWaitingCount: () => skipWaitingCount,
    getClaimCount: () => claimCount,
    setFetchHandler: (fn) => {
      fetchHandler = fn;
    },
    readMetadata: () => sandbox.__swMeta as { cacheName: string; precacheUrls: string[] },
    async dispatchInstall() {
      const handlers = listeners.get('install') || [];
      assert.equal(handlers.length, 1, 'Expected single install listener');
      const waits: Promise<unknown>[] = [];
      handlers[0]({
        waitUntil: (p: Promise<unknown>) => {
          waits.push(p);
        },
      });
      await Promise.all(waits);
    },
    async dispatchActivate() {
      const handlers = listeners.get('activate') || [];
      assert.equal(handlers.length, 1, 'Expected single activate listener');
      const waits: Promise<unknown>[] = [];
      handlers[0]({
        waitUntil: (p: Promise<unknown>) => {
          waits.push(p);
        },
      });
      await Promise.all(waits);
    },
    async dispatchMessage(data: unknown) {
      const handlers = listeners.get('message') || [];
      assert.equal(handlers.length, 1, 'Expected single message listener');
      return new Promise((resolve) => {
        let resolved = false;
        const port = {
          postMessage: (msg: unknown) => {
            resolved = true;
            resolve(msg);
          },
        };
        handlers[0]({
          data,
          ports: [port],
          source: port,
        });
        setTimeout(() => {
          if (!resolved) resolve(undefined);
        }, 25);
      });
    },
    async dispatchFetch(url: string, opts: { method?: string; mode?: string } = {}) {
      const handlers = listeners.get('fetch') || [];
      assert.equal(handlers.length, 1, 'Expected single fetch listener');
      const req = new FakeRequest(url, opts);
      let respondedPromise: Promise<FakeResponse> | null = null;
      handlers[0]({
        request: req,
        respondWith: (p: Promise<FakeResponse> | FakeResponse) => {
          respondedPromise = Promise.resolve(p);
        },
      });
      if (!respondedPromise) {
        return { handled: false };
      }
      const response = await respondedPromise;
      return { handled: true, response };
    },
  };
}

async function verifySwExecutionInVm(
  swCode: string,
  assetPayloads: Record<string, string>,
  label: string,
) {
  const origin = 'https://planbook.exemplo.local';
  const sw = bootSwInIsolatedVm(swCode, origin);
  const meta = sw.readMetadata();

  assert.ok(meta.cacheName.startsWith(SW_CACHE_PREFIX), `${label}: invalid cacheName`);
  assert.ok(meta.precacheUrls.includes('/index.html'), `${label}: missing /index.html`);
  assert.ok(meta.precacheUrls.includes('/manifest.webmanifest'), `${label}: missing /manifest.webmanifest`);

  // Seed a prior version cache and an unrelated third-party/browser cache
  const previousCacheKey = `${SW_CACHE_PREFIX}0000000000000000`;
  const otherCacheKey = 'outro-cache-browser-v1';
  const prevCache = await sw.cacheStorage.api.open(previousCacheKey);
  await prevCache.put('/index.html', new FakeResponse('<html>old</html>'));
  const otherCache = await sw.cacheStorage.api.open(otherCacheKey);
  await otherCache.put('/custom', new FakeResponse('keep-me'));

  // 1) Partial install failure (1 asset returns 404): must reject, NOT create partial new cache, preserve old cache & other cache
  const failingPath = meta.precacheUrls[meta.precacheUrls.length - 1];
  sw.setFetchHandler(async (req) => {
    const p = new URL(req.url).pathname;
    if (p === failingPath) {
      return new FakeResponse('Not found', { status: 404, type: 'basic' });
    }
    return new FakeResponse(assetPayloads[p] ?? `asset:${p}`, { status: 200, type: 'basic' });
  });

  await assert.rejects(() => sw.dispatchInstall(), /Falha ao armazenar ativo indispensável/);
  assert.equal(await sw.cacheStorage.api.has(meta.cacheName), false, `${label}: partial failed install must not leave new cache`);
  assert.equal(await sw.cacheStorage.api.has(previousCacheKey), true, `${label}: old version cache must remain intact`);
  assert.equal(await sw.cacheStorage.api.has(otherCacheKey), true, `${label}: unrelated cache must remain intact`);

  // Also ensure CHECK_OFFLINE_READY does not report ready or create ghost empty cache when CACHE_NAME is absent
  const preInstallReady = (await sw.dispatchMessage({ type: 'CHECK_OFFLINE_READY' })) as {
    type: string;
    ready: boolean;
    cachedCount: number;
    expectedCount: number;
  };
  assert.equal(preInstallReady.type, 'OFFLINE_READY_STATUS');
  assert.equal(preInstallReady.ready, false);
  assert.equal(preInstallReady.cachedCount, 0);
  assert.equal(preInstallReady.expectedCount, meta.precacheUrls.length);
  assert.equal(await sw.cacheStorage.api.has(meta.cacheName), false, `${label}: CHECK_OFFLINE_READY must not create empty cache`);

  // 2) Full install + rollback check on cache.put QuotaExceededError
  sw.setFetchHandler(async (req) => {
    const p = new URL(req.url).pathname;
    return new FakeResponse(assetPayloads[p] ?? `asset:${p}`, { status: 200, type: 'basic' });
  });
  if (meta.precacheUrls.length >= 2) {
    sw.cacheStorage.setFailPutAfter(1);
    await assert.rejects(() => sw.dispatchInstall(), /Quota exceeded/);
    assert.equal(await sw.cacheStorage.api.has(meta.cacheName), false, `${label}: cache.put failure must roll back new cache`);
    assert.equal(await sw.cacheStorage.api.has(previousCacheKey), true);
    sw.cacheStorage.setFailPutAfter(null);
  }

  // 3) Successful full install: must NOT auto-skipWaiting inside install
  await sw.dispatchInstall();
  assert.equal(sw.getSkipWaitingCount(), 0, `${label}: install must not call skipWaiting automatically`);
  assert.equal(await sw.cacheStorage.api.has(meta.cacheName), true);

  // Explicit SKIP_WAITING confirmation
  await sw.dispatchMessage({ type: 'SKIP_WAITING' });
  assert.equal(sw.getSkipWaitingCount(), 1);

  // Activate cleans ONLY old op-planbook-* cache, keeps unrelated cache & claims clients
  await sw.dispatchActivate();
  assert.equal(sw.getClaimCount(), 1);
  assert.equal(await sw.cacheStorage.api.has(previousCacheKey), false, `${label}: activate should prune old op-planbook-* cache`);
  assert.equal(await sw.cacheStorage.api.has(otherCacheKey), true, `${label}: activate must not delete unrelated caches`);
  assert.equal(await sw.cacheStorage.api.has(meta.cacheName), true);

  // 4) Readiness check: full cache => true; missing 1 resource => false (no false readiness!)
  const fullStatus = (await sw.dispatchMessage({ type: 'CHECK_OFFLINE_READY' })) as {
    ready: boolean;
    cachedCount: number;
    expectedCount: number;
  };
  assert.equal(fullStatus.ready, true);
  assert.equal(fullStatus.cachedCount, meta.precacheUrls.length);
  assert.equal(fullStatus.expectedCount, meta.precacheUrls.length);

  const activeCache = await sw.cacheStorage.api.open(meta.cacheName);
  const removedAsset = meta.precacheUrls.find((p) => p !== '/index.html') || '/manifest.webmanifest';
  const backupRemoved = await activeCache.match(removedAsset);
  await activeCache.delete(removedAsset);

  const partialStatus = (await sw.dispatchMessage({ type: 'CHECK_OFFLINE_READY' })) as {
    ready: boolean;
    cachedCount: number;
    expectedCount: number;
  };
  assert.equal(partialStatus.ready, false, `${label}: must report false readiness when a resource is missing`);
  assert.equal(partialStatus.cachedCount, meta.precacheUrls.length - 1);

  // Restore missing resource so offline fetch checks work on full cache
  if (backupRemoved) {
    await activeCache.put(removedAsset, backupRemoved);
  }

  // 5) Simulate OFFLINE network (every fetch call rejects)
  sw.fetchCalls.length = 0;
  sw.setFetchHandler(async () => {
    throw new TypeError('Offline');
  });

  // Navigation offline with query strings & SPA routes must resolve cached /index.html without network
  for (const navUrl of [
    `${origin}/`,
    `${origin}/?utm_source=smoke&aba=agenda`,
    `${origin}/oportunidades?grupo=academico&busca=bolsa`,
    `${origin}/candidaturas?etapa=preparacao&visao=lista`,
    `${origin}/calendario?filtro=beneficio`,
    `${origin}/index.html?view=calendario`,
  ]) {
    const res = await sw.dispatchFetch(navUrl, { method: 'GET', mode: 'navigate' });
    assert.equal(res.handled, true, `${label}: expected SW to handle offline navigation ${navUrl}`);
    assert.equal(res.response?.status, 200);
    assert.equal(await res.response?.text(), assetPayloads['/index.html']);
  }

  // On-demand / lazy chunks & own assets offline
  for (const assetPath of meta.precacheUrls) {
    const res = await sw.dispatchFetch(`${origin}${assetPath}`, { method: 'GET', mode: 'cors' });
    assert.equal(res.handled, true, `${label}: expected precached asset ${assetPath} to be served offline`);
    assert.equal(res.response?.status, 200);
    if (assetPayloads[assetPath] !== undefined) {
      assert.equal(await res.response?.text(), assetPayloads[assetPath]);
    }
  }
  assert.equal(sw.fetchCalls.length, 0, `${label}: offline hits should not invoke network fetch`);

  // 6) Exclusions: /api, /api/*, third-party URLs, non-GET methods, non-precached chunks, exports
  const snapshotCachesBefore = new Map(
    Array.from(sw.cacheStorage.store.entries()).map(([k, v]) => [k, v.size]),
  );

  const bypassCases: Array<{ url: string; method?: string; mode?: string }> = [
    { url: `${origin}/api`, method: 'GET', mode: 'cors' },
    { url: `${origin}/api/opportunities?page=1`, method: 'GET', mode: 'cors' },
    { url: `${origin}/api/auth`, method: 'GET', mode: 'navigate' },
    { url: 'https://fonts.googleapis.com/css2?family=Manrope', method: 'GET', mode: 'no-cors' },
    { url: 'https://fonts.gstatic.com/s/manrope/v1/font.woff2', method: 'GET', mode: 'cors' },
    { url: 'https://externo.exemplo.org/edital.pdf', method: 'GET', mode: 'navigate' },
    { url: `${origin}/assets/index-main.js`, method: 'POST', mode: 'cors' },
    { url: `${origin}/oportunidades`, method: 'PUT', mode: 'cors' },
    { url: `${origin}/index.html`, method: 'DELETE', mode: 'cors' },
    { url: `${origin}/index.html`, method: 'HEAD', mode: 'same-origin' },
    { url: `${origin}/assets/nao-existe-sob-demanda.js`, method: 'GET', mode: 'cors' },
    { url: `${origin}/backup.json?dl=1`, method: 'GET', mode: 'navigate' },
    { url: `${origin}/prazos.ics`, method: 'GET', mode: 'navigate' },
  ];

  for (const tc of bypassCases) {
    const res = await sw.dispatchFetch(tc.url, { method: tc.method, mode: tc.mode });
    assert.equal(res.handled, false, `${label}: expected bypass for ${tc.method} ${tc.url} (${tc.mode})`);
  }

  for (const [cacheKey, prevSize] of snapshotCachesBefore.entries()) {
    assert.equal(
      sw.cacheStorage.store.get(cacheKey)?.size,
      prevSize,
      `${label}: bypassed requests must not mutate cache ${cacheKey}`,
    );
  }
}

runTest('Manifest & Brand: generates valid pt-BR Web App Manifest with empty official icons and no invented icons', () => {
  const raw = buildManifestJson();
  const parsed = JSON.parse(raw) as typeof APP_MANIFEST_CONFIG;

  assert.equal(parsed.id, '/');
  assert.equal(parsed.name, 'Opportunity Planbook');
  assert.ok(parsed.short_name.length > 0 && parsed.short_name.length <= 12);
  assert.equal(parsed.start_url, '/');
  assert.equal(parsed.scope, '/');
  assert.equal(parsed.display, 'standalone');
  assert.equal(parsed.lang, 'pt-BR');
  assert.deepEqual(parsed.icons, []);

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
  assert.ok(indexHtml.includes('<link rel="manifest" href="/manifest.webmanifest" />'));
  assert.ok(!/rel=["'](?:icon|shortcut icon|apple-touch-icon)["']/i.test(indexHtml));

  const brandMark = fs.readFileSync(path.resolve(process.cwd(), 'src/components/BrandMark.tsx'), 'utf-8');
  assert.ok(brandMark.includes('data-brand-slot'));
  assert.ok(!brandMark.includes('<svg'));
});

runTest('Precache & Versioning: hashes all own assets including lazy chunks and changes version on content change', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'op-pwa-fixture-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets', 'chunks'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<html><body>app</body></html>');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'index-main.js'), 'console.log("main");');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'chunks', 'lazy-calendar.js'), 'export const lazyCal = 1;');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'chunks', 'lazy-applications.js'), 'export const lazyApps = 1;');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'styles.css'), 'body{margin:0}');
    fs.writeFileSync(path.join(tmpDir, 'assets', 'styles.css.map'), '{}');

    const res1 = emitProductionPwaArtifacts(tmpDir);
    assert.ok(res1.cacheVersion.startsWith(SW_CACHE_PREFIX));
    assert.match(res1.cacheVersion, /^op-planbook-[0-9a-f]{16}$/);
    assert.deepEqual(res1.precachePaths, [
      '/assets/chunks/lazy-applications.js',
      '/assets/chunks/lazy-calendar.js',
      '/assets/index-main.js',
      '/assets/styles.css',
      '/index.html',
      '/manifest.webmanifest',
    ]);

    const swText = fs.readFileSync(path.join(tmpDir, 'sw.js'), 'utf-8');
    assert.ok(swText.includes(res1.cacheVersion));
    assert.ok(swText.includes('/assets/chunks/lazy-calendar.js'));
    assert.ok(!swText.includes('styles.css.map'));
    assert.ok(!swText.includes('"/sw.js"'));
    assert.ok(!swText.includes('indexedDB'));

    fs.writeFileSync(path.join(tmpDir, 'assets', 'chunks', 'lazy-calendar.js'), 'export const lazyCal = 2;');
    const assets2 = collectDistAssets(tmpDir);
    const ver2 = computePrecacheVersion(assets2);
    assert.notEqual(ver2, res1.cacheVersion);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

runTest('Service Worker lifecycle rules & Cache allowlist classifier', () => {
  const origin = 'https://planbook.exemplo.local';
  const precache = ['/index.html', '/manifest.webmanifest', '/assets/main-123.js', '/assets/lazy-456.js'];
  const version = `${SW_CACHE_PREFIX}1234567890abcdef`;

  assert.equal(shouldDeleteCacheKey(`${SW_CACHE_PREFIX}0000000000000000`, version), true);
  assert.equal(shouldDeleteCacheKey(version, version), false);
  assert.equal(shouldDeleteCacheKey('unrelated-other-cache', version), false);

  const swCode = generateServiceWorkerSource({
    cacheVersion: version,
    precachePaths: precache,
  });
  const installSection = swCode.slice(
    swCode.indexOf("addEventListener('install'"),
    swCode.indexOf("addEventListener('activate'"),
  );
  assert.ok(!installSection.includes('skipWaiting'));

  assert.equal(
    classifyCacheRequest({ url: `${origin}/assets/lazy-456.js`, origin, method: 'GET', mode: 'cors', precachePaths: precache }),
    'precache-asset',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/oportunidades?grupo=beneficios`, origin, method: 'GET', mode: 'navigate', precachePaths: precache }),
    'navigation-fallback',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/api`, origin, method: 'GET', mode: 'cors', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/api/opportunities`, origin, method: 'GET', mode: 'cors', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: 'https://fonts.googleapis.com/css2?family=Manrope', origin, method: 'GET', mode: 'no-cors', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: 'https://externo.exemplo.org/edital.pdf', origin, method: 'GET', mode: 'navigate', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/assets/main-123.js`, origin, method: 'POST', mode: 'cors', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/backup.json`, origin, method: 'GET', mode: 'navigate', precachePaths: precache }),
    'bypass',
  );
  assert.equal(
    classifyCacheRequest({ url: `${origin}/prazos.ics`, origin, method: 'GET', mode: 'navigate', precachePaths: precache }),
    'bypass',
  );
});

runAsyncTest('VM Execution (Multi-chunk fixture): partial install failure, false readiness, query navigation, lazy chunks, and strict exclusions', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'op-pwa-vm-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'assets', 'chunks'), { recursive: true });
    const payloads: Record<string, string> = {
      '/index.html': '<!doctype html><html><body>Opportunity Planbook App</body></html>',
      '/assets/index-main.js': 'console.log("main bundle");',
      '/assets/chunks/lazy-calendar.js': 'export const cal = "calendar chunk";',
      '/assets/chunks/lazy-applications.js': 'export const apps = "applications chunk";',
      '/assets/styles.css': 'body { color: #0f172a; }',
    };
    for (const [urlPath, content] of Object.entries(payloads)) {
      fs.writeFileSync(path.join(tmpDir, urlPath.slice(1)), content);
    }

    emitProductionPwaArtifacts(tmpDir);
    payloads['/manifest.webmanifest'] = fs.readFileSync(path.join(tmpDir, 'manifest.webmanifest'), 'utf-8');
    const swCode = fs.readFileSync(path.join(tmpDir, 'sw.js'), 'utf-8');

    await verifySwExecutionInVm(swCode, payloads, 'FixtureVM');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

runAsyncTest('VM Execution (Real dist/sw.js): validates emitted manifest.webmanifest and runs full SW lifecycle in node:vm', async () => {
  const distDir = path.resolve(process.cwd(), 'dist');
  const manifestPath = path.join(distDir, 'manifest.webmanifest');
  const swPath = path.join(distDir, 'sw.js');
  if (!fs.existsSync(manifestPath) || !fs.existsSync(swPath)) {
    if (process.env.REQUIRE_DIST_BUILD === '1') {
      assert.fail('dist/manifest.webmanifest ou dist/sw.js ausentes em modo REQUIRE_DIST_BUILD=1.');
    }
    console.log('SKIPPED (TESTE NÃO EXECUTADO — dist/ ausente; execute npm run build antes): VM Execution (Real dist/sw.js)');
    return 'skipped';
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as typeof APP_MANIFEST_CONFIG;
  assert.equal(manifest.name, 'Opportunity Planbook');
  assert.equal(manifest.short_name, 'Planbook');
  assert.deepEqual(manifest.icons, []);

  const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
  assert.ok(distHtml.includes('<link rel="manifest" href="/manifest.webmanifest"'));
  assert.ok(!/rel=["'](?:icon|shortcut icon|apple-touch-icon)["']/i.test(distHtml));

  const swCode = fs.readFileSync(swPath, 'utf-8');
  assert.ok(swCode.includes('CACHE_NAME = "op-planbook-'));
  assert.match(swCode, /\/assets\/index-[a-zA-Z0-9_-]+\.js/);
  assert.match(swCode, /\/assets\/index-[a-zA-Z0-9_-]+\.css/);

  const payloads: Record<string, string> = {};
  for (const entry of collectDistAssets(distDir)) {
    payloads[entry.urlPath] = entry.content.toString('utf-8');
  }
  await verifySwExecutionInVm(swCode, payloads, 'DistVM');
});

(async () => {
  let skippedCount = 0;
  for (const t of asyncTests) {
    try {
      const outcome = await t.fn();
      if (outcome === 'skipped') {
        skippedCount += 1;
      } else {
        console.log(`PASS: ${t.name}`);
      }
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(err);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) {
    if (skippedCount > 0) {
      console.log(`PWA TESTS FINISHED WITH ${skippedCount} SKIPPED (build dist/ to execute all)`);
    } else {
      console.log('ALL PWA TESTS PASSED');
    }
  }
})();
