import type { SentenceRecord } from '../types/domain';
import { tokenizeWords } from '../utils/expression-matcher';

export type KaraokeSyncMode = 'exact' | 'hybrid' | 'estimated';

export interface SentenceKaraokeCue {
  sentenceId: string;
  start: number;
  /** End of sentence display window (typically next sentence start). */
  end: number;
  /** End of spoken words within [start, end]; capped during long applause/silent pauses. */
  speechEnd: number;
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
  /** True when the speaker finished the active sentence and the video is in a pause/applause gap before the next line. */
  inPause: boolean;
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
const MIN_SENTENCE_DURATION_SEC = 1.3;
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

interface SentenceMetric {
  weight: number;
  wordCount: number;
  naturalSec: number;
}

function computeSentenceMetric(text: string): SentenceMetric {
  const tokens = tokenizeWords(text);
  if (tokens.length === 0) {
    return {
      weight: SENTENCE_BREATH_WEIGHT,
      wordCount: 1,
      naturalSec: MIN_SENTENCE_DURATION_SEC,
    };
  }
  let sum = SENTENCE_BREATH_WEIGHT;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    const nextToken = tokens[i + 1];
    const trailing = text.slice(token.end, nextToken ? nextToken.start : text.length);
    const alnumLen = token.raw.replace(/[^\p{L}\p{N}]/gu, '').length || 1;
    sum += Math.max(1.2, Math.pow(alnumLen, 0.82)) + computePunctuationPause(trailing);
  }
  const naturalSec = Math.max(MIN_SENTENCE_DURATION_SEC, tokens.length / NATURAL_WORDS_PER_SECOND);
  return { weight: sum, wordCount: tokens.length, naturalSec };
}

function sumWeight(metrics: SentenceMetric[], from: number, toExclusive: number): number {
  let total = 0;
  for (let i = from; i < toExclusive; i += 1) {
    total += metrics[i]!.weight;
  }
  return total;
}

function sumNaturalSec(metrics: SentenceMetric[], from: number, toExclusive: number): number {
  let total = 0;
  for (let i = from; i < toExclusive; i += 1) {
    total += metrics[i]!.naturalSec;
  }
  return total;
}

function resolveSpeechEnd(
  sentence: Pick<SentenceRecord, 'inicio' | 'fin'>,
  cueStart: number,
  cueEnd: number,
  metric: SentenceMetric,
  measuredSecPerWeight: number | null
): number {
  const maxSpan = Math.max(0.25, cueEnd - cueStart);

  // Explicit `fin` from transcript/JSON takes top priority
  if (typeof sentence.fin === 'number' && Number.isFinite(sentence.fin) && sentence.fin > cueStart + 0.25) {
    return roundSec(Math.min(cueEnd, sentence.fin));
  }

  // Cap word-sweep duration when an inter-sentence gap includes long pauses/applause
  const expectedSpeech =
    measuredSecPerWeight !== null
      ? Math.max(0.6, metric.weight * measuredSecPerWeight)
      : metric.naturalSec;

  if (maxSpan > expectedSpeech * 1.75) {
    return roundSec(Math.min(cueEnd, cueStart + Math.max(0.8, expectedSpeech * 1.35)));
  }

  return roundSec(cueEnd);
}

function distributeSlice(
  sentences: Pick<SentenceRecord, 'id' | 'en' | 'inicio' | 'fin'>[],
  metrics: SentenceMetric[],
  fromIdx: number,
  toIdxExclusive: number,
  startSec: number,
  endSec: number,
  measuredSecPerWeight: number | null,
  cuesOut: SentenceKaraokeCue[]
): void {
  const count = toIdxExclusive - fromIdx;
  if (count <= 0) return;

  const safeEnd = Math.max(startSec + count * 0.4, endSec);
  const totalSpan = safeEnd - startSec;
  const totalWeight = sumWeight(metrics, fromIdx, toIdxExclusive);
  const safeWeight = totalWeight > 0 ? totalWeight : count;

  let accWeight = 0;
  for (let i = fromIdx; i < toIdxExclusive; i += 1) {
    const s = sentences[i]!;
    const m = metrics[i]!;
    const cueStart = i === fromIdx ? startSec : startSec + (accWeight / safeWeight) * totalSpan;
    accWeight += m.weight;
    const cueEnd =
      i === toIdxExclusive - 1 ? safeEnd : startSec + (accWeight / safeWeight) * totalSpan;
    const safeCueEnd = Math.max(cueStart + 0.25, cueEnd);

    cuesOut[i] = {
      sentenceId: s.id,
      start: roundSec(cueStart),
      end: roundSec(safeCueEnd),
      speechEnd: resolveSpeechEnd(s, cueStart, safeCueEnd, m, measuredSecPerWeight),
      isAnchored: typeof s.inicio === 'number' && Number.isFinite(s.inicio),
    };
  }
}

