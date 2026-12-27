import { describe, expect, it } from 'vitest';
import {
  alignTranscriptToSentences,
  parseTimedTranscript,
} from './transcript-aligner';

describe('transcript-aligner', () => {
  it('parsea y alinea una transcripción copiada de YouTube (incluyendo líneas partidas, contracciones y ruido [Applause])', () => {
    const rawYoutubeTranscript = `
0:00
[Applause]
0:04
There's an idea in my head right now
0:07
that I want to share with you.
0:10
And so I'm moving my mouth
0:12
and making these sounds, (Laughter)
0:15
which are just vibrations in the air.
`;

    const sentences = [
      {
        id: 's1',
        en: 'There is an idea in my head right now that I want to share with you.',
      },
      {
        id: 's2',
        en: "And so I'm moving my mouth and making these sounds, which are just vibrations in the air.",
      },
    ];

    const res = alignTranscriptToSentences(sentences, rawYoutubeTranscript);
    expect(res.cueCount).toBe(6);
    expect(res.matchedCount).toBe(2);
    expect(res.updates[0]!.sentenceId).toBe('s1');
    expect(res.updates[0]!.inicio).toBeCloseTo(4, 0);
    expect(res.updates[0]!.fin).toBeGreaterThan(7);

    expect(res.updates[1]!.sentenceId).toBe('s2');
    expect(res.updates[1]!.inicio).toBeCloseTo(10, 0);
    expect(res.updates[1]!.fin).toBeGreaterThan(15);
  });

  it('soporta formatos SRT y WebVTT con horas, comas y etiquetas inline', () => {
    const srt = `
1
00:00:05,500 --> 00:00:09,000
I used to work as a painter.

2
00:00:09,200 --> 00:00:13,400
It took me months to get over my homesickness.
`;
    const cuesSrt = parseTimedTranscript(srt);
    expect(cuesSrt).toHaveLength(2);
    expect(cuesSrt[0]!.start).toBe(5.5);
    expect(cuesSrt[0]!.end).toBe(9);

    const vtt = `WEBVTT

00:14.000 --> 00:17.500
<c>Now I have a good grasp of English.</c>
`;
    const alignedVtt = alignTranscriptToSentences(
      [{ id: 's3', en: 'Now I have a good grasp of English.' }],
      vtt
    );
    expect(alignedVtt.matchedCount).toBe(1);
    expect(alignedVtt.updates[0]!.inicio).toBe(14);
    expect(alignedVtt.updates[0]!.fin).toBe(17.5);
  });

  it('devuelve 0 coincidencias limpiamente ante texto sin tiempos o que no corresponde', () => {
    const noTimes = alignTranscriptToSentences(
      [{ id: 's1', en: 'Hello world.' }],
      'Just plain text without any timestamps.'
    );
    expect(noTimes.cueCount).toBe(0);
    expect(noTimes.matchedCount).toBe(0);

    const mismatch = alignTranscriptToSentences(
      [{ id: 's1', en: 'Completely unrelated quantum physics paragraph.' }],
      '0:00\nGood morning everyone welcome to the kitchen.'
    );
    expect(mismatch.cueCount).toBe(1);
    expect(mismatch.matchedCount).toBe(0);
  });
});
