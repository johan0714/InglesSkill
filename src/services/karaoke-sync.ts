import type { SentenceRecord } from '../types/domain';
import { tokenizeWords } from '../utils/expression-matcher';

export type KaraokeSyncMode = 'exact' | 'hybrid' | 'estimated';

export interface SentenceKaraokeCue {
  sentenceId: string;
  start: number;
  end: number;
  isAnchored: boolean;
}

export interface KaraokeTimeline {
  mode: KaraokeSyncMode;
  anchoredCount: number;
  totalCount: number;
  cues: SentenceKaraokeCue[];
}

export interface ActiveKaraokeState {
  sentenceId: string;
  sentenceProgress: number;
  cue: SentenceKaraokeCue;
}

export interface WordKaraokeSlice {
  wordIndex: number;
  startProgress: number;
  endProgress: number;
}

export interface WordKaraokeStatus {
  state: 'past' | 'current' | 'upcoming';
  fillPercent: number;
}

const NATURAL_WORDS_PER_SECOND = 2.55;
const MIN_SENTENCE_DURATION_SEC = 1.4;
const SENTENCE_BREATH_WEIGHT = 2.2;
const LOOKAHEAD_SEC = 0.08;
const END_GRACE_SEC = 1.5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundSec(value: number): number {
  return Math.round(value * 100) / 100;
}

function computePunctuationPause(trailingText: string): number {
  if (/[.!?]/.test(trailingText)) return 2.2;
  if (/[,;:\u2014\u2013]/.test(trailingText)) return 1.6;
  return 0;
}

/**
 * Computes normalized [startProgress, endProgress] intervals (within 0..1)
 * for every tokenized word in a sentence, weighted by spoken length and punctuation pauses.
 * Word indices match `tokenizeWords` / `segmentSentenceWithVocabulary` 1-to-1.
 */
