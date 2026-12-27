import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addText, clearAllData } from '../../database/repositories';
import { resetYouTubeLoaderForTests, type YTPlayerInstance } from '../../services/youtube';
import { AppDataProvider } from '../../shared/context/AppDataContext';
import type { VerbRecord } from '../../types/domain';
import { InteractiveSentence } from './InteractiveSentence';
import { ReadingView } from './ReadingView';

describe('Karaoke y vista lado a lado en Lectura', () => {
  let mockPlayer: YTPlayerInstance;
  let capturedEvents: {
    onReady?: (e: { target: YTPlayerInstance }) => void;
    onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
  };
  let currentSec: number;

  beforeEach(async () => {
    await clearAllData();
    resetYouTubeLoaderForTests();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    currentSec = 0;
    capturedEvents = {};

    mockPlayer = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      stopVideo: vi.fn(),
      seekTo: vi.fn((s: number) => {
        currentSec = s;
      }),
      getCurrentTime: vi.fn(() => currentSec),
      getDuration: vi.fn(() => 24),
      getPlayerState: vi.fn(() => 1),
      getPlaybackRate: vi.fn(() => 1),
      setPlaybackRate: vi.fn(),
      getAvailablePlaybackRates: vi.fn(() => [0.75, 1, 1.25]),
      destroy: vi.fn(),
    };

    window.YT = {
      Player: vi.fn((_el, opts) => {
        capturedEvents = opts.events ?? {};
        return mockPlayer;
      }),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const,
    };
  });

  afterEach(() => {
    resetYouTubeLoaderForTests();
    delete window.YT;
  });

  it('resalta palabra a palabra incluso dentro de expresiones multipalabra sin perder el clic de expresión', () => {
    const verbs: VerbRecord[] = [
      {
        id: 'v1',
        textoId: 't1',
        verbo: 'a good grasp of',
        verboNormalizado: 'a good grasp of',
        es: 'un buen dominio de',
        nivel: 'B2',
        tipo: 'expresion',
      },
    ];
    const onSelectVerb = vi.fn();

    const { container } = render(
      <InteractiveSentence
        sentenceId="s1"
        text="I have a good grasp of English."
        verbs={verbs}
        karaokeProgress={0.5}
        onSelectVerb={onSelectVerb}
        onSelectPlainWord={() => {}}
      />
    );

    const pastWords = container.querySelectorAll('[data-karaoke="past"]');
    const currentWords = container.querySelectorAll('[data-karaoke="current"]');
    const upcomingWords = container.querySelectorAll('[data-karaoke="upcoming"]');

    expect(pastWords.length).toBeGreaterThan(0);
    expect(currentWords.length).toBe(1);
    expect(upcomingWords.length).toBeGreaterThan(0);

    // Clic sobre una palabra dentro de la expresión sigue abriendo la expresión completa
    fireEvent.click(screen.getByText('good'));
    expect(onSelectVerb).toHaveBeenCalledTimes(1);
    expect(onSelectVerb.mock.calls[0]?.[0]?.verb.verbo).toBe('a good grasp of');
  });

  it('abre en modo lado a lado, alterna a vertical sin desmontar YouTube, resalta karaoke al reproducir y permite sincronizar con un clic', async () => {
    await addText({
      titulo: 'TED Karaoke Demo',
      youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      oraciones: [
        { en: 'There is an idea in my head.', es: 'Hay una idea en mi cabeza.', parrafo: 1 },
        { en: 'I want to share it with you.', es: 'Quiero compartirla contigo.', parrafo: 1 },
      ],
      verbos: [
        { verbo: 'share', es: 'compartir', nivel: 'A2', tipo: 'verb' },
      ],
    });

    const { container } = render(
      <AppDataProvider>
        <ReadingView onOpenImport={() => {}} />
      </AppDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('TED Karaoke Demo')).toBeInTheDocument();
      expect(window.YT?.Player).toHaveBeenCalledTimes(1);
    });

    // Por defecto inicia en vista lado a lado (split)
    expect(container.querySelector('[data-reading-layout="split"]')).toBeInTheDocument();

    // Alternar entre Arriba (stacked) y Lado a lado (split) NO desmonta el reproductor
    fireEvent.click(screen.getByRole('button', { name: /Cambiar a vista vertical/i }));
    expect(container.querySelector('[data-reading-layout="stacked"]')).toBeInTheDocument();
    expect(mockPlayer.destroy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Ver el video lado a lado/i }));
    expect(container.querySelector('[data-reading-layout="split"]')).toBeInTheDocument();

    // Al empezar a reproducir, se activa el resaltado karaoke en la oración activa y sus palabras
    act(() => {
      currentSec = 1.2;
      capturedEvents.onReady?.({ target: mockPlayer });
      capturedEvents.onStateChange?.({ data: 1, target: mockPlayer });
    });

    await waitFor(() => {
      expect(container.querySelector('[data-video-active="true"]')).toBeInTheDocument();
      expect(container.querySelector('[data-karaoke="current"]')).toBeInTheDocument();
    });

    // Sincronización manual con un clic ("Sincronizar" -> "Aquí") guarda el segundo actual
    fireEvent.click(screen.getByRole('button', { name: /Ajustar sincronización/i }));
    currentSec = 14;
    const markButtons = screen.getAllByRole('button', { name: /Marcar segundo actual del video/i });
    fireEvent.click(markButtons[0]!);

    await waitFor(() => {
      expect(screen.getByText(/1 de 2 oraciones marcadas/i)).toBeInTheDocument();
      expect(screen.getByText('0:14')).toBeInTheDocument();
    });

    // Ajuste fino de desfase (+0.5 s) y pegado de transcripción con tiempos de YouTube
    fireEvent.click(screen.getByRole('button', { name: /Adelantar el texto medio segundo/i }));
    expect(
      screen.getByRole('button', { name: /Restablecer desfase a cero/i })
    ).toHaveTextContent('+0.5 s');

    fireEvent.click(screen.getByRole('button', { name: /Pegar tiempos/i }));
    const pasteBox = screen.getByLabelText(/Transcripción con tiempos/i);
    fireEvent.change(pasteBox, {
      target: {
        value: '0:02\nThere is an idea in my head.\n0:06\nI want to share it with you.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Aplicar tiempos/i }));

    await waitFor(() => {
      expect(screen.getByText(/2 de 2 oraciones marcadas/i)).toBeInTheDocument();
      expect(screen.getByText('Sincronizado')).toBeInTheDocument();
    });
  });
});
