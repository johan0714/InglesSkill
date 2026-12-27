import { describe, expect, it } from 'vitest';
import type { VerbRecord } from '../types/domain';
import {
  resolveSelectionAtWordIndex,
  segmentSentenceWithVocabulary,
} from './expression-matcher';

function makeVerb(
  verbo: string,
  es: string,
  tipo: VerbRecord['tipo'] = 'expresion',
  nivel: VerbRecord['nivel'] = 'B1'
): VerbRecord {
  return {
    id: `v_${verbo.toLowerCase().replace(/\s+/g, '_')}`,
    textoId: 'txt_1',
    verbo,
    verboNormalizado: verbo.toLowerCase().trim(),
    es,
    nivel,
    tipo,
  };
}

describe('expression-matcher', () => {
  it('prioriza la expresión larga "a good grasp of" sobre "grasp" e ignora orden distinto "have a grasp of"', () => {
    const sentence = 'I have a good grasp of English.';
    const verbs = [
      makeVerb('grasp', 'comprensión', 'verb', 'B2'),
      makeVerb('a good grasp of', 'un buen dominio de', 'expresion', 'B2'),
      makeVerb('have a grasp of', 'tener dominio de', 'expresion', 'B2'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');

    expect(matches).toHaveLength(1);
    expect(matches[0]?.verb.verbo).toBe('a good grasp of');
    expect(matches[0]?.text).toBe('a good grasp of');

    // Al pulsar "good" (índice 3: I=0, have=1, a=2, good=3, grasp=4, of=5, English=6)
    const selection = resolveSelectionAtWordIndex(sentence, verbs, 3);
    expect(selection?.kind).toBe('match');
    if (selection?.kind === 'match') {
      expect(selection.verb.verbo).toBe('a good grasp of');
    }

    // Al pulsar "grasp" (índice 4) también abre la expresión completa
    const selectionGrasp = resolveSelectionAtWordIndex(sentence, verbs, 4);
    expect(selectionGrasp?.kind).toBe('match');
    if (selectionGrasp?.kind === 'match') {
      expect(selectionGrasp.verb.verbo).toBe('a good grasp of');
    }

    // Al pulsar "English" (índice 6) abre palabra individual no importada
    const selectionEnglish = resolveSelectionAtWordIndex(sentence, verbs, 6);
    expect(selectionEnglish).toEqual({ kind: 'plain-word', word: 'English', wordIndex: 6 });
  });

  it('reconoce phrasal verbs con significado contextual (get over = superar, no obtener)', () => {
    const sentence = 'It took me months to get over the breakup.';
    const verbs = [
      makeVerb('get', 'obtener', 'verb', 'A1'),
      makeVerb('get over', 'superar', 'phrasal', 'B1'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.verb.verbo).toBe('get over');
    expect(matches[0]?.verb.es).toBe('superar');

    // Pulsar "get" o "over" abre "get over"
    const selGet = resolveSelectionAtWordIndex(sentence, verbs, 5);
    const selOver = resolveSelectionAtWordIndex(sentence, verbs, 6);
    expect(selGet?.kind === 'match' && selGet.verb.es).toBe('superar');
    expect(selOver?.kind === 'match' && selOver.verb.es).toBe('superar');
  });

  it('resuelve expresiones superpuestas sin duplicar selecciones', () => {
    const sentence = 'I have a good grasp of English grammar.';
    const verbs = [
      makeVerb('a good grasp of', 'un buen dominio de', 'expresion', 'B2'),
      makeVerb('grasp of English', 'dominio del inglés', 'expresion', 'B2'),
      makeVerb('good grasp', 'buen dominio', 'expresion', 'B1'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');

    // 4 palabras ("a good grasp of") vence a 3 palabras ("grasp of English") y 2 palabras ("good grasp")
    expect(matches).toHaveLength(1);
    expect(matches[0]?.verb.verbo).toBe('a good grasp of');

    // Reconstrucción exacta de la oración sin perder caracteres ni duplicar texto
    const rebuilt = segments.map((s) => s.text).join('');
    expect(rebuilt).toBe(sentence);
  });

  it('reconoce múltiples apariciones de la misma palabra o expresión en una oración', () => {
    const sentence = 'I used to run, and I used to swim every morning.';
    const verbs = [makeVerb('used to', 'solía', 'expresion', 'A2')];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(2);
    expect(matches[0]?.startWordIndex).toBe(1);
    expect(matches[1]?.startWordIndex).toBe(6);
  });

  it('normaliza mayúsculas, minúsculas y espacios innecesarios', () => {
    const sentence = 'USED   TO   working late, she found   OUT the truth.';
    const verbs = [
      makeVerb('Used to', 'Acostumbrada a', 'expresion', 'B1'),
      makeVerb('found out', 'descubrió', 'phrasal', 'B1'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(2);
    expect(matches[0]?.verb.verbo).toBe('Used to');
    expect(matches[1]?.verb.verbo).toBe('found out');
  });

  it('gestiona apóstrofes rectos y tipográficos correctamente', () => {
    const sentence = "I didn\u2019t give up even when it wasn't easy.";
    const verbs = [
      makeVerb("didn't give up", 'no se rindió', 'expresion', 'B1'),
      makeVerb("wasn't", 'no era', 'verb', 'A2'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(2);
    expect(matches[0]?.verb.verbo).toBe("didn't give up");
    expect(matches[1]?.verb.verbo).toBe("wasn't");
  });

  it('gestiona signos de puntuación sin romper coincidencias ni cruzar límites de frase', () => {
    const sentence = 'Wait, "get along", really? I had to get. Along came a friend.';
    const verbs = [makeVerb('get along', 'llevarse bien', 'phrasal', 'B1')];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');

    // Solo debe coincidir con "get along" entre comillas, NO con "get. Along" separado por punto
    expect(matches).toHaveLength(1);
    expect(matches[0]?.text).toBe('get along');
    expect(segments.map((s) => s.text).join('')).toBe(sentence);
  });

  it('no permite coincidencias parciales dentro de otras palabras', () => {
    const sentence = 'I want to improve together going forward.';
    const verbs = [
      makeVerb('in', 'en', 'expresion', 'A1'),
      makeVerb('get', 'obtener', 'verb', 'A1'),
      makeVerb('go', 'ir', 'verb', 'A1'),
      makeVerb('prove', 'demostrar', 'verb', 'B1'),
    ];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(0);
  });

  it('no acepta expresiones cuyas palabras aparezcan en orden diferente', () => {
    const sentence = 'Over the hill we will get soon.';
    const verbs = [makeVerb('get over', 'superar', 'phrasal', 'B1')];

    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(0);
  });

  it('desempata por mayor longitud en caracteres cuando dos expresiones tienen igual número de palabras', () => {
    const sentence = 'She decided to take off immediately.';
    const verbs = [
      makeVerb('take', 'tomar', 'verb', 'A1'),
      makeVerb('take off', 'despegar', 'phrasal', 'B1'),
    ];
    const segments = segmentSentenceWithVocabulary(sentence, verbs);
    const matches = segments.filter((s) => s.type === 'match');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.verb.verbo).toBe('take off');
  });
});
