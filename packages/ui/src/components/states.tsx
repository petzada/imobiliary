import { useSyncExternalStore } from 'react';
import { alertIcon, lockIcon, searchXIcon, wifiOffIcon } from '../icons';
import { Button } from './Button';
import { Icon, type IconGlyph } from './Icon';

/**
 * Estados de tela (E03-04): vazio, erro, sem permissão e offline.
 * Regra de texto (PRD §8.1, item 5): um título grande e, no máximo, uma ação.
 * Por isso não existe campo de subtítulo nem de descrição.
 */
export type StateAction = { label: string; onClick: () => void };

export type StateProps = {
  /** Frase curta e concreta, como "Nenhum imóvel com esses filtros". */
  title: string;
  action?: StateAction;
  /** `page`: a tela inteira. `panel` (padrão): dentro de lista, gaveta ou card. */
  size?: 'page' | 'panel';
  /** Nível do título na hierarquia da tela. Padrão: 2. */
  headingLevel?: 1 | 2 | 3;
};

type BaseProps = StateProps & { icon: IconGlyph; kind: string; role?: 'alert' };

function State({ icon, kind, role, title, action, size = 'panel', headingLevel = 2 }: BaseProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="ui-state" data-kind={kind} data-size={size} role={role}>
      <Icon icon={icon} size="lg" className="ui-state-icon" />
      <Heading className="ui-state-title">{title}</Heading>
      {action && <Button onClick={action.onClick}>{action.label}</Button>}
    </div>
  );
}

/** Lista ou busca sem resultado. A ação costuma desfazer o que esvaziou ("Limpar filtros"). */
export function EmptyState({ icon = searchXIcon, ...props }: StateProps & { icon?: IconGlyph }) {
  return <State kind="empty" icon={icon} {...props} />;
}

export type ErrorStateProps = Omit<StateProps, 'title' | 'action'> & {
  title?: string;
  /** Sem `onRetry` o botão não aparece (erro que tentar de novo não resolve). */
  onRetry?: () => void;
};

/** Falha ao carregar. Anunciado na hora por leitores de tela. */
export function ErrorState({
  title = 'Não foi possível carregar',
  onRetry,
  ...props
}: ErrorStateProps) {
  return (
    <State
      kind="error"
      icon={alertIcon}
      role="alert"
      title={title}
      action={onRetry && { label: 'Tentar de novo', onClick: onRetry }}
      {...props}
    />
  );
}

/** A pessoa está logada, mas a conta não pode ver a tela. */
export function NoPermission({
  title = 'Você não tem acesso a esta página',
  ...props
}: Omit<StateProps, 'title'> & { title?: string }) {
  return <State kind="no-permission" icon={lockIcon} title={title} {...props} />;
}

function subscribeToConnection(notify: () => void) {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
}

/** `true` enquanto o navegador está sem rede. */
export function useOffline(): boolean {
  return useSyncExternalStore(
    subscribeToConnection,
    () => !navigator.onLine,
    () => false,
  );
}

export type OfflineBannerProps = {
  /** Força o estado; sem isso, acompanha a rede do navegador. */
  offline?: boolean;
  message?: string;
};

/** Aviso fixo no topo enquanto não há rede. Use uma vez, na raiz do app. */
export function OfflineBanner({ offline, message = 'Sem conexão' }: OfflineBannerProps) {
  const detected = useOffline();
  const show = offline ?? detected;
  // A região fica sempre no DOM para o leitor de tela anunciar quando o texto aparece.
  return (
    <div className="ui-offline-region" role="status">
      {show && (
        <p className="ui-offline">
          <Icon icon={wifiOffIcon} size="sm" />
          {message}
        </p>
      )}
    </div>
  );
}

export type TruncateProps = {
  children: string;
  /** Linhas visíveis antes das reticências. */
  lines?: 1 | 2 | 3;
};

/**
 * Corta nomes e endereços longos com reticências; o texto inteiro fica no `title`.
 * Só em listas e cards: na ficha o texto aparece inteiro, quebrando linha.
 */
export function Truncate({ children, lines = 1 }: TruncateProps) {
  return (
    <span className="ui-truncate" data-lines={lines} title={children}>
      {children}
    </span>
  );
}
