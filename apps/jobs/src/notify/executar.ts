// Um aviso de `notify.send`, do banco aos canais. Os canais de cada pessoa saem ao mesmo tempo
// (RF-52: até 1 minuto); WhatsApp que não entrega faz sair e-mail e notificação. Cada envio tem a
// própria linha, tentativas e espera: a mensagem volta à fila só pelo que faltou.
import { type Database, pushSubscription, withJob } from '@imobiliary/db';
import { log } from '@imobiliary/observability';
import type { QueueMessage } from '@imobiliary/shared/contracts';
import {
  type Canal,
  canaisDeReserva,
  comoFalha,
  type Entrega,
  FalhaDeEnvio,
  type Mensagem,
  type NotificationChannel,
  planejarCanais,
  redigir,
} from '@imobiliary/shared/notify';
import { inArray } from 'drizzle-orm';
import { type Destinatario, type Pedido, reunir } from './dados';
import {
  concluir,
  esperaEmSegundos,
  idDoAviso,
  type Linha,
  MAX_TENTATIVAS,
  reservar,
  type Resultado,
} from './registro';
import { liberarWhatsapp, type Limites } from './whatsapp';

export type MensagemDeAviso = Extract<QueueMessage, { tipo: 'notify.send' }>;

/** Canal ausente: o ambiente não o tem configurado. */
export type Canais = { [C in Canal]?: NotificationChannel<C> | undefined };

export interface Dependencias {
  /** Login do papel `imobiliary_jobs`. */
  db: Database;
  canais: Canais;
  /** Origem do domínio raiz, para os links. */
  painel: string;
  /** Do WhatsApp; padrão em `whatsapp.ts`. */
  limites?: Limites;
  agora?: () => Date;
}

export interface Falha {
  canal: Canal;
  codigo: string;
  /** Não haverá nova tentativa. */
  definitiva: boolean;
}

export interface Desfecho {
  enviados: number;
  falhas: Falha[];
  /** A mensagem deve voltar à fila depois destes segundos. */
  repetirEm?: number;
}

type Saida = Resultado['estado'] | 'esperar';

interface Envio {
  deps: Dependencias;
  mensagem: MensagemDeAviso;
  pedido: Pedido;
  destinatario: Destinatario;
  desfecho: Desfecho;
}

const adiar = (desfecho: Desfecho, segundos: number) => {
  desfecho.repetirEm = Math.min(desfecho.repetirEm ?? segundos, segundos);
};

/** Aparelhos da mesma pessoa: basta um receber. Inscrição cancelada é apagada. */
async function paraAparelhos(
  { deps, pedido, destinatario }: Envio,
  canal: NotificationChannel<'push'>,
  mensagem: Mensagem,
): Promise<Entrega> {
  const respostas = await Promise.allSettled(
    destinatario.aparelhos.map(async ({ id, endpoint, chaves }) => ({
      id,
      entrega: await canal.enviar({ inscricao: { endpoint, chaves } }, mensagem),
    })),
  );
  const entregues = respostas.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const mortos = entregues
    .filter((r) => r.entrega.resultado === 'destino_expirado')
    .map((r) => r.id);
  if (mortos.length > 0 && pedido.escopo !== 'global') {
    await withJob(deps.db, pedido.escopo, (tx) =>
      tx.delete(pushSubscription).where(inArray(pushSubscription.id, mortos)),
    );
  }
  if (entregues.length > mortos.length) return { resultado: 'enviado' };
  const falhas = respostas.flatMap((r) => (r.status === 'rejected' ? [comoFalha(r.reason)] : []));
  throw falhas.find((f) => f.temporaria) ?? falhas[0] ?? new FalhaDeEnvio('sem_aparelho', false);
}

async function entregar(envio: Envio, canal: Canal, mensagem: Mensagem): Promise<Entrega> {
  const { canais } = envio.deps;
  const { destinatario } = envio;
  const semCanal = () => {
    // Sem WhatsApp configurado não adianta esperar; o e-mail pode ganhar a chave a tempo.
    throw new FalhaDeEnvio('sem_configuracao', canal !== 'whatsapp');
  };
  switch (canal) {
    case 'whatsapp': {
      if (!canais.whatsapp) return semCanal();
      const { db, limites, agora = () => new Date() } = envio.deps;
      await liberarWhatsapp(db, destinatario.userId!, agora(), limites);
      return canais.whatsapp.enviar({ telefone: destinatario.telefone! }, mensagem);
    }
    case 'email':
      return canais.email?.enviar({ email: destinatario.email! }, mensagem) ?? semCanal();
    case 'push':
      return canais.push ? paraAparelhos(envio, canais.push, mensagem) : semCanal();
  }
}

