// Textos do painel de filtros: à parte, para irem só no arquivo do painel (carregado ao abrir).
export const textosPainel = {
  ver: (total: number) => (total === 1 ? 'Ver 1 imóvel' : `Ver ${total} imóveis`),
  finalidade: 'Finalidade',
  todas: 'Todas',
  tipo: 'Tipo',
  cidade: 'Cidade',
  bairro: 'Bairro',
  precoMin: 'Preço mínimo (R$)',
  precoMax: 'Preço máximo (R$)',
  quartos: 'Quartos',
  vagas: 'Vagas',
  qualquer: 'Qualquer',
  area: 'Área mínima (m²)',
  ordem: 'Ordenar',
} as const;
