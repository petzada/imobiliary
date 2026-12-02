// Eventos de uso da vitrine no navegador (E07-10, D28, RNF-72). Entra no pacote do visitante:
// só o tipo do contrato (sem zod), sem dependências, cookie, armazenamento ou identificador.
import type { UsageEventType } from '@imobiliary/shared/contracts';

/** Dispare e esqueça: o `sendBeacon` não atrasa a tela e sobrevive à troca de página. */
export function sendUsageEvent(tipo: UsageEventType, listingId?: string): void {
  navigator.sendBeacon('/api/v1/events', JSON.stringify({ tipo, listingId, host: location.host }));
}

let viewed = false;

/** Uma visita por carregamento da página: voltar ao mapa sem recarregar não conta outra. */
export function trackVitrineView(): void {
  if (viewed) return;
  viewed = true;
  sendUsageEvent('vitrine_view');
}
