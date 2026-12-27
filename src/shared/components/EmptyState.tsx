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
      className="mx-auto my-14 max-w-md px-4 py-8 text-center"
      aria-live="polite"
    >
      <div className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--olive)]">
        {icon}
      </div>
      <h2 className="font-serif-editorial text-[1.5rem] font-medium leading-snug text-[var(--ink)]">
        {title}
      </h2>
      <p className="mt-3 text-[0.95rem] leading-relaxed text-[var(--ink-secondary)]">
        {description}
      </p>
      {action ? <div className="mt-7 flex justify-center">{action}</div> : null}
    </section>
  );
}
