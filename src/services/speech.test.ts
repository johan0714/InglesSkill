import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  filterAndSortEnglishVoices,
  resolvePreferredVoice,
  SpeechService,
} from './speech';

function createMockVoice(
  name: string,
  lang: string,
  localService = true
): SpeechSynthesisVoice {
  return {
    voiceURI: `uri:${name}`,
    name,
    lang,
    localService,
    default: false,
  };
}

class MockUtterance {
  text: string;
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onresume: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

describe('SpeechService', () => {
  beforeEach(() => {
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  });

  it('filtra voces no inglesas y prioriza US, UK y Australia', () => {
    const voices = [
      createMockVoice('Lucía', 'es-ES'),
      createMockVoice('Karen', 'en-AU'),
      createMockVoice('Daniel', 'en-GB'),
      createMockVoice('Samantha', 'en-US'),
      createMockVoice('Moira', 'en-IE'),
    ];

    const sorted = filterAndSortEnglishVoices(voices);
    expect(sorted.map((v) => v.lang)).toEqual(['en-US', 'en-GB', 'en-AU', 'en-IE']);
  });

  it('escucha el evento voiceschanged para actualizar las voces disponibles', () => {
    const listeners = new Set<() => void>();
    let currentVoices: SpeechSynthesisVoice[] = [];

    const mockSynth = {
      getVoices: () => currentVoices,
      addEventListener: (_ev: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_ev: string, fn: () => void) => listeners.delete(fn),
      cancel: vi.fn(),
      speak: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
      pending: false,
    } as unknown as SpeechSynthesis;

    const svc = new SpeechService(mockSynth);
    expect(svc.getEnglishVoices()).toHaveLength(0);

    const onUpdate = vi.fn();
    const unsub = svc.subscribeVoicesChanged(onUpdate);

    currentVoices = [createMockVoice('Alex', 'en-US')];
    listeners.forEach((fn) => fn());

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0]?.[0]).toHaveLength(1);
    unsub();
  });

  it('cancela la reproducción anterior, aplica velocidad y usa el idioma de la voz seleccionada', () => {
    const spoken: MockUtterance[] = [];
    const cancelSpy = vi.fn();

    const mockSynth = {
      getVoices: () => [createMockVoice('Daniel', 'en-GB')],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: cancelSpy,
      speak: (u: MockUtterance) => {
        spoken.push(u);
      },
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
      pending: false,
    } as unknown as SpeechSynthesis;

    const svc = new SpeechService(mockSynth);
    const voices = svc.getEnglishVoices();
    const ukVoice = resolvePreferredVoice(voices, 'uri:Daniel');

    svc.speak('I used to work as a painter.', { voice: ukVoice, speed: 0.75 });
    svc.speak('Get over it.', { voice: ukVoice, speed: 1.1 });

    expect(cancelSpy).toHaveBeenCalledTimes(2);
    expect(spoken).toHaveLength(2);
    expect(spoken[0]?.rate).toBe(0.75);
    expect(spoken[0]?.lang).toBe('en-GB');
    expect(spoken[1]?.rate).toBe(1.1);
  });

  it('gestiona ausencia de voces inglesas sin lanzar excepciones', () => {
    const mockSynth = {
      getVoices: () => [createMockVoice('Mónica', 'es-ES')],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      speak: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
      pending: false,
    } as unknown as SpeechSynthesis;

    const svc = new SpeechService(mockSynth);
    const onError = vi.fn();
    const ok = svc.speak('Hello', { voice: null, speed: 0.9 }, { onError });
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('No hay voces en inglés'));
  });

  it('gestiona errores de reproducción e ignora cancelaciones intencionales', () => {
    let lastUtterance: MockUtterance | null = null;
    const mockSynth = {
      getVoices: () => [createMockVoice('Samantha', 'en-US')],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      speak: (u: MockUtterance) => {
        lastUtterance = u;
      },
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
      pending: false,
    } as unknown as SpeechSynthesis;

    const svc = new SpeechService(mockSynth);
    const voice = svc.getEnglishVoices()[0]!;
    const onError = vi.fn();
    const onEnd = vi.fn();

    svc.speak('Test sentence', { voice, speed: 0.9 }, { onError, onEnd });
    lastUtterance!.onerror?.({ error: 'synthesis-failed' });
    expect(onError).toHaveBeenCalledTimes(1);

    svc.speak('Second sentence', { voice, speed: 0.9 }, { onError, onEnd });
    lastUtterance!.onerror?.({ error: 'canceled' });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
