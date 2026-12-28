import { parseTimedTranscript } from './transcript-aligner';
import { tokenizeWords } from '../utils/expression-matcher';

export interface GroupedSubtitleSentence {
  en: string;
  parrafo: number;
  inicio: number;
  fin: number;
}

export interface DetectedPauseGap {
  afterSentenceIndex: number;
  start: number;
  end: number;
  duration: number;
  reason: 'applause-or-non-speech' | 'silence';
}

export interface ParsedSubtitleResult {
  suggestedTitle: string;
  cueCount: number;
  totalWords: number;
  sentences: GroupedSubtitleSentence[];
  pauses: DetectedPauseGap[];
}

function roundSec(value: number): number {
  return Math.round(value * 100) / 100;
}

function stripNoiseForText(raw: string): string {
  return raw
    .replace(/<[^>]{1,60}>/g, ' ')
    .replace(/\[[^\]]{1,40}\]/g, ' ')
    .replace(/\([^)]{1,40}\)/g, ' ')
    .replace(/[♪♫]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNonSpeechCue(raw: string): boolean {
  return stripNoiseForText(raw).length === 0;
}

/**
 * Browser-safe title extractor from Glasp / YouTube subtitle filenames.
 * Example: "(2967) Leonardo DiCaprio Got A Shocking Look At Lassie Letterman - YouTube - transcript (English (auto-generated)).srt"
 *       -> "Leonardo DiCaprio Got A Shocking Look At Lassie Letterman"
 */
export function deriveCleanTitleFromFilename(filePathOrName: string): string {
  const withoutDirs = filePathOrName.replace(/^.*[\\/]/, '');
  const base = withoutDirs.replace(/\.[^.]+$/, '');
  const cleaned = base
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*-\s*transcript.*$/i, '')
    .replace(/\s*-\s*YouTube\s*$/i, '')
    .replace(/\s*\(English[^)]*\)\s*$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || base || 'Lectura de video';
}

/**
 * Parses SRT, VTT, YouTube, or Glasp timed transcripts and groups short subtitle cues
 * into readable sentences & paragraphs while preserving exact `inicio`/`fin` timestamps
 * and isolating applause/silence gaps so karaoke waits cleanly.
 */
