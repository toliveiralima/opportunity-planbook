export const SW_CACHE_PREFIX = 'op-planbook-' as const;
export const MANIFEST_PATH = '/manifest.webmanifest' as const;
export const SW_PATH = '/sw.js' as const;

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  theme_color: string;
  background_color: string;
  icons: Array<{
    src: string;
    sizes: string;
    type: string;
    purpose?: string;
  }>;
}

/**
 * Native Web App Manifest configuration with the approved official icon (A4).
 */
export const APP_MANIFEST_CONFIG: WebAppManifest = {
  id: '/',
  name: 'Opportunity Planbook',
  short_name: 'Planbook',
  description:
    'Organize oportunidades acadêmicas, de carreira e benefícios localmente com critérios de elegibilidade, candidaturas, calendário ICS e backup JSON.',
  lang: 'pt-BR',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: '#000000',
  background_color: '#000000',
  icons: [
    {
      src: '/icon.svg',
      sizes: 'any',
      type: 'image/svg+xml',
      purpose: 'any maskable',
    },
    {
      src: '/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any maskable',
    },
    {
      src: '/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any maskable',
    },
  ],
};

export function buildManifestJson(): string {
  return JSON.stringify(APP_MANIFEST_CONFIG, null, 2) + '\n';
}

export type CacheDecision = 'navigation-fallback' | 'precache-asset' | 'bypass';

/**
 * Strict cache allowlist shared between tests and the generated Service Worker:
 * - Only GET requests on the same origin
 * - Never cache /api/* routes, external URLs, Google Fonts, or user data exports
 * - Only serve precached own assets or same-origin HTML navigation restricted to the app
 */
export function classifyCacheRequest(params: {
  url: string;
  origin: string;
  method: string;
  mode: string;
  precachePaths: readonly string[];
}): CacheDecision {
  if (params.method.toUpperCase() !== 'GET') {
    return 'bypass';
  }

  let parsed: URL;
  try {
    parsed = new URL(params.url, params.origin);
  } catch {
    return 'bypass';
  }

  if (parsed.origin !== params.origin) {
    return 'bypass';
  }

  if (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/')) {
    return 'bypass';
  }

  if (params.precachePaths.includes(parsed.pathname)) {
    return 'precache-asset';
  }

  if (params.mode === 'navigate') {
    const lastSegment = parsed.pathname.split('/').pop() || '';
    const hasExtension = /\.[a-z0-9]+$/i.test(lastSegment);
    if (!hasExtension || lastSegment.endsWith('.html')) {
      return 'navigation-fallback';
    }
  }

  return 'bypass';
}

/**
 * Only delete previous Opportunity Planbook precaches; never touch other caches or IndexedDB.
 */
export function shouldDeleteCacheKey(cacheKey: string, activeCacheName: string): boolean {
  return cacheKey.startsWith(SW_CACHE_PREFIX) && cacheKey !== activeCacheName;
}

export interface OfflinePwaStatus {
  mode: 'dev' | 'unsupported' | 'checking' | 'ready' | 'unconfirmed' | 'error';
  offlineReady: boolean;
  updateAvailable: boolean;
  cacheVersion: string;
  cachedCount: number;
  expectedCount: number;
  errorMessage?: string;
}

export async function verifyControllerOfflineCache(
  controller: ServiceWorker,
  timeoutMs = 2500,
): Promise<{
  ready: boolean;
  version: string;
  cachedCount: number;
  expectedCount: number;
}> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (result: {
      ready: boolean;
      version: string;
      cachedCount: number;
      expectedCount: number;
    }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      channel.port1.onmessage = null;
      try {
        channel.port1.close();
      } catch {
        // Ignore already-closed port.
      }
      try {
        channel.port2.close();
      } catch {
        // Ignore transferred/closed port.
      }
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ ready: false, version: '', cachedCount: 0, expectedCount: 0 });
    }, timeoutMs);

    channel.port1.onmessage = (event) => {
      const data = event.data as
        | {
            type?: string;
            ready?: boolean;
            version?: string;
            cachedCount?: number;
            expectedCount?: number;
          }
        | undefined;
      if (data?.type === 'OFFLINE_READY_STATUS') {
        finish({
          ready: Boolean(data.ready),
          version: typeof data.version === 'string' ? data.version : '',
          cachedCount: typeof data.cachedCount === 'number' ? data.cachedCount : 0,
          expectedCount: typeof data.expectedCount === 'number' ? data.expectedCount : 0,
        });
      } else {
        finish({ ready: false, version: '', cachedCount: 0, expectedCount: 0 });
      }
    };

    try {
      controller.postMessage({ type: 'CHECK_OFFLINE_READY' }, [channel.port2]);
    } catch {
      finish({ ready: false, version: '', cachedCount: 0, expectedCount: 0 });
    }
  });
}
