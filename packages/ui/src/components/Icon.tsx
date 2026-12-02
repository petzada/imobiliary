import type { LucideIcon } from 'lucide-react';

/** Um ícone do conjunto do produto: os exports de `../icons`. */
export type IconGlyph = LucideIcon;

export const ICON_SIZES = { sm: 16, md: 20, lg: 24 } as const;
/** Traço único em todos os tamanhos. */
export const ICON_STROKE = 1.75;

export type IconProps = {
  icon: IconGlyph;
  size?: keyof typeof ICON_SIZES;
  /** Só quando o ícone é a única informação. Ao lado de texto, deixe sem: fica decorativo. */
  label?: string;
  className?: string;
};

/** Herda a cor do texto (`currentColor`). */
export function Icon({ icon: Glyph, size = 'md', label, className }: IconProps) {
  return (
    <Glyph
      className={['ui-icon', className].filter(Boolean).join(' ')}
      size={ICON_SIZES[size]}
      strokeWidth={ICON_STROKE}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label, 'aria-hidden': undefined } : {})}
    />
  );
}
