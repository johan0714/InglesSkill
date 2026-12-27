import type { SpeechSpeed } from '../types/domain';

export interface EnglishVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  regionLabel: string;
  priority: number;
  voice: SpeechSynthesisVoice;
}

export function classifyEnglishVoicePriority(lang: string): { priority: number; regionLabel: string } | null {
  const normalized = lang.replace('_', '-').toLowerCase().trim();
  if (!/^en($|-)/.test(normalized)) return null;

  if (normalized === 'en-us' || normalized.startsWith('en-us-')) {
    return { priority: 1, regionLabel: 'Inglés (EE. UU.)' };
  }
  if (normalized === 'en-gb' || normalized.startsWith('en-gb-') || normalized === 'en-uk') {
    return { priority: 2, regionLabel: 'Inglés (Reino Unido)' };
  }
  if (normalized === 'en-au' || normalized.startsWith('en-au-')) {
    return { priority: 3, regionLabel: 'Inglés (Australia)' };
  }
  return { priority: 4, regionLabel: `Inglés (${lang})` };
}

export function filterAndSortEnglishVoices(voices: SpeechSynthesisVoice[]): EnglishVoiceOption[] {
  const result: EnglishVoiceOption[] = [];

  for (const voice of voices) {
    const info = classifyEnglishVoicePriority(voice.lang);
    if (!info) continue;
    result.push({
      voiceURI: voice.voiceURI,
      name: voice.name,
      lang: voice.lang,
      regionLabel: info.regionLabel,
      priority: info.priority,
      voice,
    });
  }

  result.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.voice.localService !== b.voice.localService) {
      return a.voice.localService ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'en');
  });

  return result;
}

export function resolvePreferredVoice(
  englishVoices: EnglishVoiceOption[],
  savedVoiceId: string | null
): EnglishVoiceOption | null {
  if (englishVoices.length === 0) return null;
  if (savedVoiceId) {
    const exact = englishVoices.find(
      (v) => v.voiceURI === savedVoiceId || v.name === savedVoiceId
    );
    if (exact) return exact;
  }
  return englishVoices[0] ?? null;
}

export interface SpeechCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onError?: (message: string) => void;
}

export class SpeechService {
  private synth: SpeechSynthesis | null;
  private generation = 0;

  constructor(synth?: SpeechSynthesis | null) {
    if (synth !== undefined) {
      this.synth = synth;
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.synth = window.speechSynthesis;
    } else {
      this.synth = null;
    }
  }

  isSupported(): boolean {
    return this.synth !== null && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  getEnglishVoices(): EnglishVoiceOption[] {
    if (!this.synth) return [];
    return filterAndSortEnglishVoices(this.synth.getVoices());
  }

  subscribeVoicesChanged(listener: (voices: EnglishVoiceOption[]) => void): () => void {
    if (!this.synth) return () => {};

    const handler = () => {
      listener(this.getEnglishVoices());
    };

    if (typeof this.synth.addEventListener === 'function') {
      this.synth.addEventListener('voiceschanged', handler);
      return () => {
        this.synth?.removeEventListener('voiceschanged', handler);
      };
    }

    const previous = this.synth.onvoiceschanged;
    this.synth.onvoiceschanged = handler;
    return () => {
      if (this.synth) {
        this.synth.onvoiceschanged = previous ?? null;
      }
    };
  }

  speak(
    text: string,
    options: {
      voice: EnglishVoiceOption | null;
      speed: SpeechSpeed;
    },
    callbacks: SpeechCallbacks = {}
  ): boolean {
    if (!this.synth || typeof SpeechSynthesisUtterance === 'undefined') {
      callbacks.onError?.('Tu navegador no soporta la síntesis de voz.');
      return false;
    }

    if (!options.voice) {
      callbacks.onError?.('No hay voces en inglés disponibles en este dispositivo.');
      return false;
    }

    const cleanText = text.trim();
    if (!cleanText) return false;

    // Cancel any previous playback before starting a new utterance
    this.generation += 1;
    const currentGen = this.generation;
    this.synth.cancel();

    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.voice = options.voice.voice;
      utterance.lang = options.voice.lang;
      utterance.rate = options.speed;

      utterance.onstart = () => {
        if (currentGen !== this.generation) return;
        callbacks.onStart?.();
      };

      utterance.onend = () => {
        if (currentGen !== this.generation) return;
        callbacks.onEnd?.();
      };

      utterance.onpause = () => {
        if (currentGen !== this.generation) return;
        callbacks.onPause?.();
      };

      utterance.onresume = () => {
        if (currentGen !== this.generation) return;
        callbacks.onResume?.();
      };

      utterance.onerror = (event) => {
        if (currentGen !== this.generation) return;
        const code = (event as SpeechSynthesisErrorEvent).error;
        if (code === 'canceled' || code === 'interrupted') {
          callbacks.onEnd?.();
          return;
        }
        callbacks.onError?.(
          'No se pudo reproducir el audio. Comprueba las voces del sistema o intenta con otra voz en Configuración.'
        );
      };

      this.synth.speak(utterance);
      return true;
    } catch {
      callbacks.onError?.('Ocurrió un error al iniciar la reproducción de voz.');
      return false;
    }
  }

  pause(): void {
    if (!this.synth) return;
    if (this.synth.speaking && !this.synth.paused) {
      this.synth.pause();
    }
  }

  resume(): void {
    if (!this.synth) return;
    if (this.synth.paused) {
      this.synth.resume();
    }
  }

  stop(): void {
    this.generation += 1;
    if (!this.synth) return;
    this.synth.cancel();
  }
}

export const speechService = new SpeechService();