async function porCanal(envio: Envio, canal: Canal): Promise<Saida> {
  const { deps, mensagem, pedido, destinatario, desfecho } = envio;
  const { aviso } = mensagem.dados;
  const agora = deps.agora ?? (() => new Date());
  const id = idDoAviso(mensagem.id, destinatario.chave, canal);
  const linha: Linha = {
    id,
    orgId: pedido.escopo === 'global' ? null : pedido.escopo.orgId,
    userId: destinatario.userId,
    leadId: pedido.leadId,
    canal,
    tipo: aviso.modelo,
    evento: mensagem.id,
  };
  const posse = await reservar(deps.db, pedido.escopo, linha, agora());
  if (posse.estado === 'esperar') {
    adiar(desfecho, posse.segundos);
    return 'esperar';
  }
  if (posse.estado !== 'enviar') return posse.estado;

  const { tentativa } = posse;
  let resultado: Resultado;
  try {
    const texto = redigir(id, aviso, destinatario.publico, destinatario.dados, deps.painel);
    const entrega = await entregar(envio, canal, texto);
    resultado =
      entrega.resultado === 'enviado'
        ? { estado: 'enviado', externoId: entrega.externoId }
        : { estado: 'falhou', codigo: 'destino_expirado' };
  } catch (erro) {
    const { codigo, temporaria } = comoFalha(erro);
    resultado =
      temporaria && tentativa < MAX_TENTATIVAS
        ? { estado: 'repetir', codigo, segundos: esperaEmSegundos(tentativa) }
        : { estado: 'falhou', codigo };
  }
  const fim = agora();
  await concluir(deps.db, pedido.escopo, linha, resultado, fim);

  // Nada de destinatário, texto ou endereço: só o que serve para medir e investigar.
  log.info({
    outcome: 'aviso',
    modelo: aviso.modelo,
    canal,
    estado: resultado.estado,
    ...(resultado.estado !== 'enviado' && { codigo: resultado.codigo }),
    tentativa,
    latenciaMs: fim.getTime() - Date.parse(mensagem.ocorridoEm),
    aviso: id,
  });
  if (resultado.estado === 'enviado') desfecho.enviados += 1;
  else {
    const definitiva = resultado.estado === 'falhou';
    desfecho.falhas.push({ canal, codigo: resultado.codigo, definitiva });
    if (resultado.estado === 'repetir') adiar(desfecho, resultado.segundos);
  }
  return resultado.estado;
}

async function paraPessoa(envio: Envio) {
  const { destinatario, deps } = envio;
  const alvo = {
    publico: destinatario.publico,
    preferencias: destinatario.preferencias,
    telefone: destinatario.telefone !== null,
    email: destinatario.email !== null,
    // Ambiente sem Web Push não conta como aparelho.
    aparelhos: destinatario.aparelhos.length > 0 && deps.canais.push !== undefined,
  };
  const { modelo } = envio.mensagem.dados.aviso;
  const planejados = planejarCanais(modelo, alvo);
  if (planejados.length === 0) log.info({ outcome: 'aviso-sem-canal', modelo });
  const envios = new Map(planejados.map((canal) => [canal, porCanal(envio, canal)]));
  const whatsapp = envios.get('whatsapp');
  const reservas = whatsapp
    ? whatsapp.then(async (saida) => {
        if (saida !== 'falhou' && saida !== 'repetir') return;
        const faltam = canaisDeReserva(alvo).filter((canal) => !envios.has(canal));
        await Promise.all(faltam.map((canal) => porCanal(envio, canal)));
      })
    : undefined;
  // Espera todos antes de desistir: uma falha de banco num canal não interrompe os outros.
  const fins = await Promise.allSettled([...envios.values(), reservas]);
  const quebrado = fins.find((fim) => fim.status === 'rejected');
  if (quebrado) throw quebrado.reason;
}

/** Lança só quando o banco falha: aí a fila reentrega, e o que já saiu não se repete. */
export async function processarAviso(
  deps: Dependencias,
  mensagem: MensagemDeAviso,
): Promise<Desfecho> {
  const pedido = await reunir(deps.db, mensagem.dados, deps.painel);
  const desfecho: Desfecho = { enviados: 0, falhas: [] };
  if (pedido.destinatarios.length === 0) {
    log.info({ outcome: 'aviso-sem-destino', modelo: mensagem.dados.aviso.modelo });
  }
  const fins = await Promise.allSettled(
    pedido.destinatarios.map((destinatario) =>
      paraPessoa({ deps, mensagem, pedido, destinatario, desfecho }),
    ),
  );
  const quebrado = fins.find((fim) => fim.status === 'rejected');
  if (quebrado) throw quebrado.reason;
  return desfecho;
}
