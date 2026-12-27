import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <section
      className="mx-auto my-10 max-w-lg rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-10 text-center"
      aria-live="polite"
    >
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-[6px] bg-[var(--bg-subtle)] text-[var(--accent)]">
        {icon}
      </div>
      <h2 className="font-serif-editorial text-[1.25rem] font-semibold text-[var(--ink)]">
        {title}
      </h2>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-[var(--ink-muted)]">{description}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </section>
  );
}
