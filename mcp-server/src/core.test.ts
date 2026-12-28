// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  alignStudyJsonWithSubtitles,
  auditAndOrganizeVocabulary,
  deriveCleanTitleFromFilename,
  groupSubtitleCuesIntoSentences,
  inspectStudyJsonFile,
  saveValidatedStudyJson,
} from './core';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuaderno-mcp-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('MCP core — subtítulos, sincronización y organización CEFR', () => {
  it('limpia títulos de archivos descargados de Glasp / YouTube', () => {
    expect(
      deriveCleanTitleFromFilename(
        'C:/Users/Yesly/Downloads/(2967) Leonardo DiCaprio Got A Shocking Look At Lassie Letterman - YouTube - transcript (English (auto-generated)).srt'
      )
    ).toBe('Leonardo DiCaprio Got A Shocking Look At Lassie Letterman');
  });

  it('agrupa subtítulos SRT en oraciones y párrafos respetando pausas de aplausos', () => {
    const srt = `1
00:00:00,000 --> 00:00:00,500
[Applause]

2
00:00:00,500 --> 00:00:02,800
hey dude i'm all right how are you?

3
00:00:02,800 --> 00:00:06,200
they completely kicked me off.

4
00:00:06,200 --> 00:00:14,500
[Applause]

5
00:00:14,500 --> 00:00:17,200
you were tossed off the show.
`;
    const parsed = groupSubtitleCuesIntoSentences(srt);
    expect(parsed.cueCount).toBe(5);
    expect(parsed.sentences).toHaveLength(3);
    expect(parsed.sentences[0]!.en).toBe("Hey dude i'm all right how are you?");
    expect(parsed.sentences[0]!.inicio).toBe(0.5);
    expect(parsed.sentences[1]!.fin).toBe(6.2);
    // Tras 8.3 s de aplausos, la siguiente oración abre un nuevo párrafo en 14.5 s
    expect(parsed.sentences[2]!.inicio).toBe(14.5);
    expect(parsed.sentences[2]!.parrafo).toBeGreaterThan(parsed.sentences[1]!.parrafo);
    expect(parsed.pauses.length).toBeGreaterThanOrEqual(1);
    expect(parsed.pauses[0]!.duration).toBeGreaterThan(7);
  });

  it('ordena vocabulario por nivel CEFR (A1 -> C2), evita duplicados y audita coincidencias literales en el texto', () => {
    const sentences = [
      { en: 'I used to sing the songs at home.' },
      { en: 'They completely kicked me off the show.' },
      { en: 'She started cracking up immediately.' },
    ];

    const report = auditAndOrganizeVocabulary(sentences, [
      { verbo: 'cracking up', es: 'morirse de risa', nivel: 'C1', tipo: 'phrasal' },
      { verbo: 'used to', es: 'solía', nivel: 'A2', tipo: 'expresion' },
      { verbo: 'USED TO', es: 'duplicado ignorado', nivel: 'A2', tipo: 'expresion' },
      { verbo: 'kick off', es: 'echar (forma base no literal)', nivel: 'B2', tipo: 'phrasal' },
    ]);

    expect(report.sortedVerbs.map((v) => `${v.nivel}:${v.verbo}`)).toEqual([
      'A2:used to',
      'B2:kick off',
      'C1:cracking up',
    ]);
    expect(report.countsByLevel.A2).toBe(1);
    expect(report.countsByLevel.B2).toBe(1);
    expect(report.countsByLevel.C1).toBe(1);
    expect(report.matchedVerbs.map((m) => m.verbo)).toEqual(['used to', 'cracking up']);
    expect(report.unmatchedVerbs).toHaveLength(1);
    expect(report.unmatchedVerbs[0]!.verbo).toBe('kick off');
    expect(report.unmatchedVerbs[0]!.suggestion).toBe('kicked me off');
  });

  it('guarda, inspecciona y sincroniza un archivo JSON con subtítulos SRT en disco', () => {
    const dir = createTempDir();
    const jsonPath = path.join(dir, 'demo.json');
    const srtPath = path.join(dir, 'demo.srt');
    const syncedPath = path.join(dir, 'demo_synced.json');

    const saved = saveValidatedStudyJson(
      {
        titulo: 'Demo Letterman',
        oraciones: [
          { en: 'They had to tape over Lassie.', es: 'Tuvieron que cubrir a Lassie.', parrafo: 1 },
          { en: 'I was a little shocked.', es: 'Me quedé un poco impactado.', parrafo: 1 },
        ],
        verbos: [
          { verbo: 'shocked', es: 'impactado', nivel: 'B1', tipo: 'expresion' },
          { verbo: 'tape over', es: 'cubrir con cinta', nivel: 'B2', tipo: 'phrasal' },
        ],
      },
      jsonPath
    );
    expect(saved.ok).toBe(true);

    const inspected = inspectStudyJsonFile(jsonPath);
    expect(inspected.ok).toBe(true);
    expect(inspected.kind).toBe('content');
    expect(inspected.verbsCount).toBe(2);
    expect(inspected.countsByLevel?.B1).toBe(1);
    expect(inspected.countsByLevel?.B2).toBe(1);
    expect(inspected.unmatchedVerbs).toHaveLength(0);

    fs.writeFileSync(
      srtPath,
      `1\n00:00:02,000 --> 00:00:05,000\nthey had to tape over lassie\n\n2\n00:00:12,000 --> 00:00:14,500\ni was a little shocked\n`,
      'utf8'
    );

    const aligned = alignStudyJsonWithSubtitles({
      jsonPath,
      subtitlePath: srtPath,
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      outputPath: syncedPath,
    });
    expect(aligned.ok).toBe(true);
    if (aligned.ok) {
      expect(aligned.matchedCount).toBe(2);
      expect(aligned.youtubeUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }

    const reInspected = inspectStudyJsonFile(syncedPath);
    expect(reInspected.ok).toBe(true);
    expect(reInspected.timedSentencesCount).toBe(2);
  });
});