export function computeWordKaraokeSlices(text: string): WordKaraokeSlice[] {
  const tokens = tokenizeWords(text);
  if (tokens.length === 0) return [];

  const weights: number[] = tokens.map((token, idx) => {
    const nextToken = tokens[idx + 1];
    const trailing = text.slice(token.end, nextToken ? nextToken.start : text.length);
    const alnumLen = token.raw.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
    const baseWeight = Math.max(1.2, Math.pow(alnumLen, 0.82));
    return baseWeight + computePunctuationPause(trailing);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  let cursor = 0;

  return tokens.map((token, idx) => {
    const startProgress = cursor / totalWeight;
    cursor += weights[idx]!;
    const endProgress = idx === tokens.length - 1 ? 1 : cursor / totalWeight;
    return {
      wordIndex: token.wordIndex,
      startProgress,
      endProgress,
    };
  });
}

export function getWordKaraokeStatus(
  slices: WordKaraokeSlice[],
  wordIndex: number,
  sentenceProgress: number
): WordKaraokeStatus {
  const slice = slices[wordIndex];
  if (!slice) {
    return { state: 'upcoming', fillPercent: 0 };
  }

  const p = clamp(sentenceProgress, 0, 1);

  if (p >= slice.endProgress) {
    return { state: 'past', fillPercent: 100 };
  }

  if (p >= slice.startProgress) {
    const span = Math.max(0.0001, slice.endProgress - slice.startProgress);
    const fillPercent = clamp(((p - slice.startProgress) / span) * 100, 0, 100);
    return { state: 'current', fillPercent };
  }

  return { state: 'upcoming', fillPercent: 0 };
}

function computeSentenceWeight(text: string): { weight: number; wordCount: number } {
  const tokens = tokenizeWords(text);
  if (tokens.length === 0) {
    return { weight: SENTENCE_BREATH_WEIGHT, wordCount: 1 };
  }
  let sum = SENTENCE_BREATH_WEIGHT;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    const nextToken = tokens[i + 1];
    const trailing = text.slice(token.end, nextToken ? nextToken.start : text.length);
    const alnumLen = token.raw.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
    sum += Math.max(1.2, Math.pow(alnumLen, 0.82)) + computePunctuationPause(trailing);
  }
  return { weight: sum, wordCount: tokens.length };
}

function estimateNaturalSeconds(metrics: { wordCount: number }[]): number {
  let total = 0;
  for (const m of metrics) {
    total += Math.max(MIN_SENTENCE_DURATION_SEC, m.wordCount / NATURAL_WORDS_PER_SECOND);
  }
  return total;
}

function distributeSlice(
  sentences: Pick<SentenceRecord, 'id' | 'en' | 'inicio'>[],
  metrics: { weight: number; wordCount: number }[],
  fromIdx: number,
  toIdxExclusive: number,
  startSec: number,
  endSec: number,
  cuesOut: SentenceKaraokeCue[]
): void {
  const count = toIdxExclusive - fromIdx;
  if (count <= 0) return;

  const safeEnd = Math.max(startSec + count * 0.4, endSec);
  const totalSpan = safeEnd - startSec;
  let totalWeight = 0;
  for (let i = fromIdx; i < toIdxExclusive; i += 1) {
    totalWeight += metrics[i]!.weight;
  }
  const safeWeight = totalWeight > 0 ? totalWeight : count;

  let accWeight = 0;
  for (let i = fromIdx; i < toIdxExclusive; i += 1) {
    const s = sentences[i]!;
    const w = metrics[i]!.weight;
    const cueStart = i === fromIdx ? startSec : startSec + (accWeight / safeWeight) * totalSpan;
    accWeight += w;
    const cueEnd =
      i === toIdxExclusive - 1 ? safeEnd : startSec + (accWeight / safeWeight) * totalSpan;

    cuesOut[i] = {
      sentenceId: s.id,
      start: roundSec(cueStart),
      end: roundSec(Math.max(cueStart + 0.25, cueEnd)),
      isAnchored: typeof s.inicio === 'number' && Number.isFinite(s.inicio),
    };
  }
}

/**
 * Builds a complete sentence karaoke timeline supporting three modes:
 * - `exact`: every sentence has an explicit `inicio` timestamp.
 * - `hybrid`: 1+ sentences have `inicio` anchors; gaps interpolate proportionally by spoken weight.
 * - `estimated`: 0 anchors; distributes naturally across video duration (or natural speech cadence for short excerpts).
 */
export function buildKaraokeTimeline(
  sentences: Pick<SentenceRecord, 'id' | 'en' | 'inicio'>[],
  videoDurationSeconds: number
): KaraokeTimeline {
  const totalCount = sentences.length;
  if (totalCount === 0) {
    return { mode: 'estimated', anchoredCount: 0, totalCount: 0, cues: [] };
  }

  const metrics = sentences.map((s) => computeSentenceWeight(s.en));
  const safeDuration =
    Number.isFinite(videoDurationSeconds) && videoDurationSeconds > 0 ? videoDurationSeconds : 0;

  // Collect anchors in reading order, ensuring monotonically non-decreasing start times
  const anchors: { index: number; start: number }[] = [];
  for (let i = 0; i < totalCount; i += 1) {
    const rawInicio = sentences[i]!.inicio;
    if (typeof rawInicio === 'number' && Number.isFinite(rawInicio) && rawInicio >= 0) {
      const prev = anchors[anchors.length - 1];
      const normalizedStart = prev ? Math.max(prev.start + 0.3, rawInicio) : rawInicio;
      anchors.push({ index: i, start: normalizedStart });
    }
  }

  const cues: SentenceKaraokeCue[] = new Array<SentenceKaraokeCue>(totalCount);

  if (anchors.length === 0) {
    const naturalTotal = estimateNaturalSeconds(metrics);
    let spanDuration = naturalTotal;
    if (safeDuration > 0) {
      if (safeDuration <= naturalTotal * 2.4 && safeDuration >= naturalTotal * 0.35) {
        spanDuration = safeDuration;
      } else if (safeDuration > naturalTotal * 2.4) {
        spanDuration = Math.min(safeDuration, naturalTotal * 1.15);
      } else {
        spanDuration = safeDuration;
      }
    }
    distributeSlice(sentences, metrics, 0, totalCount, 0, spanDuration, cues);
    return { mode: 'estimated', anchoredCount: 0, totalCount, cues };
  }

  const firstAnchor = anchors[0]!;
  if (firstAnchor.index > 0) {
    const preMetrics = metrics.slice(0, firstAnchor.index);
    const naturalPre = estimateNaturalSeconds(preMetrics);
    const preStart =
      firstAnchor.start <= naturalPre * 2.2
        ? 0
        : Math.max(0, firstAnchor.start - naturalPre * 1.1);
    distributeSlice(sentences, metrics, 0, firstAnchor.index, preStart, firstAnchor.start, cues);
  }

  for (let a = 0; a < anchors.length - 1; a += 1) {
    const curr = anchors[a]!;
    const next = anchors[a + 1]!;
    distributeSlice(sentences, metrics, curr.index, next.index, curr.start, next.start, cues);
  }

  const lastAnchor = anchors[anchors.length - 1]!;
  const tailMetrics = metrics.slice(lastAnchor.index);
  const naturalTail = estimateNaturalSeconds(tailMetrics);
  let tailDuration = naturalTail;

  if (safeDuration > lastAnchor.start + 0.5) {
    const availableTail = safeDuration - lastAnchor.start;
    if (lastAnchor.index === totalCount - 1) {
      // Single final anchored sentence: cap to avoid staying highlighted through long video outros
      tailDuration = Math.min(availableTail, Math.max(2.5, naturalTail * 1.25));
    } else if (availableTail <= naturalTail * 2.2) {
      tailDuration = availableTail;
    } else {
      tailDuration = Math.min(availableTail, naturalTail * 1.15);
    }
  }

  distributeSlice(
    sentences,
    metrics,
    lastAnchor.index,
    totalCount,
    lastAnchor.start,
    lastAnchor.start + tailDuration,
    cues
  );

  const mode: KaraokeSyncMode = anchors.length === totalCount ? 'exact' : 'hybrid';
  return { mode, anchoredCount: anchors.length, totalCount, cues };
}

/**
 * Resolves the currently active sentence and normalized progress [0..1] for karaoke word highlighting.
 */
export function resolveActiveKaraokeState(
  timeline: KaraokeTimeline,
  currentTimeSeconds: number
): ActiveKaraokeState | null {
  const { cues } = timeline;
  if (cues.length === 0 || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) {
    return null;
  }

  const firstCue = cues[0]!;
  if (currentTimeSeconds + LOOKAHEAD_SEC < firstCue.start) {
    return null;
  }

  let matched: SentenceKaraokeCue | null = null;
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    if (cue.start <= currentTimeSeconds + LOOKAHEAD_SEC) {
      matched = cue;
    } else {
      break;
    }
  }

  if (!matched) return null;

  const lastCue = cues[cues.length - 1]!;
  if (matched.sentenceId === lastCue.sentenceId && currentTimeSeconds > lastCue.end + END_GRACE_SEC) {
    return null;
  }

  const span = Math.max(0.25, matched.end - matched.start);
  const sentenceProgress = clamp((currentTimeSeconds - matched.start) / span, 0, 1);

  return {
    sentenceId: matched.sentenceId,
    sentenceProgress,
    cue: matched,
  };
}
