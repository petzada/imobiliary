import type { ComponentProps } from 'react';

export type ButtonProps = ComponentProps<'button'> & {
  /** `primary`: a única ação principal da tela (azul). `ghost`: pílula discreta. */
  variant?: 'primary' | 'secondary' | 'ghost';
};

export function Button({
  variant = 'secondary',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-variant={variant}
      className={['ui-button', className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}
