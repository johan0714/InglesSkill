import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetYouTubeLoaderForTests, type YTPlayerInstance } from '../../services/youtube';
import {
  YouTubeStudyPlayer,
  type YouTubeStudyPlayerHandle,
} from './YouTubeStudyPlayer';

describe('YouTubeStudyPlayer (Opción B + C)', () => {
  let mockPlayer: YTPlayerInstance;
  let capturedEvents: {
    onReady?: (e: { target: YTPlayerInstance }) => void;
    onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
    onPlaybackRateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
    onError?: (e: { data: number; target: YTPlayerInstance }) => void;
  };
  let currentSec: number;

  beforeEach(() => {
    resetYouTubeLoaderForTests();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    currentSec = 20;
    capturedEvents = {};

    mockPlayer = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      stopVideo: vi.fn(),
      seekTo: vi.fn((s: number) => {
        currentSec = s;
      }),
      getCurrentTime: vi.fn(() => currentSec),
      getDuration: vi.fn(() => 600),
      getPlayerState: vi.fn(() => 1),
      getPlaybackRate: vi.fn(() => 1),
      setPlaybackRate: vi.fn(),
      getAvailablePlaybackRates: vi.fn(() => [0.5, 0.75, 1, 1.25, 1.5]),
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

  it('controla -5 s, +5 s, velocidad, compactar, pausa automática al consultar palabra y salto por marca de tiempo', async () => {
    const playerRef = createRef<YouTubeStudyPlayerHandle>();
    const onTimeUpdate = vi.fn();

    render(
      <YouTubeStudyPlayer
        ref={playerRef}
        youtubeUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        hasSyncedSentences
        onTimeUpdate={onTimeUpdate}
        onEditLink={() => {}}
        onRemoveLink={() => {}}
      />
    );

    await waitFor(() => {
      expect(window.YT?.Player).toHaveBeenCalledTimes(1);
    });

    act(() => {
      capturedEvents.onReady?.({ target: mockPlayer });
      capturedEvents.onStateChange?.({ data: 1, target: mockPlayer });
    });

    // -5 s & +5 s
    fireEvent.click(screen.getByRole('button', { name: /Retroceder 5 segundos/i }));
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(15, true);

    fireEvent.click(screen.getByRole('button', { name: /Adelantar 5 segundos/i }));
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(20, true);

    // Velocidad 0.75x
    fireEvent.click(screen.getByRole('button', { name: /Velocidad 0\.75x en YouTube/i }));
    expect(mockPlayer.setPlaybackRate).toHaveBeenCalledWith(0.75);

    // Pausa automática al consultar una palabra y reanudación al cerrar
    let didPause = false;
    act(() => {
      didPause = playerRef.current!.pauseForLookup();
    });
    expect(didPause).toBe(true);
    expect(mockPlayer.pauseVideo).toHaveBeenCalledTimes(1);

    act(() => {
      playerRef.current!.resumeAfterLookup();
    });
    expect(mockPlayer.playVideo).toHaveBeenCalledTimes(1);

    // Salto a marca de tiempo de oración (Opción C)
    act(() => {
      playerRef.current!.seekToAndPlay(42);
    });
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(42, true);
    expect(onTimeUpdate).toHaveBeenCalledWith(42);

    // Compactar mantiene el reproductor montado sin destruirlo
    fireEvent.click(screen.getByRole('button', { name: /Compactar video de YouTube/i }));
    expect(mockPlayer.destroy).not.toHaveBeenCalled();
  });

  it('muestra aviso claro y enlace externo si el video bloquea inserción (código 150)', async () => {
    render(
      <YouTubeStudyPlayer
        youtubeUrl="https://youtu.be/dQw4w9WgXcQ"
        hasSyncedSentences={false}
        onEditLink={() => {}}
        onRemoveLink={() => {}}
      />
    );

    await waitFor(() => {
      expect(window.YT?.Player).toHaveBeenCalled();
    });

    act(() => {
      capturedEvents.onError?.({ data: 150, target: mockPlayer });
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/desactivó la reproducción incrustada/i);
    expect(screen.getByRole('link', { name: /Abrir en YouTube/i })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
  });

  it('no inicializa YouTube sin conexión y muestra aviso offline', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    render(
      <YouTubeStudyPlayer
        youtubeUrl="https://youtu.be/dQw4w9WgXcQ"
        hasSyncedSentences={false}
        onEditLink={() => {}}
        onRemoveLink={() => {}}
      />
    );

    expect(screen.getByText(/requiere conexión a internet/i)).toBeInTheDocument();
    expect(window.YT?.Player).not.toHaveBeenCalled();
  });
});
