export interface ServiceWorkerCallbacks {
  onUpdateAvailable: (applyUpdate: () => void) => void;
  onOfflineReady?: () => void;
  onError?: (error: Error) => void;
}

export function registerServiceWorker(callbacks: ServiceWorkerCallbacks): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  let activeRegistration: ServiceWorkerRegistration | null = null;
  let refreshing = false;

  const handleControllerChange = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  const notifyWaiting = (reg: ServiceWorkerRegistration) => {
    const waitingWorker = reg.waiting;
    if (!waitingWorker) return;
    callbacks.onUpdateAvailable(() => {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    });
  };

  navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      activeRegistration = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        notifyWaiting(reg);
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;

        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed') {
            if (navigator.serviceWorker.controller) {
              notifyWaiting(reg);
            } else {
              callbacks.onOfflineReady?.();
            }
          }
        });
      });
    } catch (err) {
      callbacks.onError?.(
        err instanceof Error ? err : new Error('No se pudo registrar el Service Worker.')
      );
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', () => void register(), { once: true });
  }

  return () => {
    navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    activeRegistration = null;
    void activeRegistration;
  };
}
