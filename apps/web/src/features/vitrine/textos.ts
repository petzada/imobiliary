// Textos da vitrine num lugar só, para revisão (PRD §19.6 item 6): curtos e sem subtítulos.
export const textos = {
  exemplo: 'Exemplo',
  responsavel: 'Responsável',
  imoveis: 'Imóveis',
  contagem: (total: number) => (total === 1 ? '1 imóvel' : `${total} imóveis`),
  semFoto: 'Sem foto',
  // Só os estados que a vitrine mostra (o rótulo completo, com rascunho e pausado, é do painel).
  selo: { reservado: 'Reservado', vendido: 'Vendido', alugado: 'Alugado' },
  quartos: (n: number) => (n === 1 ? '1 quarto' : `${n} quartos`),
  vagas: (n: number) => (n === 1 ? '1 vaga' : `${n} vagas`),
  semImoveis: 'Nenhum imóvel publicado',
  carregando: 'Carregando',
  gaveta: { ampliar: 'Ampliar painel', reduzir: 'Reduzir painel' },
  finalidade: { venda: 'Venda', locacao: 'Locação' },
  filtros: {
    titulo: 'Filtros',
    nenhum: 'Nenhum imóvel com esses filtros',
    limpar: 'Limpar filtros',
  },
  erro: 'Não foi possível carregar',
  tentar: 'Tentar de novo',
  mapa: {
    grupo: 'Mapa',
    plano: '2D',
    enquadrar: 'Ver todos os imóveis',
    semSuporte: 'O mapa não é suportado neste aparelho',
    indisponivel: 'Mapa indisponível no momento',
  },
  // Fontes do mapa (PRD §16): visíveis mesmo antes de o mapa carregar.
  atribuicao: '© OpenStreetMap · Overture Maps · ANADEM/Copernicus',
} as const;
