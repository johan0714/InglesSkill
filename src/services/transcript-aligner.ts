import type { SentenceRecord } from '../types/domain';
import { tokenizeWords } from '../utils/expression-matcher';
import { parseTimestampToSeconds } from './youtube';

export interface TimedTranscriptCue {
  start: number;
  end?: number;
  text: string;
}

export interface SentenceTimingUpdate {
  sentenceId: string;
  inicio: number;
  fin?: number;
}

export interface TranscriptAlignmentResult {
  cueCount: number;
  matchedCount: number;
  totalSentences: number;
  updates: SentenceTimingUpdate[];
  streamSample?: string;
  sentenceSample?: string;
}

interface TimedWord {
  norm: string;
  start: number;
  end: number;
}

const CONTRACTION_EXPANSIONS: Record<string, string[]> = {
  "i'm": ['i', 'am'],
  "i've": ['i', 'have'],
  "i'll": ['i', 'will'],
  "i'd": ['i', 'would'],
  "you're": ['you', 'are'],
  "you've": ['you', 'have'],
  "you'll": ['you', 'will'],
  "we're": ['we', 'are'],
  "we've": ['we', 'have'],
  "we'll": ['we', 'will'],
  "they're": ['they', 'are'],
  "they've": ['they', 'have'],
  "they'll": ['they', 'will'],
  "it's": ['it', 'is'],
  "that's": ['that', 'is'],
  "there's": ['there', 'is'],
  "here's": ['here', 'is'],
  "what's": ['what', 'is'],
  "who's": ['who', 'is'],
  "he's": ['he', 'is'],
  "she's": ['she', 'is'],
  "let's": ['let', 'us'],
  "don't": ['do', 'not'],
  "doesn't": ['does', 'not'],
  "didn't": ['did', 'not'],
  "isn't": ['is', 'not'],
  "aren't": ['are', 'not'],
  "wasn't": ['was', 'not'],
  "weren't": ['were', 'not'],
  "haven't": ['have', 'not'],
  "hasn't": ['has', 'not'],
  "hadn't": ['had', 'not'],
  "can't": ['can', 'not'],
  cannot: ['can', 'not'],
  "won't": ['will', 'not'],
  "wouldn't": ['would', 'not'],
  "couldn't": ['could', 'not'],
  "shouldn't": ['should', 'not'],
  "ain't": ['is', 'not'],
  alright: ['all', 'right'],
  gonna: ['going', 'to'],
  wanna: ['want', 'to'],
  gotta: ['got', 'to'],
};

function roundSec(n: number): number {
  return Math.round(n * 100) / 100;
}

