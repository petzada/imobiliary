// As mesmas regras sobre os dados públicos, antes de qualquer tela (E18-05). Não substitui a
// validação pelos contratos (RNF-20): confere só o que a lei pede.
import type { ListingCard, ListingPublic, OrgPublic } from '../contracts';
import { distanciasSemLinhaReta } from './distancia';
import type { Regra, Violacao } from './tipos';

export function checarOrgPublica({ tipo, creci }: Pick<OrgPublic, 'tipo' | 'creci'>): Violacao[] {
  const esperado = tipo === 'imobiliaria' ? 'J' : 'F';
  return creci?.numero && creci.uf && creci.tipo === esperado
    ? []
    : [{ regra: 'creci', mensagem: `vitrine sem CRECI-${esperado}` }];
}

/** Card ou ficha como saem para o público. Com `org`, cobra o CRECI-J na ficha de imobiliária. */
export function checarImovelPublico(
  imovel: ListingCard | ListingPublic,
  org?: Pick<OrgPublic, 'tipo'>,
): Violacao[] {
  const violacoes: Violacao[] = [];
  const falha = (regra: Regra, mensagem: string) =>
    violacoes.push({ regra, mensagem: `${imovel.id}: ${mensagem}` });
  const encerrado = imovel.status === 'vendido' || imovel.status === 'alugado';
  const ficha = 'corretor' in imovel ? imovel : null;

  if (encerrado) {
    const valores = { preco: imovel.preco, condominio: ficha?.condominio, iptu: ficha?.iptuAnual };
    for (const [campo, valor] of Object.entries(valores))
      if (valor != null) falha('anuncio', `${imovel.status} com ${campo}`);
  }
  for (const [campo, texto] of Object.entries({
    titulo: imovel.titulo,
    descricao: ficha?.descricao,
  }))
    for (const distancia of distanciasSemLinhaReta(texto ?? '', { textoLivre: true }))
      falha('distancia', `${campo} cita "${distancia}" sem "linha reta"`);
  if (!ficha) return violacoes;
  if (!ficha.corretor?.creci?.numero || ficha.corretor.creci.tipo !== 'F')
    falha('creci', 'ficha sem o CRECI-F do corretor');
  const { imobiliaria } = ficha;
  if (imobiliaria && (!imobiliaria.creci?.numero || imobiliaria.creci.tipo !== 'J'))
    falha('creci', 'imobiliária sem CRECI-J');
  if (org?.tipo === 'imobiliaria' && !imobiliaria)
    falha('creci', 'ficha de imobiliária sem o CRECI-J');
  return violacoes;
}