export function groupSubtitleCuesIntoSentences(
  rawSubtitles: string,
  options?: {
    sourceFileName?: string;
    maxWordsPerSentence?: number;
    pauseSplitSeconds?: number;
    sentencesPerParagraph?: number;
  }
): ParsedSubtitleResult {
  const maxWords = options?.maxWordsPerSentence ?? 18;
  const pauseSplit = options?.pauseSplitSeconds ?? 1.5;
  const sentencesPerPara = options?.sentencesPerParagraph ?? 5;

  const cues = parseTimedTranscript(rawSubtitles);
  const sentences: GroupedSubtitleSentence[] = [];
  const pauses: DetectedPauseGap[] = [];

  let currentWords: string[] = [];
  let currentStart: number | null = null;
  let currentEnd: number | null = null;
  let lastFlushedEnd: number | null = null;
  let paragraph = 1;
  let sentencesInCurrentPara = 0;

  const advanceParagraphIfNeeded = () => {
    if (sentencesInCurrentPara > 0) {
      paragraph += 1;
      sentencesInCurrentPara = 0;
    }
  };

  const flushSentence = (forceNewParagraph = false) => {
    if (currentWords.length === 0 || currentStart === null || currentEnd === null) return;
    let text = currentWords.join(' ').replace(/\s+([.,?!;:])/g, '$1').trim();
    if (text.length > 0) {
      text = text[0]!.toUpperCase() + text.slice(1);
      const safeEnd = roundSec(Math.max(currentStart + 0.3, currentEnd));
      sentences.push({
        en: text,
        parrafo: paragraph,
        inicio: roundSec(currentStart),
        fin: safeEnd,
      });
      lastFlushedEnd = safeEnd;
      sentencesInCurrentPara += 1;
      if (forceNewParagraph || sentencesInCurrentPara >= sentencesPerPara) {
        advanceParagraphIfNeeded();
      }
    }
    currentWords = [];
    currentStart = null;
    currentEnd = null;
  };

  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const nextCue = cues[i + 1];
    const cueEnd =
      cue.end !== undefined && cue.end > cue.start + 0.1
        ? cue.end
        : nextCue && nextCue.start > cue.start + 0.1
          ? Math.min(nextCue.start, cue.start + 4.0)
          : cue.start + 2.5;

    if (isNonSpeechCue(cue.text)) {
      flushSentence(false);
      const pauseStart = lastFlushedEnd ?? cue.start;
      const pauseDur = cueEnd - pauseStart;
      if (sentences.length > 0 && pauseDur >= 2.5) {
        advanceParagraphIfNeeded();
      }
      if (sentences.length > 0 && pauseDur >= 1.5) {
        pauses.push({
          afterSentenceIndex: sentences.length - 1,
          start: roundSec(pauseStart),
          end: roundSec(cueEnd),
          duration: roundSec(pauseDur),
          reason: 'applause-or-non-speech',
        });
      }
      continue;
    }

    const cleaned = stripNoiseForText(cue.text);
    const prevEnd = currentEnd ?? lastFlushedEnd;
    const gapFromPrev = prevEnd !== null ? cue.start - prevEnd : 0;

    if (prevEnd !== null && gapFromPrev >= pauseSplit) {
      const isLongPause = gapFromPrev >= 3.0;
      flushSentence(isLongPause);
      if (isLongPause && sentences.length > 0) {
        advanceParagraphIfNeeded();
      }
      if (sentences.length > 0 && gapFromPrev >= 2.0) {
        const lastPause = pauses[pauses.length - 1];
        if (!lastPause || lastPause.afterSentenceIndex !== sentences.length - 1) {
          pauses.push({
            afterSentenceIndex: sentences.length - 1,
            start: roundSec(prevEnd),
            end: roundSec(cue.start),
            duration: roundSec(gapFromPrev),
            reason: 'silence',
          });
        }
      }
    }

    const wordsInCue = cleaned.split(/\s+/).filter(Boolean);
    if (currentStart === null) {
      currentStart = cue.start;
    }
    currentWords.push(...wordsInCue);
    currentEnd = cueEnd;

    const endsWithPunctuation = /[.?!]$/.test(cleaned);
    if (endsWithPunctuation || currentWords.length >= maxWords) {
      flushSentence(false);
    }
  }

  flushSentence(false);

  const totalWords = sentences.reduce((sum, s) => sum + tokenizeWords(s.en).length, 0);
  const suggestedTitle = options?.sourceFileName
    ? deriveCleanTitleFromFilename(options.sourceFileName)
    : 'Lectura desde subtítulos';

  return {
    suggestedTitle,
    cueCount: cues.length,
    totalWords,
    sentences,
    pauses,
  };
}

const MYMEMORY_TRANSLATE_URL = 'https://api.mymemory.translated.net/get';

async function translateSingleWithMyMemory(text: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch(
      `${MYMEMORY_TRANSLATE_URL}?q=${encodeURIComponent(text)}&langpair=en|es`,
      { signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    const translated = data.responseData?.translatedText?.trim();
    if (!translated) return null;
    if (/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) return null;
    return translated;
  } catch {
    return null;
  }
}

/**
 * Translates an array of English sentences into Spanish via MyMemory in small
 * concurrent batches, reporting live progress and falling back cleanly when offline.
 */
export async function translateSentencesWithMyMemory(
  sentences: Pick<GroupedSubtitleSentence, 'en'>[],
  options?: {
    onProgress?: (completed: number, total: number) => void;
    signal?: AbortSignal;
  }
): Promise<{ translations: string[]; translatedCount: number }> {
  const total = sentences.length;
  const translations = new Array<string>(total);
  let completed = 0;
  let translatedCount = 0;

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) {
    for (let i = 0; i < total; i += 1) {
      translations[i] = 'Sin traducción (importado sin conexión)';
    }
    options?.onProgress?.(total, total);
    return { translations, translatedCount: 0 };
  }

  const concurrency = 3;
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < total) {
      if (options?.signal?.aborted) return;
      const idx = nextIndex;
      nextIndex += 1;

      const translated = await translateSingleWithMyMemory(sentences[idx]!.en, options?.signal);
      if (translated) {
        translations[idx] = translated;
        translatedCount += 1;
      } else {
        translations[idx] = 'Sin traducción disponible';
      }
      completed += 1;
      options?.onProgress?.(completed, total);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, total)) }, () => worker()));
  return { translations, translatedCount };
}
