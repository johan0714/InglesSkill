import type { VerbRecord } from '../types/domain';
import { normalizeApostrophes } from './normalize';

export interface WordToken {
  raw: string;
  norm: string;
  start: number;
  end: number;
  wordIndex: number;
}

export interface SeparatorSegment {
  type: 'separator';
  text: string;
  start: number;
  end: number;
}

export interface PlainWordSegment {
  type: 'plain-word';
  text: string;
  normalized: string;
  wordIndex: number;
  start: number;
  end: number;
}

export interface MatchedExpressionSegment {
  type: 'match';
  text: string;
  verb: VerbRecord;
  startWordIndex: number;
  endWordIndex: number;
  start: number;
  end: number;
  words: {
    text: string;
    wordIndex: number;
    start: number;
    end: number;
  }[];
}

export type SentenceSegment = SeparatorSegment | PlainWordSegment | MatchedExpressionSegment;

export type WordSelectionResolution =
  | { kind: 'match'; verb: VerbRecord; matchedText: string; startWordIndex: number; endWordIndex: number }
  | { kind: 'plain-word'; word: string; wordIndex: number }
  | null;

// Matches words with Unicode letters/digits plus internal apostrophes or hyphens (e.g. don't, I've, well-known).
// Surrounding quotes/punctuation stay outside word tokens.
const WORD_REGEX = /[\p{L}\p{N}]+(?:['\u2019\-][\p{L}\p{N}]+)*/gu;

export function tokenizeWords(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  WORD_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let wordIndex = 0;

  while ((match = WORD_REGEX.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    tokens.push({
      raw,
      norm: normalizeApostrophes(raw).toLowerCase(),
      start,
      end,
      wordIndex,
    });
    wordIndex += 1;
  }

  return tokens;
}

interface CandidateMatch {
  verb: VerbRecord;
  startWordIndex: number;
  endWordIndex: number;
  wordCount: number;
  normalizedLength: number;
  startChar: number;
  endChar: number;
}

/**
 * Finds non-overlapping vocabulary expression matches inside a sentence.
 * Priority:
 *   1. More words (wordCount desc)
 *   2. Longer normalized character length (normalizedLength desc)
 *   3. Earlier start position (startWordIndex asc)
 */
export function segmentSentenceWithVocabulary(
  sentence: string,
  verbs: VerbRecord[]
): SentenceSegment[] {
  if (!sentence) return [];

  const sentenceWords = tokenizeWords(sentence);
  if (sentenceWords.length === 0) {
    return [{ type: 'separator', text: sentence, start: 0, end: sentence.length }];
  }

  const candidates: CandidateMatch[] = [];

  for (const verb of verbs) {
    const exprTokens = tokenizeWords(verb.verbo);
    const wordCount = exprTokens.length;
    if (wordCount === 0 || wordCount > sentenceWords.length) continue;

    const normalizedExpr = exprTokens.map((t) => t.norm).join(' ');

    for (let i = 0; i <= sentenceWords.length - wordCount; i++) {
      let allMatch = true;

      for (let j = 0; j < wordCount; j++) {
        const sentenceToken = sentenceWords[i + j]!;
        const exprToken = exprTokens[j]!;

        if (sentenceToken.norm !== exprToken.norm) {
          allMatch = false;
          break;
        }

        // Between consecutive tokens of a multi-word expression, only whitespace is allowed
        // so punctuation boundaries like "get. Over" never form a false expression.
        if (j > 0) {
          const prevToken = sentenceWords[i + j - 1]!;
          const between = sentence.slice(prevToken.end, sentenceToken.start);
          if (!/^\s+$/.test(between)) {
            allMatch = false;
            break;
          }
        }
      }

      if (allMatch) {
        const firstToken = sentenceWords[i]!;
        const lastToken = sentenceWords[i + wordCount - 1]!;
        candidates.push({
          verb,
          startWordIndex: i,
          endWordIndex: i + wordCount - 1,
          wordCount,
          normalizedLength: normalizedExpr.length,
          startChar: firstToken.start,
          endChar: lastToken.end,
        });
      }
    }
  }

  // Sort by highest specificity: most words, then longest length, then earliest start
  candidates.sort((a, b) => {
    if (b.wordCount !== a.wordCount) return b.wordCount - a.wordCount;
    if (b.normalizedLength !== a.normalizedLength) return b.normalizedLength - a.normalizedLength;
    return a.startWordIndex - b.startWordIndex;
  });

  const occupiedWords = new Set<number>();
  const acceptedByStart = new Map<number, CandidateMatch>();

  for (const candidate of candidates) {
    let overlaps = false;
    for (let w = candidate.startWordIndex; w <= candidate.endWordIndex; w++) {
      if (occupiedWords.has(w)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    for (let w = candidate.startWordIndex; w <= candidate.endWordIndex; w++) {
      occupiedWords.add(w);
    }
    acceptedByStart.set(candidate.startWordIndex, candidate);
  }

  // Reconstruct complete ordered segments preserving every original character
  const segments: SentenceSegment[] = [];
  let cursor = 0;
  let wIdx = 0;

  while (wIdx < sentenceWords.length) {
    const token = sentenceWords[wIdx]!;

    if (token.start > cursor) {
      segments.push({
        type: 'separator',
        text: sentence.slice(cursor, token.start),
        start: cursor,
        end: token.start,
      });
    }

    const match = acceptedByStart.get(wIdx);
    if (match) {
      const words: MatchedExpressionSegment['words'] = [];
      for (let k = match.startWordIndex; k <= match.endWordIndex; k++) {
        const wt = sentenceWords[k]!;
        words.push({
          text: wt.raw,
          wordIndex: wt.wordIndex,
          start: wt.start,
          end: wt.end,
        });
      }
      segments.push({
        type: 'match',
        text: sentence.slice(match.startChar, match.endChar),
        verb: match.verb,
        startWordIndex: match.startWordIndex,
        endWordIndex: match.endWordIndex,
        start: match.startChar,
        end: match.endChar,
        words,
      });
      cursor = match.endChar;
      wIdx = match.endWordIndex + 1;
    } else {
      segments.push({
        type: 'plain-word',
        text: token.raw,
        normalized: token.norm,
        wordIndex: token.wordIndex,
        start: token.start,
        end: token.end,
      });
      cursor = token.end;
      wIdx += 1;
    }
  }

  if (cursor < sentence.length) {
    segments.push({
      type: 'separator',
      text: sentence.slice(cursor),
      start: cursor,
      end: sentence.length,
    });
  }

  return segments;
}

/**
 * Resolves what should open when the user selects any word at wordIndex inside a sentence.
 * If the word belongs to a recognized multi-word expression, returns that full expression.
 */
export function resolveSelectionAtWordIndex(
  sentence: string,
  verbs: VerbRecord[],
  wordIndex: number
): WordSelectionResolution {
  const segments = segmentSentenceWithVocabulary(sentence, verbs);
  for (const seg of segments) {
    if (seg.type === 'match' && wordIndex >= seg.startWordIndex && wordIndex <= seg.endWordIndex) {
      return {
        kind: 'match',
        verb: seg.verb,
        matchedText: seg.text,
        startWordIndex: seg.startWordIndex,
        endWordIndex: seg.endWordIndex,
      };
    }
    if (seg.type === 'plain-word' && seg.wordIndex === wordIndex) {
      return {
        kind: 'plain-word',
        word: seg.text,
        wordIndex: seg.wordIndex,
      };
    }
  }
  return null;
}

/**
 * Checks whether a sentence contains an exact occurrence of a vocabulary term.
 */
export function sentenceContainsVerb(sentence: string, verb: VerbRecord): boolean {
  const segments = segmentSentenceWithVocabulary(sentence, [verb]);
  return segments.some((s) => s.type === 'match' && s.verb.id === verb.id);
}
