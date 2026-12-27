import type { ReactNode } from 'react';

export type MetaPillTone = 'neutral' | 'olive' | 'attention';

interface MetaPillProps {
  tone?: MetaPillTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<MetaPillTone, string> = {
  neutral: 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]',
  olive: 'bg-[var(--olive-soft)] text-[var(--olive)]',
  attention: 'bg-[var(--attention-soft)] text-[var(--attention-ink)]',
};

export function MetaPill({ tone = 'neutral', children, className = '' }: MetaPillProps) {
  return (
    <span
      className={`inline-flex items-center rounded-[4px] px-2 py-0.5 text-[11.5px] font-medium tracking-[0.01em] ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
