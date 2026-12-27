import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  resolvePreferredVoice,
  speechService,
  type EnglishVoiceOption,
} from '../../services/speech';
import type { SpeechSpeed } from '../../types/domain';
import type { SpeechActionBridge } from '../components/ContextPanel';

export interface UseSpeechResult extends SpeechActionBridge {
  voices: EnglishVoiceOption[];
  selectedVoice: EnglishVoiceOption | null;
  supported: boolean;
}

export function useSpeech(savedVoiceId: string | null, speed: SpeechSpeed): UseSpeechResult {
  const supported = speechService.isSupported();
  const [voices, setVoices] = useState<EnglishVoiceOption[]>(() =>
    supported ? speechService.getEnglishVoices() : []
  );
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused' | 'error'>('idle');
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) return;

    const refresh = () => {
      setVoices(speechService.getEnglishVoices());
    };

    refresh();
    const unsubscribe = speechService.subscribeVoicesChanged((updated) => {
      setVoices(updated);
    });

    // Some browsers populate voices asynchronously shortly after mount without firing voiceschanged
    const fallbackTimer = window.setTimeout(refresh, 350);

    return () => {
      unsubscribe();
      window.clearTimeout(fallbackTimer);
      speechService.stop();
    };
  }, [supported]);

  const selectedVoice = useMemo(
    () => resolvePreferredVoice(voices, savedVoiceId),
    [voices, savedVoiceId]
  );

  const available = supported && selectedVoice !== null;
  const unavailableReason = !supported
    ? 'Tu navegador no soporta la reproducción de voz (SpeechSynthesis API).'
    : selectedVoice === null
      ? 'No se encontraron voces en inglés en este dispositivo. La reproducción de voz está deshabilitada.'
      : null;

  const speak = useCallback(
    (text: string, speechId: string) => {
      setErrorMessage(null);
      setActiveSpeechId(speechId);
      setStatus('playing');

      const ok = speechService.speak(
        text,
        { voice: selectedVoice, speed },
        {
          onStart: () => {
            setStatus('playing');
          },
          onPause: () => {
            setStatus('paused');
          },
          onResume: () => {
            setStatus('playing');
          },
          onEnd: () => {
            setStatus('idle');
            setActiveSpeechId(null);
          },
          onError: (msg) => {
            setStatus('error');
            setErrorMessage(msg);
            setActiveSpeechId(null);
          },
        }
      );

      if (!ok) {
        setActiveSpeechId(null);
      }
    },
    [selectedVoice, speed]
  );

  const pause = useCallback(() => {
    speechService.pause();
    setStatus('paused');
  }, []);

  const resume = useCallback(() => {
    speechService.resume();
    setStatus('playing');
  }, []);

  const stop = useCallback(() => {
    speechService.stop();
    setStatus('idle');
    setActiveSpeechId(null);
    setErrorMessage(null);
  }, []);

  return {
    supported,
    voices,
    selectedVoice,
    available,
    unavailableReason,
    status,
    activeSpeechId,
    errorMessage,
    speak,
    pause,
    resume,
    stop,
  };
}