function stripSpeakerPrefix(raw: string): string {
  // Strips interview/script labels like "David Letterman: ", "Leo: ", "Speaker 1: ", "- "
  return raw
    .replace(/^\s*[-–—]\s+/, '')
    .replace(/^\s*[A-Z][\p{L}\p{N}.'\- ]{0,30}:\s+/u, '');
}

function cleanCaptionNoise(raw: string): string {
  return raw
    .replace(/<[^>]{1,60}>/g, ' ')
    .replace(/\[[^\]]{1,40}\]/g, ' ')
    .replace(/\([^)]{1,40}\)/g, ' ')
    .replace(/[♪♫]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandNormalizedWords(text: string, stripSpeaker = false): string[] {
  const prepared = stripSpeaker ? stripSpeakerPrefix(text) : text;
  const tokens = tokenizeWords(cleanCaptionNoise(prepared));
  const out: string[] = [];
  for (const t of tokens) {
    const expanded = CONTRACTION_EXPANSIONS[t.norm];
    if (expanded) {
      out.push(...expanded);
    } else {
      out.push(t.norm);
    }
  }
  return out;
}

function parseSrtOrVttTime(token: string): number | null {
  const clean = token.trim().replace(',', '.');
  return parseTimestampToSeconds(clean);
}

/**
 * Parses pasted/uploaded YouTube transcript ("Mostrar transcripción"), Glasp exports
 * (`0:00 text`, `(00:00) text`, `[00:00] text`, `00:00 - text`), SRT, or WebVTT
 * into ordered timed cues without making any network calls.
 */
export function parseTimedTranscript(rawInput: string): TimedTranscriptCue[] {
  const normalized = rawInput
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    // Split inline bracketed timestamps like "text [00:15] more text" onto their own cue lines
    .replace(/([^\n])\s+([\[(]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?[\])])(?=\s|$)/g, '$1\n$2')
    .trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const cues: TimedTranscriptCue[] = [];

  // SRT / VTT cue range: "00:00:01,200 --> 00:00:04,500" or "00:01.200 --> 00:04.500"
  const rangeRegex =
    /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  // YouTube / Glasp timestamp lines:
  // "0:00", "0:00 text", "(00:00) text", "[0:00] text", "- 00:00 text", "0:00 - text"
  const ytOrGlaspLineRegex =
    /^(?:[-*•]\s*)?(?:[\[(])?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)(?:[\])])?(?:\s*[-–—:]\s*|\s+)?(.*)$/;

  let activeCue: TimedTranscriptCue | null = null;

  const flushCue = () => {
    if (!activeCue) return;
    const cleaned = activeCue.text.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) {
      cues.push({ ...activeCue, text: cleaned });
    }
    activeCue = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (!line) {
      if (activeCue && activeCue.end !== undefined) {
        flushCue();
      }
      continue;
    }

    if (/^WEBVTT\b/i.test(line) || /^NOTE\b/i.test(line) || /^STYLE\b/i.test(line)) {
      continue;
    }

    const rangeMatch = rangeRegex.exec(line);
    if (rangeMatch) {
      flushCue();
      const start = parseSrtOrVttTime(rangeMatch[1]!);
      const end = parseSrtOrVttTime(rangeMatch[2]!);
      if (start !== null) {
        activeCue = {
          start,
          end: end !== null && end > start ? end : undefined,
          text: '',
        };
      }
      continue;
    }

    // Skip pure numeric SRT cue index lines (e.g. "1", "2") when followed by a time range
    if (/^\d+$/.test(line) && i + 1 < lines.length && rangeRegex.test(lines[i + 1]!.trim())) {
      continue;
    }

    const ytMatch = ytOrGlaspLineRegex.exec(line);
    if (ytMatch && ytMatch[1]) {
      const start = parseTimestampToSeconds(ytMatch[1]);
      if (start !== null) {
        flushCue();
        activeCue = {
          start,
          text: (ytMatch[2] ?? '').trim(),
        };
        continue;
      }
    }

    if (activeCue) {
      activeCue.text = activeCue.text ? `${activeCue.text} ${line}` : line;
    }
  }

  flushCue();
  return cues;
}

function buildTimedWordStream(cues: TimedTranscriptCue[]): TimedWord[] {
  const words: TimedWord[] = [];

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const nextCue = cues[i + 1];
    const expanded = expandNormalizedWords(cue.text, false);
    // Keep non-speech cues like [Applause] / (Laughter) out of the word stream so
    // their start timestamp still terminates the previous spoken cue cleanly!
    if (expanded.length === 0) continue;

    const cueStart = cue.start;
    const defaultDuration = Math.max(0.7, expanded.length / 2.6);
    const cueEnd =
      cue.end !== undefined && cue.end > cueStart + 0.1
        ? cue.end
        : nextCue && nextCue.start > cueStart + 0.1
          ? Math.min(nextCue.start, cueStart + Math.max(defaultDuration * 1.45, 2.5))
          : cueStart + defaultDuration;

    const step = (cueEnd - cueStart) / expanded.length;
    for (let w = 0; w < expanded.length; w += 1) {
      words.push({
        norm: expanded[w]!,
        start: roundSec(cueStart + w * step),
        end: roundSec(cueStart + (w + 1) * step),
      });
    }
  }

  return words;
}

/**
 * Aligns a pasted/uploaded YouTube, Glasp, SRT, or VTT transcript against the text's
 * existing sentences using monotonic word-sequence alignment.
 * Handles speaker labels ("Letterman: ..."), mid-video excerpts, applause gaps, and
 * auto-caption word mismatches without false lookahead jumps on short dialogue lines.
 */
