import { Toggle } from 'radix-ui';
import type { ReactNode } from 'react';

export type ChipProps = {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
};

/** Filtro liga/desliga em pílula (`aria-pressed`). */
export function Chip({ children, ...props }: ChipProps) {
  return (
    <Toggle.Root className="ui-chip" {...props}>
      {children}
    </Toggle.Root>
  );
}
