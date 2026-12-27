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

    // "understand," (larga + coma) debe recibir más tiempo que "I"
    const spanI = slices[0]!.endProgress - slices[0]!.startProgress;
    const spanUnderstand = slices[1]!.endProgress - slices[1]!.startProgress;
    expect(spanUnderstand).toBeGreaterThan(spanI * 2);

    // Transiciones past -> current -> upcoming
    const midWord1 = (slices[1]!.startProgress + slices[1]!.endProgress) / 2;
    expect(getWordKaraokeStatus(slices, 0, midWord1).state).toBe('past');
    const active = getWordKaraokeStatus(slices, 1, midWord1);
    expect(active.state).toBe('current');
    expect(active.fillPercent).toBeGreaterThan(35);
    expect(active.fillPercent).toBeLessThan(65);
    expect(getWordKaraokeStatus(slices, 2, midWord1).state).toBe('upcoming');
  });

  it('funciona en modo exacto cuando todas las oraciones tienen marca de tiempo', () => {
    const sentences = [
      { id: 's1', en: 'I used to work as a painter.', inicio: 5 },
      { id: 's2', en: 'I learned a lot during that experience.', inicio: 11 },
      { id: 's3', en: 'Now I have a good grasp of English.', inicio: 18 },
    ];

    const timeline = buildKaraokeTimeline(sentences, 60);
    expect(timeline.mode).toBe('exact');
    expect(timeline.anchoredCount).toBe(3);

    // Antes del inicio de la primera oración (intro del video) no resalta prematuramente
    expect(resolveActiveKaraokeState(timeline, 2)).toBeNull();

    const at8 = resolveActiveKaraokeState(timeline, 8);
    expect(at8?.sentenceId).toBe('s1');
    expect(at8?.sentenceProgress).toBeCloseTo(0.5, 1);

    const at14 = resolveActiveKaraokeState(timeline, 14.5);
    expect(at14?.sentenceId).toBe('s2');
    expect(at14?.sentenceProgress).toBeCloseTo(0.5, 1);

    // Al pasar el final + margen de la última oración deja de resaltar
    expect(resolveActiveKaraokeState(timeline, 55)).toBeNull();
  });

  it('interpola proporcionalmente en modo híbrido con 1 o 2 marcas de anclaje', () => {
    const sentences = [
      { id: 's1', en: 'First short sentence.', inicio: 10 },
      { id: 's2', en: 'Second middle sentence with several more words inside.' },
      { id: 's3', en: 'Third sentence anchored later.', inicio: 22 },
      { id: 's4', en: 'Fourth closing sentence.' },
    ];

    const timeline = buildKaraokeTimeline(sentences, 32);
    expect(timeline.mode).toBe('hybrid');
    expect(timeline.anchoredCount).toBe(2);
    expect(timeline.cues[0]!.start).toBe(10);
    expect(timeline.cues[2]!.start).toBe(22);
    expect(timeline.cues[1]!.start).toBeGreaterThan(10);
    expect(timeline.cues[1]!.end).toBeCloseTo(22, 1);

    const midSecond = (timeline.cues[1]!.start + timeline.cues[1]!.end) / 2;
    expect(resolveActiveKaraokeState(timeline, midSecond)?.sentenceId).toBe('s2');
  });

  it('estima ritmo natural en textos sin marcas y evita estirar extractos cortos sobre videos largos', () => {
    const shortExcerpt = [
      { id: 's1', en: 'There is an idea in my head right now.' },
      { id: 's2', en: 'I want to share it with you today.' },
    ];

    // Video largo (600 s) con solo 2 oraciones (~17 palabras): no debe durar 600 s
    const timeline = buildKaraokeTimeline(shortExcerpt, 600);
    expect(timeline.mode).toBe('estimated');
    expect(timeline.anchoredCount).toBe(0);
    expect(timeline.cues[1]!.end).toBeLessThan(20);

    const atStart = resolveActiveKaraokeState(timeline, 0.5);
    expect(atStart?.sentenceId).toBe('s1');
    expect(atStart?.sentenceProgress).toBeGreaterThan(0);
  });
});