/**
 * Estimates the speaker's actual speaking pace (seconds per spoken weight unit)
 * from 2+ anchored intervals, ignoring anomalous silent/applause breaks.
 */
function learnMeasuredSecondsPerWeight(
  anchors: { index: number; start: number }[],
  metrics: SentenceMetric[]
): number | null {
  if (anchors.length < 2) return null;

  let validSpan = 0;
  let validWeight = 0;

  for (let a = 0; a < anchors.length - 1; a += 1) {
    const curr = anchors[a]!;
    const next = anchors[a + 1]!;
    const span = next.start - curr.start;
    const natural = sumNaturalSec(metrics, curr.index, next.index);
    const weight = sumWeight(metrics, curr.index, next.index);
    if (weight <= 0 || span <= 0) continue;

    // Exclude huge non-speech pauses or mis-clicked zero intervals from pace learning
    if (span >= natural * 0.35 && span <= natural * 2.4) {
      validSpan += span;
      validWeight += weight;
    }
  }

  return validWeight > 0 ? validSpan / validWeight : null;
}

/**
 * Builds a complete sentence karaoke timeline supporting three modes:
 * - `exact`: every sentence has an explicit `inicio` timestamp (and optional `fin`).
 * - `hybrid`: 1+ sentences have `inicio` anchors; learns the speaker's real pace from 2+ anchors
 *   and interpolates gaps proportionally by spoken weight without drifting into video outros.
 * - `estimated`: 0 anchors; uses natural speech cadence and excludes typical outro margins.
 */
