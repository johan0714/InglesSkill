import { useMemo } from 'react';
import type { VerbRecord } from '../../types/domain';
import {
  segmentSentenceWithVocabulary,
  type MatchedExpressionSegment,
  type PlainWordSegment,
} from '../../utils/expression-matcher';

export interface ActiveSelectionMarker {
  sentenceId: string;
  start: number;
  end: number;
}

interface InteractiveSentenceProps {
  sentenceId: string;
  text: string;
  verbs: VerbRecord[];
  activeSelection?: ActiveSelectionMarker | null;
  isSavedTerm?: (term: string) => boolean;
  onSelectVerb: (segment: MatchedExpressionSegment, triggerEl: HTMLElement) => void;
  onSelectPlainWord: (segment: PlainWordSegment, triggerEl: HTMLElement) => void;
}

export function InteractiveSentence({
  sentenceId,
  text,
  verbs,
  activeSelection = null,
  isSavedTerm,
  onSelectVerb,
  onSelectPlainWord,
}: InteractiveSentenceProps) {
  const segments = useMemo(() => segmentSentenceWithVocabulary(text, verbs), [text, verbs]);

  return (
    <p className="text-[1.15rem] leading-[1.82] tracking-[-0.006em] text-[var(--ink)] break-words sm:text-[1.2rem]">
      {segments.map((seg) => {
        if (seg.type === 'separator') {
          return <span key={`sep-${seg.start}`}>{seg.text}</span>;
        }

        const isActive =
          activeSelection !== null &&
          activeSelection.sentenceId === sentenceId &&
          activeSelection.start === seg.start &&
          activeSelection.end === seg.end;

        if (seg.type === 'match') {
          const saved = isSavedTerm ? isSavedTerm(seg.verb.verbo) : false;
          const parts: { key: string; text: string; isWord: boolean }[] = [];
          let cursor = seg.start;
          for (const w of seg.words) {
            if (w.start > cursor) {
              parts.push({
                key: `ms-${cursor}`,
                text: text.slice(cursor, w.start),
                isWord: false,
              });
            }
            parts.push({
              key: `mw-${w.wordIndex}`,
              text: w.text,
              isWord: true,
            });
            cursor = w.end;
          }
          if (cursor < seg.end) {
            parts.push({
              key: `ms-end-${cursor}`,
              text: text.slice(cursor, seg.end),
              isWord: false,
            });
          }

          return (
            <button
              key={`m-${seg.start}-${seg.end}`}
              type="button"
              data-active={isActive ? 'true' : 'false'}
              data-saved={saved ? 'true' : 'false'}
              data-vocab-id={seg.verb.id}
              onClick={(e) => onSelectVerb(seg, e.currentTarget)}
              aria-label={
                saved
                  ? `Consultar expresión "${seg.verb.verbo}" (guardada en difíciles)`
                  : `Consultar expresión "${seg.verb.verbo}"`
              }
              className={`${saved ? 'saved-word-token' : 'vocab-match-token'} text-left font-normal`}
            >
              {parts.map((part) =>
                part.isWord ? (
                  <span key={part.key} data-expr-word="true">
                    {part.text}
                  </span>
                ) : (
                  <span key={part.key}>{part.text}</span>
                )
              )}
            </button>
          );
        }

        const plainSaved = isSavedTerm ? isSavedTerm(seg.text) : false;
        return (
          <button
            key={`w-${seg.start}-${seg.end}`}
            type="button"
            data-active={isActive ? 'true' : 'false'}
            data-saved={plainSaved ? 'true' : 'false'}
            onClick={(e) => onSelectPlainWord(seg, e.currentTarget)}
            aria-label={
              plainSaved
                ? `Consultar palabra "${seg.text}" (guardada en difíciles)`
                : `Consultar palabra "${seg.text}"`
            }
            className={`${plainSaved ? 'saved-word-token' : 'plain-word-token'} text-left font-normal`}
          >
            {seg.text}
          </button>
        );
      })}
    </p>
  );
}
