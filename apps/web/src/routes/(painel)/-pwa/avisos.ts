// Inscrição do navegador para os avisos (RF-52). O servidor é quem sabe de quem é a inscrição.
import { isApiFailure } from '../../../api-error';
import {
  notificationsSubscribePush,
  notificationsUnsubscribePush,
} from '../../../server/notifications/functions';

export type EstadoDosAvisos = 'sem_suporte' | 'bloqueado' | 'inativo' | 'ativo';

const suportado = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const gerenciador = async () => (await navigator.serviceWorker.ready).pushManager;

const deOutraConta = (falha: unknown) => isApiFailure(falha) && falha.body.code === 'conflito';

function salvar(inscricao: PushSubscription) {
  const { endpoint = '', keys = {} } = inscricao.toJSON();
  const chaves = { p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' };
  return notificationsSubscribePush({ data: { endpoint, chaves } });
}

async function conferir(): Promise<EstadoDosAvisos> {
  if (!suportado()) return 'sem_suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  const inscricao = await (await gerenciador()).getSubscription();
  if (!inscricao || Notification.permission !== 'granted') return 'inativo';
  try {
    await salvar(inscricao);
    return 'ativo';
  } catch (falha) {
    if (!deOutraConta(falha)) throw falha;
    // Quem entrou agora não pode deixar o aparelho recebendo os avisos de outra pessoa.
    await inscricao.unsubscribe();
    return 'inativo';
  }
}

let conferindo: Promise<EstadoDosAvisos> | null = null;
/** Confirma com o servidor a inscrição que o navegador já tem. */
export const sincronizarAvisos = () =>
  (conferindo ??= conferir().finally(() => (conferindo = null)));

/** Chame direto do toque: o iOS só pede a permissão assim. */
export async function ativarAvisos(chavePublica: string): Promise<EstadoDosAvisos> {
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') return permissao === 'denied' ? 'bloqueado' : 'inativo';
  const push = await gerenciador();
  const assinar = () =>
    push.subscribe({ userVisibleOnly: true, applicationServerKey: chavePublica });
  // Uma inscrição antiga pode ser de outra chave: começa do zero.
  await (await push.getSubscription())?.unsubscribe();
  const inscricao = await assinar();
  try {
    await salvar(inscricao);
  } catch (falha) {
    await inscricao.unsubscribe();
    if (!deOutraConta(falha)) throw falha;
    await salvar(await assinar());
  }
  return 'ativo';
}

async function cancelar(inscricao: PushSubscription): Promise<EstadoDosAvisos> {
  const { endpoint } = inscricao;
  // Primeiro no aparelho: vale na hora, mesmo sem rede, e o serviço de push passa a recusar.
  await inscricao.unsubscribe();
  // Se a rede falhar, o envio seguinte volta como `expirada` e a linha é apagada.
  await notificationsUnsubscribePush({ data: { endpoint } }).catch(() => undefined);
  return 'inativo';
}

export async function desativarAvisos(): Promise<EstadoDosAvisos> {
  const inscricao = await (await gerenciador()).getSubscription();
  return inscricao ? cancelar(inscricao) : 'inativo';
}

async function desligarSeHouver() {
  if (!suportado()) return;
  const registro = await navigator.serviceWorker.getRegistration();
  const inscricao = await registro?.pushManager.getSubscription();
  if (inscricao) await cancelar(inscricao);
}

/** Antes de sair da conta. Nunca impede a saída: com falha ou demora, ela segue. */
export async function desligarAvisosAoSair() {
  await Promise.race([
    desligarSeHouver().catch(() => undefined),
    new Promise((ok) => setTimeout(ok, 3000)),
  ]);
}
