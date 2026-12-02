import { Dialog } from 'radix-ui';
import { useRef, type ComponentProps, type ReactNode } from 'react';
import { xIcon } from '../icons';
import { Icon, type IconGlyph } from './Icon';

const cx = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ');

export type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: IconGlyph;
  /** Nome acessível; o botão não tem texto visível. */
  label: string;
};

/** Botão redondo só com ícone (fechar, setas, zoom). Alvo de toque de 44 px. */
export function IconButton({ icon, label, type = 'button', className, ...props }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} className={cx('ui-icon-button', className)} {...props}>
      <Icon icon={icon} />
    </button>
  );
}

/** Painel branco que flutua sobre o mapa. Quem usa decide a posição. */
export function FloatingPanel({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cx('ui-panel', className)} {...props} />;
}

/**
 * Devolve o foco a quem abriu o diálogo. O Radix só faz isso sozinho com `Dialog.Trigger`;
 * aqui a abertura é controlada por estado, então guardamos o elemento em foco na abertura.
 */
export function useFocusReturn() {
  const opener = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      if (opener.current instanceof HTMLElement) opener.current.focus();
    },
  };
}

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Título grande, sem subtítulo. Também é o nome acessível. */
  title: string;
  children: ReactNode;
};

function Header({ title }: { title: string }) {
  return (
    <header className="ui-surface-header">
      <Dialog.Title className="ui-surface-title">{title}</Dialog.Title>
      <Dialog.Close asChild>
        <IconButton icon={xIcon} label="Fechar" />
      </Dialog.Close>
    </header>
  );
}

/** Diálogo central; no celular ocupa a tela inteira. Prende o foco e o devolve ao fechar. */
export function Modal({ open, onOpenChange, title, children }: DialogProps) {
  const focusReturn = useFocusReturn();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="ui-overlay" />
        <Dialog.Content className="ui-modal" aria-describedby={undefined} {...focusReturn}>
          <Header title={title} />
          <div className="ui-surface-body" tabIndex={0}>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export type SideDrawerProps = DialogProps & {
  /**
   * `true` (padrão): escurece o fundo e prende o foco.
   * `false`: o mapa ao lado continua utilizável; Esc e o botão fecham.
   */
  modal?: boolean;
};

/** Gaveta lateral direita de 460 px (ficha do imóvel no desktop). */
export function SideDrawer({ open, onOpenChange, title, children, modal = true }: SideDrawerProps) {
  const focusReturn = useFocusReturn();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <Dialog.Portal>
        {modal && <Dialog.Overlay className="ui-overlay" />}
        <Dialog.Content
          className="ui-drawer"
          aria-describedby={undefined}
          {...focusReturn}
          onInteractOutside={modal ? undefined : (event) => event.preventDefault()}
        >
          <Header title={title} />
          <div className="ui-surface-body" tabIndex={0}>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
