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

  it('reconoce formatos de Glasp ((00:00), [0:00], 0:00 -) y mantiene espera en aplausos sin saltarse diálogos cortos repetidos', () => {
    const glaspInterview = `
(00:00) Hey, dude. I'm all right. How are you?
[0:04] [Applause]
0:14 - Thank you. Thank you.
- 0:17 They completely kicked me off.
0:20 [Applause]
0:32 You were 86'd. You were tossed.
0:37 Thank you. Thank you.
`;
    const sentences = [
      { id: 's1', en: "Hey, dude. I'm all right. How are you?" },
      { id: 's2', en: 'Thank you. Thank you.' },
      { id: 's3', en: 'They completely kicked me off.' },
      { id: 's4', en: "You were 86'd. You were tossed." },
      { id: 's5', en: 'Thank you. Thank you.' },
    ];

    const res = alignTranscriptToSentences(sentences, glaspInterview);
    expect(res.matchedCount).toBe(5);

    // s1 termina a los 4 s antes de los 10 s de aplausos; s2 empieza a los 14 s (no salta a los 37 s)
    expect(res.updates[0]!.inicio).toBe(0);
    expect(res.updates[0]!.fin).toBeLessThanOrEqual(4);
    expect(res.updates[1]!.inicio).toBe(14);
    expect(res.updates[2]!.inicio).toBe(17);
    expect(res.updates[2]!.fin).toBeLessThanOrEqual(20);
    // Tras 12 s de aplausos (0:20 a 0:32), s4 empieza exactamente en 0:32
    expect(res.updates[3]!.inicio).toBe(32);
    expect(res.updates[4]!.inicio).toBe(37);
  });

  it('reconoce exportación real de Glasp con encabezado de título, bloques [00:00] multilínea y tiempos inline', () => {
    const glaspRealTxt = `(2967) Leonardo DiCaprio Got A Shocking Look At Lassie | Letterman - YouTube

[00:00] [Applause] hey dude i'm all right how are you
have you filed your income tax returns yet no i don't do my taxes my mom does them for me [00:18] is your mom reliable my mom's very reliable
`;
    const sentences = [
      { id: 's1', en: "Hey, dude. I'm all right. How are you?" },
      { id: 's2', en: 'Have you filed your income tax returns yet?' },
      { id: 's3', en: "No, I don't do my taxes. My mom does them for me." },
      { id: 's4', en: 'Is your mom reliable?' },
      { id: 's5', en: "My mom's very reliable." },
    ];

    const res = alignTranscriptToSentences(sentences, glaspRealTxt);
    expect(res.cueCount).toBe(2);
    expect(res.matchedCount).toBe(5);
    expect(res.updates[0]!.inicio).toBe(0);
    expect(res.updates[3]!.inicio).toBe(18);
  });

  it('alinea oraciones con prefijos de hablante y fragmentos que empiezan a mitad de un video largo', () => {
    // 700 palabras de introducción antes de llegar al fragmento de Lassie
    const introFiller = Array.from({ length: 70 }, (_, i) =>
      `[${Math.floor(i / 6)}:${String((i % 6) * 10).padStart(2, '0')}] introductory filler sentence number ${i} about something else entirely here`
    ).join('\n');

    const transcript = `${introFiller}
[12:00] well anyway the funny thing about lassie was that lassie was actually a female dog
[12:06] [Applause]
[12:14] they had to tape over lassie's special fur`;

    const sentences = [
      {
        id: 's1',
        en: 'Leonardo DiCaprio: Well, anyway, the funny thing about Lassie was that Lassie was actually a female dog.',
      },
      {
        id: 's2',
        en: "Leonardo: They had to tape over Lassie's special fur.",
      },
    ];

    const res = alignTranscriptToSentences(sentences, transcript);
    expect(res.matchedCount).toBe(2);
    expect(res.updates[0]!.inicio).toBe(720);
    expect(res.updates[0]!.fin).toBeLessThanOrEqual(726);
    expect(res.updates[1]!.inicio).toBe(734);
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
