import { describe, expect, it } from 'vitest';
import {
  parseAndValidateContentJson,
  parseAndValidateDifficultWordsJson,
  parseAndValidateFullBackupJson,
} from './json-validator';

const SAMPLE_VALID_JSON = JSON.stringify({
  titulo: 'My experience in Australia',
  oraciones: [
    {
      en: 'I used to work as a painter.',
      es: 'Solía trabajar como pintor.',
      parrafo: 1,
    },
    {
      en: 'I learned a lot during that experience.',
      es: 'Aprendí mucho durante esa experiencia.',
      parrafo: 1,
    },
  ],
  verbos: [
    {
      verbo: 'Used to',
      es: 'Solía',
      nivel: 'A2',
      tipo: 'expresion',
    },
    {
      verbo: 'Find out',
      es: 'Descubrir',
      nivel: 'B1',
      tipo: 'phrasal',
    },
    {
      verbo: 'Get over',
      es: 'Superar',
      nivel: 'B1',
      tipo: 'phrasal',
      ipa: '/ɡet ˈoʊvər/',
      explicacion: 'Se utiliza para expresar que alguien supera una dificultad.',
      ejemplos: [
        'It took me months to get over the breakup.',
        'She finally got over her fear.',
      ],
    },
  ],
});

describe('json-validator', () => {
  it('acepta el JSON de ejemplo válido sin inventar campos opcionales', () => {
    const res = parseAndValidateContentJson(SAMPLE_VALID_JSON);
    expect(res.ok).toBe(true);
    expect(res.errors).toHaveLength(0);
    expect(res.data?.titulo).toBe('My experience in Australia');
    expect(res.data?.oraciones).toHaveLength(2);
    expect(res.data?.verbos).toHaveLength(3);
    expect(res.data?.verbos[0]?.ipa).toBeUndefined();
    expect(res.data?.verbos[0]?.explicacion).toBeUndefined();
    expect(res.data?.verbos[0]?.ejemplos).toBeUndefined();
    expect(res.data?.verbos[2]?.ipa).toBe('/ɡet ˈoʊvər/');
    expect(res.data?.verbos[2]?.ejemplos).toHaveLength(2);
  });

  it('rechaza archivos vacíos', () => {
    const res = parseAndValidateContentJson('   \n  ');
    expect(res.ok).toBe(false);
    expect(res.errors[0]?.campo).toBe('archivo');
  });

  it('rechaza JSON con sintaxis inválida', () => {
    const res = parseAndValidateContentJson('{ titulo: sin comillas ');
    expect(res.ok).toBe(false);
    expect(res.errors[0]?.campo).toBe('json');
  });

  it('reporta campos obligatorios faltantes en español', () => {
    const res = parseAndValidateContentJson(JSON.stringify({}));
    expect(res.ok).toBe(false);
    const fields = res.errors.map((e) => e.campo);
    expect(fields).toContain('titulo');
    expect(fields).toContain('oraciones');
    expect(fields).toContain('verbos');
  });

  it('rechaza niveles CEFR inválidos indicando campo y motivo', () => {
    const bad = JSON.stringify({
      titulo: 'Test',
      oraciones: [{ en: 'Hello world.', es: 'Hola mundo.', parrafo: 1 }],
      verbos: [{ verbo: 'Hello', es: 'Hola', nivel: 'B3', tipo: 'expresion' }],
    });
    const res = parseAndValidateContentJson(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.campo === 'verbos[0].nivel')).toBe(true);
  });

  it('rechaza tipos de vocabulario inválidos indicando campo y motivo', () => {
    const bad = JSON.stringify({
      titulo: 'Test',
      oraciones: [{ en: 'Hello world.', es: 'Hola mundo.', parrafo: 1 }],
      verbos: [{ verbo: 'Hello', es: 'Hola', nivel: 'A2', tipo: 'sustantivo' }],
    });
    const res = parseAndValidateContentJson(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.campo === 'verbos[0].tipo')).toBe(true);
  });

  it('evita duplicados innecesarios en verbos y emite advertencia', () => {
    const dup = JSON.stringify({
      titulo: 'Dupes',
      oraciones: [{ en: 'Get over it.', es: 'Supéralo.', parrafo: 1 }],
      verbos: [
        { verbo: 'Get over', es: 'Superar', nivel: 'B1', tipo: 'phrasal' },
        { verbo: '  get   over ', es: 'Superar', nivel: 'B1', tipo: 'phrasal' },
      ],
    });
    const res = parseAndValidateContentJson(dup);
    expect(res.ok).toBe(true);
    expect(res.data?.verbos).toHaveLength(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('valida exportación/importación de palabras difíciles y omite duplicados internos', () => {
    const payload = JSON.stringify({
      app: 'ingles-estudio-personal',
      type: 'difficult-words',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      difficultWords: [
        {
          id: 'd1',
          textoId: null,
          oracionId: null,
          palabra: 'Get over',
          oracionOriginal: 'She got over her fear.',
          traduccion: 'Superar',
          tipo: 'phrasal',
          nivel: 'B1',
          ipa: '/ɡet ˈoʊvər/',
          nota: 'Repasar uso en pasado',
          guardadaEn: '2026-01-01T10:00:00.000Z',
          origenEliminado: true,
        },
        {
          id: 'd2',
          textoId: null,
          oracionId: null,
          palabra: 'get over',
          oracionOriginal: 'She got over her fear.',
          traduccion: 'Superar',
          tipo: 'phrasal',
          nivel: 'B1',
          guardadaEn: '2026-01-02T10:00:00.000Z',
          origenEliminado: true,
        },
      ],
    });
    const res = parseAndValidateDifficultWordsJson(payload);
    expect(res.ok).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('valida respaldo completo y detecta referencias huérfanas en oraciones', () => {
    const broken = JSON.stringify({
      app: 'ingles-estudio-personal',
      type: 'full-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      texts: [],
      sentences: [{ id: 's1', textoId: 'missing', en: 'Hi', es: 'Hola', parrafo: 1, orden: 0 }],
      verbs: [],
      difficultWords: [],
      settings: {
        key: 'app',
        ocultarTraducciones: false,
        velocidadVoz: 0.9,
        vozSeleccionada: null,
        acentoYouGlish: 'us',
      },
    });
    const res = parseAndValidateFullBackupJson(broken);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.campo === 'sentences[0].textoId')).toBe(true);
  });

  it('valida campos opcionales youtubeUrl e inicio (segundos y MM:SS) y rechaza valores inválidos', () => {
    const valid = JSON.stringify({
      titulo: 'TED Talk',
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      oraciones: [
        { en: 'First line.', es: 'Primera línea.', parrafo: 1, inicio: 0 },
        { en: 'Second line.', es: 'Segunda línea.', parrafo: 1, inicio: '1:15' },
      ],
      verbos: [],
    });
    const okRes = parseAndValidateContentJson(valid);
    expect(okRes.ok).toBe(true);
    expect(okRes.data?.youtubeUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(okRes.data?.oraciones[0]?.inicio).toBe(0);
    expect(okRes.data?.oraciones[1]?.inicio).toBe(75);

    const invalid = JSON.stringify({
      titulo: 'Bad YT',
      youtubeUrl: 'https://example.com/not-youtube',
      oraciones: [{ en: 'Hi.', es: 'Hola.', parrafo: 1, inicio: -10 }],
      verbos: [],
    });
    const badRes = parseAndValidateContentJson(invalid);
    expect(badRes.ok).toBe(false);
    expect(badRes.errors.some((e) => e.campo === 'youtubeUrl')).toBe(true);
    expect(badRes.errors.some((e) => e.campo === 'oraciones[0].inicio')).toBe(true);
  });
});
