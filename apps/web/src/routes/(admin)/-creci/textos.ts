// Textos da fila do CRECI, juntos para revisão (PRD §19.6, item 6).
import type { OrgType } from '@imobiliary/shared/contracts';

import { titulos } from '../../(painel)/-titulos';

export const textosDaFila = {
  marca: 'Imobiliary Admin',
  sair: 'Sair',
  titulo: titulos.filaDoCreci,
  carregando: 'Carregando',
  naFila: (total: number) => `${total} na fila`,
  prazoEstourado: 'Há CRECI esperando há mais de 1 dia útil',
  atrasado: 'Atrasado',
  vazia: 'Fila vazia',
  semNada: 'Nada nesta página',
  voltarAoInicio: 'Ir para o início da fila',
  atualizar: 'Atualizar',
  creci: 'CRECI',
  conta: 'Conta',
  tipos: { autonomo: 'Autônomo', imobiliaria: 'Imobiliária' } satisfies Record<OrgType, string>,
  enviado: 'Enviado',
  buscar: (uf: string) => `Buscar no CRECI-${uf}`,
  novaAba: ' (abre em nova aba)',
  aprovar: 'Aprovar',
  recusar: 'Recusar',
  aprovarTitulo: 'Aprovar CRECI',
  recusarTitulo: 'Recusar CRECI',
  motivo: 'Motivo',
  semMotivo: 'Escreva o motivo',
  motivoLongo: 'Use até 500 caracteres',
  aguarde: 'Aguarde…',
  aprovado: (nome: string) => `${nome}: CRECI aprovado`,
  recusado: (nome: string) => `${nome}: CRECI recusado`,
  anterior: 'Anterior',
  proxima: 'Próxima',
  pagina: (atual: number, total: number) => `${atual} de ${total}`,
  paginas: 'Páginas',
};
