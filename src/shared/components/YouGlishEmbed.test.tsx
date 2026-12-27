import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { YouGlishWidgetOptions } from '../../types/youglish';
import { resetYouGlishLoaderForTests, YOUGLISH_SCRIPT_SELECTOR } from '../../services/youglish';
import { YouGlishEmbed } from './YouGlishEmbed';

describe('YouGlishEmbed', () => {
  let capturedOptions: YouGlishWidgetOptions | undefined;
  let fetchSpy: ReturnType<typeof vi.fn>;
  let closeSpy: ReturnType<typeof vi.fn>;
  let nextSpy: ReturnType<typeof vi.fn>;
  let prevSpy: ReturnType<typeof vi.fn>;
  let replaySpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetYouGlishLoaderForTests();
    document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR).forEach((el) => el.remove());
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

    fetchSpy = vi.fn();
    closeSpy = vi.fn();
    nextSpy = vi.fn();
    prevSpy = vi.fn();
    replaySpy = vi.fn();
    capturedOptions = undefined;

    window.YG = {
      Widget: vi.fn((_id: string | HTMLElement, options?: YouGlishWidgetOptions) => {
        capturedOptions = options;
        return {
          fetch: fetchSpy,
          play: vi.fn(),
          pause: vi.fn(),
          replay: replaySpy,
          next: nextSpy,
          previous: prevSpy,
          move: vi.fn(),
          getSpeed: () => 1,
          setSpeed: vi.fn(),
          close: closeSpy,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        };
      }),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
      Error: { PLAYER: 1, OUTDATED_BROWSER: 2, TIMEOUT: 3 },
    };
  });

  afterEach(() => {
    resetYouGlishLoaderForTests();
    delete window.YG;
  });

  it('inicializa YG.Widget, busca con acento seleccionado y permite cambiar de acento y navegar ejemplos', async () => {
    render(<YouGlishEmbed initialQuery="get over" defaultAccent="us" />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('get over', 'english', 'us');
    });

    act(() => {
      capturedOptions?.events?.onFetchDone?.({
        query: 'get over',
        lang: 'english',
        accent: 'us',
        totalResult: 15,
      });
      capturedOptions?.events?.onVideoChange?.({ video: 'abc', trackNumber: 1 });
    });

    expect(screen.getByText('15')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Siguiente ejemplo en YouGlish/i }));
    expect(nextSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Cambiar acento de YouGlish a AU/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('get over', 'english', 'aus');
    });
  });

  it('cuando no hay resultados, informa y propone búsqueda alternativa explícita sin cambiarla en silencio', async () => {
    render(<YouGlishEmbed initialQuery="a good grasp of" defaultAccent="us" />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('a good grasp of', 'english', 'us');
    });

    act(() => {
      capturedOptions?.events?.onFetchDone?.({
        query: 'a good grasp of',
        lang: 'english',
        accent: 'us',
        totalResult: 0,
      });
    });

    expect(screen.getByText(/No se encontraron resultados/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1); // No modificó la consulta silenciosamente

    const altBtn = screen.getByRole('button', { name: /Buscar palabra principal: "grasp"/i });
    fireEvent.click(altBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('grasp', 'english', 'us');
    });
  });

  it('muestra error y enlace externo fallback ante YG.Error.TIMEOUT', async () => {
    render(<YouGlishEmbed initialQuery="used to" defaultAccent="uk" />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled();
    });

    act(() => {
      capturedOptions?.events?.onError?.({ code: 3 });
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/tiempo de espera/i);
    const fallbackLink = screen.getByRole('link', { name: /Abrir en YouGlish\.com/i });
    expect(fallbackLink).toHaveAttribute(
      'href',
      'https://youglish.com/pronounce/used%20to/english/uk'
    );
  });

  it('no inicializa YouGlish cuando el navegador está sin conexión', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    render(<YouGlishEmbed initialQuery="improve" defaultAccent="us" />);

    expect(screen.getByText(/Sin conexión a internet/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
