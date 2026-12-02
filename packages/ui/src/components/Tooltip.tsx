import { Tooltip as RadixTooltip } from 'radix-ui';
import type { ReactElement } from 'react';

export type TooltipProps = {
  /** Texto curto. Não substitui o nome acessível do gatilho. */
  label: string;
  /** Um elemento focável (botão, link). */
  children: ReactElement;
  defaultOpen?: boolean;
};

/** Dica ao passar o mouse ou focar; Esc fecha. */
export function Tooltip({ label, children, defaultOpen }: TooltipProps) {
  return (
    <RadixTooltip.Provider delayDuration={300}>
      <RadixTooltip.Root defaultOpen={defaultOpen}>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content className="ui-tooltip" sideOffset={6} collisionPadding={8}>
            {label}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
