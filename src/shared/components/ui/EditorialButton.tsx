import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type EditorialButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'subtle'
  | 'destructive'
  | 'destructive-solid';

export type EditorialButtonSize = 'sm' | 'md';

interface EditorialButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: EditorialButtonVariant;
  size?: EditorialButtonSize;
}

const VARIANT_CLASSES: Record<EditorialButtonVariant, string> = {
  primary:
    'border border-transparent bg-[var(--olive)] text-white hover:bg-[var(--olive-hover)] active:bg-[#2f4535]',
  secondary:
    'border border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--ink)] hover:border-[#c3bcb0] hover:bg-[var(--bg-hover)] active:bg-[var(--bg-subtle)]',
  subtle:
    'border border-[var(--olive-border)] bg-[var(--olive-soft)] text-[var(--olive)] hover:bg-[var(--olive-soft-strong)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)] active:bg-[#e5e1d7]',
  destructive:
    'border border-transparent bg-transparent text-[var(--ink-muted)] hover:bg-[var(--attention-soft)] hover:text-[var(--attention-ink)]',
  'destructive-solid':
    'border border-transparent bg-[var(--attention-ink)] text-white hover:bg-[var(--attention-hover)]',
};

const SIZE_CLASSES: Record<EditorialButtonSize, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-[13.5px] gap-2',
};

export const EditorialButton = forwardRef<HTMLButtonElement, EditorialButtonProps>(
  function EditorialButton(
    { variant = 'secondary', size = 'md', className = '', type = 'button', ...props },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center whitespace-nowrap rounded-[6px] font-medium disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
        {...props}
      />
    );
  }
);
