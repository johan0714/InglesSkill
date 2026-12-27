import { describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './pwa';

describe('PWA Service Worker registration & updates', () => {
  it('registra /sw.js y detecta una actualización en espera enviando SKIP_WAITING al confirmarla', async () => {
    const postMessageSpy = vi.fn();
    const listeners = new Map<string, () => void>();

    const mockRegistration = {
      waiting: { postMessage: postMessageSpy },
      installing: null,
      addEventListener: vi.fn((ev: string, fn: () => void) => {
        listeners.set(ev, fn);
      }),
    };

    const registerSpy = vi.fn().mockResolvedValue(mockRegistration);
    const swListeners = new Map<string, () => void>();

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {}, // simulates existing active SW so waiting triggers update banner
        register: registerSpy,
        addEventListener: vi.fn((ev: string, fn: () => void) => swListeners.set(ev, fn)),
        removeEventListener: vi.fn(),
      },
    });

    let triggerUpdate: (() => void) | null = null;
    const cleanup = registerServiceWorker({
      onUpdateAvailable: (apply) => {
        triggerUpdate = apply;
      },
    });

    await vi.waitFor(() => {
      expect(registerSpy).toHaveBeenCalledWith('/sw.js', { scope: '/' });
      expect(triggerUpdate).not.toBeNull();
    });

    triggerUpdate!();
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    cleanup();
  });
});
