// Textos da lista de imóveis (PRD §19.6, item 6): curtos, sem subtítulos.
import type { ListingStatus } from '@imobiliary/shared/contracts';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const textos = {
  titulo: 'Imóveis',
  novo: 'Novo imóvel',
  filtros: 'Filtros',
  finalidade: 'Finalidade',
  cidade: 'Cidade',
  todas: 'Todas',
  venda: 'Venda',
  locacao: 'Locação',
  fila: 'Sem localização',
  lixeira: 'Lixeira',
  limparFiltros: 'Limpar filtros',

  colunaCapa: 'Capa',
  colunaImovel: 'Imóvel',
  colunaStatus: 'Status',
  colunaPreco: 'Preço',
  colunaAtualizado: 'Atualizado',
  colunaSaiEm: 'Sai em',
  dias: (n: number) => plural(n, 'dia', 'dias'),
  colunaLeads: 'Leads 30 dias',
  colunaAcoes: 'Ações',
  semTitulo: 'Sem título',
  semPreco: 'Sem preço',
  atualizado: 'Atualizado',
  palavraLeads: (n: number) => (n === 1 ? 'lead' : 'leads'),
  selecionarTodos: 'Selecionar todos',
  selecionar: (nome: string) => `Selecionar ${nome}`,
  acoesDe: (nome: string) => `Ações de ${nome}`,

  editar: 'Editar',
  duplicar: 'Duplicar',
  pausar: 'Pausar',
  reativar: 'Reativar',
  vendido: 'Marcar vendido',
  alugado: 'Marcar alugado',
  vendidoOuAlugado: 'Vendido ou alugado',
  excluir: 'Excluir',
  confirmar: 'Confirmar disponibilidade',
  confirmada: 'Disponibilidade confirmada',
  confirmarCurto: 'Confirmar',
  disponibilidade: 'disponibilidade',
  restaurar: 'Restaurar',
  desfazer: 'Desfazer',
  limparSelecao: 'Limpar',
  lote: 'Ações em lote',
  selecionados: (n: number) => plural(n, 'selecionado', 'selecionados'),

  copiaCriada: 'Cópia criada em rascunho',
  naLixeira: (n: number) => plural(n, 'imóvel na lixeira', 'imóveis na lixeira'),
  restaurados: (n: number) => plural(n, 'imóvel restaurado', 'imóveis restaurados'),
  mudados: (n: number, status: ListingStatus) =>
    `${plural(n, 'imóvel', 'imóveis')}: ${ROTULO_FEITO[status]}`,
  encerrados: (n: number) => `${plural(n, 'imóvel', 'imóveis')}: vendido ou alugado`,
  desfeito: 'Exclusão desfeita',
  nadaAMudar: 'Nada a mudar na seleção',

  vazio: 'Nenhum imóvel cadastrado',
  vazioFiltrado: 'Nenhum imóvel com esses filtros',
  lixeiraVazia: 'Lixeira vazia',
  carregando: 'Carregando imóveis',
  mostrando: (itens: number, total: number) => `${itens} de ${total}`,
  paginas: 'Páginas',
  anterior: 'Anterior',
  proxima: 'Próxima',
} as const;

const ROTULO_FEITO: Record<ListingStatus, string> = {
  rascunho: 'rascunho',
  publicado: 'no ar',
  pausado: 'pausado',
  reservado: 'reservado',
  vendido: 'vendido',
  alugado: 'alugado',
};

/** Destinos que o cadastro em etapas (E10-03) atende. */
export const ROTA_NOVO = '/imoveis/novo';
export const rotaDoImovel = (id: string) => `/imoveis/${encodeURIComponent(id)}`;
