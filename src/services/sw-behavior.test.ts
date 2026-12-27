import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function loadServiceWorkerInSandbox() {
  const swTemplate = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  const code = swTemplate
    .replace('__CACHE_NAME__', 'ingles-estudio-v-test123')
    .replace('__PRECACHE_ASSETS__', JSON.stringify(['/', '/index.html', '/assets/app.js']));

  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const cacheMap = new Map<string, Map<string, Response>>();

  const cachesMock = {
    open: vi.fn(async (name: string) => {
      if (!cacheMap.has(name)) cacheMap.set(name, new Map());
      const bucket = cacheMap.get(name)!;
      return {
        addAll: vi.fn(async (urls: string[]) => {
          for (const u of urls) {
            bucket.set(u, new Response(`cached:${u}`, { status: 200 }));
          }
        }),
        put: vi.fn(async (req: string | Request, res: Response) => {
          const key = typeof req === 'string' ? req : new URL(req.url).pathname;
          bucket.set(key, res);
        }),
      };
    }),
    keys: vi.fn(async () => Array.from(cacheMap.keys())),
    delete: vi.fn(async (key: string) => cacheMap.delete(key)),
    match: vi.fn(async (req: string | Request) => {
      const key = typeof req === 'string' ? req : new URL(req.url).pathname;
      for (const bucket of cacheMap.values()) {
        if (bucket.has(key)) return bucket.get(key);
      }
      return undefined;
    }),
  };

  const skipWaiting = vi.fn();
  const claim = vi.fn(async () => {});
  const fetchMock = vi.fn();

  const sandbox = {
    self: {
      location: { origin: 'http://localhost:4173' },
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      skipWaiting,
      clients: { claim },
    },
    caches: cachesMock,
    fetch: fetchMock,
    URL,
    Response,
  };

  vm.runInNewContext(code, sandbox);
  return { listeners, cachesMock, cacheMap, skipWaiting, claim, fetchMock };
}

describe('Service Worker (public/sw.js) — precaché, offline, actualización y exclusión YouGlish', () => {
  it('precachea activos en install, elimina cachés antiguos en activate y soporta SKIP_WAITING', async () => {
    const { listeners, cacheMap, skipWaiting, claim } = loadServiceWorkerInSandbox();

    // Seed an old cache version
    cacheMap.set('ingles-estudio-v-old', new Map());

    // install
    const installPromises: Promise<unknown>[] = [];
    listeners.get('install')?.forEach((fn) =>
      fn({ waitUntil: (p: Promise<unknown>) => installPromises.push(p) })
    );
    await Promise.all(installPromises);

    expect(cacheMap.has('ingles-estudio-v-test123')).toBe(true);
    expect(cacheMap.get('ingles-estudio-v-test123')?.has('/index.html')).toBe(true);

    // activate
    const activatePromises: Promise<unknown>[] = [];
    listeners.get('activate')?.forEach((fn) =>
      fn({ waitUntil: (p: Promise<unknown>) => activatePromises.push(p) })
    );
    await Promise.all(activatePromises);

    expect(cacheMap.has('ingles-estudio-v-old')).toBe(false);
    expect(claim).toHaveBeenCalledTimes(1);

    // SKIP_WAITING message
    listeners.get('message')?.forEach((fn) => fn({ data: { type: 'SKIP_WAITING' } }));
    expect(skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('responde con caché offline para navegación y activos propios, y nunca intercepta YouGlish ni YouTube', async () => {
    const { listeners, fetchMock } = loadServiceWorkerInSandbox();

    // Run install first
    const installPromises: Promise<unknown>[] = [];
    listeners.get('install')?.forEach((fn) =>
      fn({ waitUntil: (p: Promise<unknown>) => installPromises.push(p) })
    );
    await Promise.all(installPromises);

    // 1. Offline navigation falls back to cached /index.html
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let navResponsePromise: Promise<Response> | null = null;
    listeners.get('fetch')?.forEach((fn) =>
      fn({
        request: { method: 'GET', url: 'http://localhost:4173/', mode: 'navigate' },
        respondWith: (p: Promise<Response>) => {
          navResponsePromise = p;
        },
      })
    );
    expect(navResponsePromise).not.toBeNull();
    const navRes = await navResponsePromise!;
    expect(await navRes.text()).toBe('cached:/index.html');

    // 2. Same-origin static asset served from cache offline
    let assetResponsePromise: Promise<Response> | null = null;
    listeners.get('fetch')?.forEach((fn) =>
      fn({
        request: { method: 'GET', url: 'http://localhost:4173/assets/app.js', mode: 'cors' },
        respondWith: (p: Promise<Response>) => {
          assetResponsePromise = p;
        },
      })
    );
    expect(assetResponsePromise).not.toBeNull();
    const assetRes = await assetResponsePromise!;
    expect(await assetRes.text()).toBe('cached:/assets/app.js');

    // 3. YouGlish & YouTube requests are NEVER intercepted or cached
    const respondWithYouglish = vi.fn();
    listeners.get('fetch')?.forEach((fn) =>
      fn({
        request: {
          method: 'GET',
          url: 'https://youglish.com/public/emb/widget.js',
          mode: 'no-cors',
        },
        respondWith: respondWithYouglish,
      })
    );
    expect(respondWithYouglish).not.toHaveBeenCalled();

    const respondWithYoutube = vi.fn();
    listeners.get('fetch')?.forEach((fn) =>
      fn({
        request: {
          method: 'GET',
          url: 'https://www.youtube.com/iframe_api',
          mode: 'no-cors',
        },
        respondWith: respondWithYoutube,
      })
    );
    expect(respondWithYoutube).not.toHaveBeenCalled();
  });
});