export function alignTranscriptToSentences(
  sentences: Pick<SentenceRecord, 'id' | 'en'>[],
  rawTranscript: string
): TranscriptAlignmentResult {
  const cues = parseTimedTranscript(rawTranscript);
  const firstSentWords = sentences[0] ? expandNormalizedWords(sentences[0].en, true) : [];
  const sentenceSample = firstSentWords.slice(0, 6).join(' ') || undefined;

  if (cues.length === 0 || sentences.length === 0) {
    return {
      cueCount: cues.length,
      matchedCount: 0,
      totalSentences: sentences.length,
      updates: [],
      sentenceSample,
    };
  }

  const stream = buildTimedWordStream(cues);
  const streamSample =
    stream
      .slice(0, 6)
      .map((w) => w.norm)
      .join(' ') || undefined;

  if (stream.length === 0) {
    return {
      cueCount: cues.length,
      matchedCount: 0,
      totalSentences: sentences.length,
      updates: [],
      streamSample,
      sentenceSample,
    };
  }

  const updates: SentenceTimingUpdate[] = [];
  let cursor = 0;
  let consecutiveMisses = 0;

  for (let sIdx = 0; sIdx < sentences.length; sIdx += 1) {
    const sentence = sentences[sIdx]!;
    const sentWords = expandNormalizedWords(sentence.en, true);
    if (sentWords.length === 0) continue;

    const probeLen = Math.min(10, sentWords.length);
    const hasAnchored = updates.length > 0;

    // Before first match (e.g., mid-video excerpt) or after several misses (e.g., long clip),
    // search full remaining stream on distinctive sentences to re-lock cleanly.
    const wideRelock = !hasAnchored || (consecutiveMisses >= 3 && probeLen >= 5);
    const windowSize = wideRelock
      ? stream.length - cursor
      : probeLen <= 3
        ? 30
        : probeLen <= 6
          ? 90
          : 220;
    const maxLookahead = Math.min(stream.length, cursor + windowSize);
    const maxStartOffset = Math.min(probeLen - 1, probeLen >= 5 ? 3 : 1);

    let bestScore = -Infinity;
    let bestStartPos = -1;

    for (let pos = cursor; pos < maxLookahead; pos += 1) {
      const streamWord = stream[pos]!.norm;
      let startWordOffset = -1;
      for (let off = 0; off <= maxStartOffset; off += 1) {
        if (streamWord === sentWords[off]) {
          startWordOffset = off;
          break;
        }
      }
      if (startWordOffset === -1) continue;

      let matched = 0;
      let sp = pos;
      for (let w = startWordOffset; w < probeLen && sp < stream.length; w += 1) {
        const target = sentWords[w]!;
        let foundAt = -1;
        for (let delta = 0; delta <= 2 && sp + delta < stream.length; delta += 1) {
          if (stream[sp + delta]!.norm === target) {
            foundAt = sp + delta;
            break;
          }
        }
        if (foundAt !== -1) {
          matched += 1;
          sp = foundAt + 1;
        }
      }

      const ratio = matched / probeLen;
      const distance = pos - cursor;
      const minThreshold =
        probeLen <= 2
          ? 0.99
          : wideRelock
            ? 0.65
            : probeLen <= 4 && distance > 12
              ? 0.75
              : 0.55;
      if (ratio < minThreshold) continue;

      // Bounded proximity penalty prefers the nearest upcoming match without disqualifying valid hits
      const distancePenalty = wideRelock
        ? Math.min(0.15, distance * 0.0001)
        : Math.min(0.35, distance * (probeLen <= 4 ? 0.012 : 0.0015));
      const score = ratio - distancePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestStartPos = pos;
      }
    }

    if (bestStartPos === -1) {
      consecutiveMisses += 1;
      continue;
    }

    consecutiveMisses = 0;

    // Trace full sentence to locate its exact end word in the timed stream
    let endPos = bestStartPos;
    let sp = bestStartPos;
    for (let w = 0; w < sentWords.length && sp < stream.length; w += 1) {
      const target = sentWords[w]!;
      let foundAt = -1;
      for (let delta = 0; delta <= 3 && sp + delta < stream.length; delta += 1) {
        if (stream[sp + delta]!.norm === target) {
          foundAt = sp + delta;
          break;
        }
      }
      if (foundAt !== -1) {
        endPos = foundAt;
        sp = foundAt + 1;
      }
    }

    const startTime = stream[bestStartPos]!.start;
    const endTime = stream[endPos]!.end;
    const update: SentenceTimingUpdate = {
      sentenceId: sentence.id,
      inicio: roundSec(startTime),
    };
    if (endTime > startTime + 0.25) {
      update.fin = roundSec(endTime);
    }

    updates.push(update);
    cursor = Math.min(stream.length - 1, endPos + 1);
  }

  return {
    cueCount: cues.length,
    matchedCount: updates.length,
    totalSentences: sentences.length,
    updates,
    streamSample,
    sentenceSample,
  };
}
