import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type EditorialButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'subtle'
  | 'destructive'
  | 'destructive-solid';

export type EditorialButtonSize = 'xs' | 'sm' | 'md' | 'icon' | 'icon-sm';

interface EditorialButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: EditorialButtonVariant;
  size?: EditorialButtonSize;
}

const VARIANT_CLASSES: Record<EditorialButtonVariant, string> = {
  primary: 'studio-pill-primary',
  secondary: 'studio-pill-secondary',
  subtle: 'studio-pill-subtle',
  ghost: 'studio-pill-ghost',
  destructive: 'studio-pill-destructive',
  'destructive-solid': 'studio-pill-destructive-solid',
};

const SIZE_CLASSES: Record<EditorialButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1',
  sm: 'h-8 px-3.5 text-xs gap-1.5',
  md: 'h-9 px-4 text-[13.5px] gap-2',
  icon: 'h-8 w-8 p-0',
  'icon-sm': 'h-7 w-7 p-0',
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
        className={`studio-pill-btn inline-flex items-center justify-center whitespace-nowrap rounded-full border font-medium disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
        {...props}
      />
    );
  }
);
