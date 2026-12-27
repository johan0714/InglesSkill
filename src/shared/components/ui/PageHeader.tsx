import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--hairline)] pb-6">
      <div className="max-w-xl">
        <h1 className="font-serif-editorial text-[1.85rem] font-medium leading-[1.15] text-[var(--ink)] sm:text-[2rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-[var(--ink-secondary)]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