export function buildKaraokeTimeline(
  sentences: Pick<SentenceRecord, 'id' | 'en' | 'inicio' | 'fin'>[],
  videoDurationSeconds: number
): KaraokeTimeline {
  const totalCount = sentences.length;
  if (totalCount === 0) {
    return { mode: 'estimated', anchoredCount: 0, totalCount: 0, cues: [] };
  }

  const metrics = sentences.map((s) => computeSentenceMetric(s.en));
  const safeDuration =
    Number.isFinite(videoDurationSeconds) && videoDurationSeconds > 0 ? videoDurationSeconds : 0;
  // Long talks (>2 min) typically end with ~5.5% (up to 28s) of applause/outro credits
  const estimatedOutroMargin = safeDuration >= 120 ? Math.min(28, safeDuration * 0.055) : 0;
  const usableVideoEnd = safeDuration > 0 ? Math.max(1, safeDuration - estimatedOutroMargin) : 0;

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
    const naturalTotal = sumNaturalSec(metrics, 0, totalCount);
    let spanDuration = naturalTotal;
    if (usableVideoEnd > 0) {
      if (usableVideoEnd <= naturalTotal * 1.45 && usableVideoEnd >= naturalTotal * 0.5) {
        spanDuration = usableVideoEnd;
      } else {
        spanDuration = Math.min(safeDuration, naturalTotal);
      }
    }
    distributeSlice(sentences, metrics, 0, totalCount, 0, spanDuration, null, cues);
    return { mode: 'estimated', anchoredCount: 0, totalCount, cues };
  }

  const measuredSecPerWeight = learnMeasuredSecondsPerWeight(anchors, metrics);

  const firstAnchor = anchors[0]!;
  if (firstAnchor.index > 0) {
    const preWeight = sumWeight(metrics, 0, firstAnchor.index);
    const naturalPre =
      measuredSecPerWeight !== null
        ? Math.max(0.5, preWeight * measuredSecPerWeight)
        : sumNaturalSec(metrics, 0, firstAnchor.index);
    const preStart =
      firstAnchor.start <= naturalPre * 1.6
        ? 0
        : Math.max(0, firstAnchor.start - naturalPre);
    distributeSlice(
      sentences,
      metrics,
      0,
      firstAnchor.index,
      preStart,
      firstAnchor.start,
      measuredSecPerWeight,
      cues
    );
  }

  for (let a = 0; a < anchors.length - 1; a += 1) {
    const curr = anchors[a]!;
    const next = anchors[a + 1]!;
    distributeSlice(
      sentences,
      metrics,
      curr.index,
      next.index,
      curr.start,
      next.start,
      measuredSecPerWeight,
      cues
    );
  }

  const lastAnchor = anchors[anchors.length - 1]!;
  const tailWeight = sumWeight(metrics, lastAnchor.index, totalCount);
  const naturalTail = sumNaturalSec(metrics, lastAnchor.index, totalCount);
  let tailDuration =
    measuredSecPerWeight !== null
      ? Math.max(MIN_SENTENCE_DURATION_SEC, tailWeight * measuredSecPerWeight)
      : naturalTail;

  // If the final sentence itself has an explicit `fin`, honor it directly
  const lastSentence = sentences[totalCount - 1]!;
  if (
    lastAnchor.index === totalCount - 1 &&
    typeof lastSentence.fin === 'number' &&
    Number.isFinite(lastSentence.fin) &&
    lastSentence.fin > lastAnchor.start + 0.25
  ) {
    tailDuration = lastSentence.fin - lastAnchor.start;
  } else if (safeDuration > lastAnchor.start + 0.5) {
    const maxTail = safeDuration - lastAnchor.start;
    const usableTail = Math.max(0.5, usableVideoEnd - lastAnchor.start);
    if (lastAnchor.index === totalCount - 1) {
      tailDuration = Math.min(maxTail, Math.max(2.0, tailDuration * 1.15));
    } else if (measuredSecPerWeight !== null) {
      // Learned speaker speed from 2+ anchors: project accurately without stretching into outro!
      tailDuration = Math.min(maxTail, tailDuration);
    } else if (usableTail <= naturalTail * 1.45 && usableTail >= naturalTail * 0.55) {
      tailDuration = usableTail;
    } else {
      tailDuration = Math.min(maxTail, naturalTail);
    }
  }

  distributeSlice(
    sentences,
    metrics,
    lastAnchor.index,
    totalCount,
    lastAnchor.start,
    lastAnchor.start + tailDuration,
    measuredSecPerWeight,
    cues
  );

  const mode: KaraokeSyncMode = anchors.length === totalCount ? 'exact' : 'hybrid';
  return { mode, anchoredCount: anchors.length, totalCount, cues };
}

/**
 * Resolves the currently active sentence and normalized progress [0..1] for karaoke word highlighting.
 * `offsetSeconds > 0` advances the text earlier; `offsetSeconds < 0` delays the text.
 */
export function resolveActiveKaraokeState(
  timeline: KaraokeTimeline,
  currentTimeSeconds: number,
  offsetSeconds = 0
): ActiveKaraokeState | null {
  const { cues } = timeline;
  if (cues.length === 0 || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) {
    return null;
  }

  const effectiveTime = Math.max(0, currentTimeSeconds + (Number.isFinite(offsetSeconds) ? offsetSeconds : 0));

  const firstCue = cues[0]!;
  if (effectiveTime + LOOKAHEAD_SEC < firstCue.start) {
    return null;
  }

  let matched: SentenceKaraokeCue | null = null;
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    if (cue.start <= effectiveTime + LOOKAHEAD_SEC) {
      matched = cue;
    } else {
      break;
    }
  }

  if (!matched) return null;

  const lastCue = cues[cues.length - 1]!;
  if (matched.sentenceId === lastCue.sentenceId && effectiveTime > lastCue.end + END_GRACE_SEC) {
    return null;
  }

  const speechSpan = Math.max(0.25, matched.speechEnd - matched.start);
  const sentenceProgress = clamp((effectiveTime - matched.start) / speechSpan, 0, 1);
  const inPause =
    effectiveTime > matched.speechEnd + 0.35 && effectiveTime < matched.end - 0.12;

  return {
    sentenceId: matched.sentenceId,
    sentenceProgress,
    inPause,
    cue: matched,
  };
}
