import { describe, expect, it } from 'vitest';
import {
  buildKaraokeTimeline,
  computeWordKaraokeSlices,
  getWordKaraokeStatus,
  resolveActiveKaraokeState,
} from './karaoke-sync';

describe('karaoke-sync', () => {
  it('distribuye pesos por longitud de palabra y pausas de puntuación de 0 a 1', () => {
    const slices = computeWordKaraokeSlices('I understand, and you can convey ideas.');
    expect(slices).toHaveLength(7);
    expect(slices[0]!.startProgress).toBe(0);
    expect(slices[slices.length - 1]!.endProgress).toBe(1);

    const spanI = slices[0]!.endProgress - slices[0]!.startProgress;
    const spanUnderstand = slices[1]!.endProgress - slices[1]!.startProgress;
    expect(spanUnderstand).toBeGreaterThan(spanI * 2);

    const midWord1 = (slices[1]!.startProgress + slices[1]!.endProgress) / 2;
    expect(getWordKaraokeStatus(slices, 0, midWord1).state).toBe('past');
    const active = getWordKaraokeStatus(slices, 1, midWord1);
    expect(active.state).toBe('current');
    expect(active.fillPercent).toBeGreaterThan(35);
    expect(active.fillPercent).toBeLessThan(65);
    expect(getWordKaraokeStatus(slices, 2, midWord1).state).toBe('upcoming');
  });

  it('funciona en modo exacto cuando todas las oraciones tienen marca de tiempo y respeta pausas largas y fin explícito', () => {
    const sentences = [
      { id: 's1', en: 'I used to work as a painter.', inicio: 5, fin: 7.5 },
      // Brecha larga de 15 s (por ejemplo aplausos): speechEnd debe acotarse al habla natural
      { id: 's2', en: 'I learned a lot.', inicio: 8 },
      { id: 's3', en: 'Now I have a good grasp of English.', inicio: 23 },
    ];

    const timeline = buildKaraokeTimeline(sentences, 60);
    expect(timeline.mode).toBe('exact');
    expect(timeline.anchoredCount).toBe(3);

    // Antes del inicio de la primera oración no resalta prematuramente
    expect(resolveActiveKaraokeState(timeline, 2)).toBeNull();

    // `fin` explícito en s1 controla el progreso de las palabras
    expect(timeline.cues[0]!.speechEnd).toBe(7.5);
    const at625 = resolveActiveKaraokeState(timeline, 6.25);
    expect(at625?.sentenceId).toBe('s1');
    expect(at625?.sentenceProgress).toBeCloseTo(0.5, 1);

    // En s2 (8..23, 15 s de brecha para 4 palabras), speechEnd se acota y no arrastra 15 s
    expect(timeline.cues[1]!.end).toBe(23);
    expect(timeline.cues[1]!.speechEnd).toBeLessThan(13);

    // Durante el silencio/aplausos (t = 18 s) se detiene en s2 con inPause=true y NO salta a s3
    const duringApplause = resolveActiveKaraokeState(timeline, 18);
    expect(duringApplause?.sentenceId).toBe('s2');
    expect(duringApplause?.sentenceProgress).toBe(1);
    expect(duringApplause?.inPause).toBe(true);

    // Al pasar el final + margen de la última oración deja de resaltar
    expect(resolveActiveKaraokeState(timeline, 55)).toBeNull();
  });

  it('aprende la velocidad real del hablante con 2+ marcas y evita estirarse hasta los créditos finales', () => {
    const sentences = [
      { id: 's1', en: 'There is an idea in my head right now.', inicio: 10 },
      { id: 's2', en: 'I want to share this idea with everyone here.' },
      { id: 's3', en: 'Language allows us to convey complex thoughts quickly.', inicio: 16 },
      { id: 's4', en: 'And somehow your brain reconstructs the exact same meaning.' },
      { id: 's5', en: 'That everyday miracle is what researchers try to understand.' },
    ];

    // El video dura 180 s (con mucha intro/outro), pero entre s1 (10 s) y s3 (16 s) el hablante
    // tardó solo 6 s en 18 palabras (~3 pal/s). s3..s5 deben mantener ese ritmo rápido (~9-11 s), no estirarse a 180 s.
    const timeline = buildKaraokeTimeline(sentences, 180);
    expect(timeline.mode).toBe('hybrid');
    expect(timeline.anchoredCount).toBe(2);
    expect(timeline.cues[0]!.start).toBe(10);
    expect(timeline.cues[2]!.start).toBe(16);
    expect(timeline.cues[4]!.end).toBeLessThan(35);
    expect(timeline.cues[4]!.end).toBeGreaterThan(22);
  });

  it('aplica ajuste de desfase (offsetSeconds) para adelantar o atrasar el karaoke al instante', () => {
    const sentences = [
      { id: 's1', en: 'First sentence here.', inicio: 10 },
      { id: 's2', en: 'Second sentence starts next.', inicio: 15 },
    ];
    const timeline = buildKaraokeTimeline(sentences, 30);

    // Sin desfase en t = 14.0 -> s1
    expect(resolveActiveKaraokeState(timeline, 14, 0)?.sentenceId).toBe('s1');
    // Con +1.5 s (adelantar texto) en t = 14.0 -> effectiveTime = 15.5 -> s2
    expect(resolveActiveKaraokeState(timeline, 14, 1.5)?.sentenceId).toBe('s2');
    // Con -2.0 s (retrasar texto) en t = 15.5 -> effectiveTime = 13.5 -> s1
    expect(resolveActiveKaraokeState(timeline, 15.5, -2.0)?.sentenceId).toBe('s1');
  });

  it('estima ritmo natural en textos sin marcas y evita estirar extractos cortos sobre videos largos', () => {
    const shortExcerpt = [
      { id: 's1', en: 'There is an idea in my head right now.' },
      { id: 's2', en: 'I want to share it with you today.' },
    ];

    const timeline = buildKaraokeTimeline(shortExcerpt, 600);
    expect(timeline.mode).toBe('estimated');
    expect(timeline.anchoredCount).toBe(0);
    expect(timeline.cues[1]!.end).toBeLessThan(20);

    const atStart = resolveActiveKaraokeState(timeline, 0.5);
    expect(atStart?.sentenceId).toBe('s1');
    expect(atStart?.sentenceProgress).toBeGreaterThan(0);
  });
});
