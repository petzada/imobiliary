// Busca pública de corretores do CRECI de cada UF (RF-90). Só o link: quem consulta é a pessoa,
// sem raspagem (E16-01, "não fazer"). Endereços conferidos nos sites dos conselhos em 02/12/2026;
// AP, MT, PI, RR e TO direto na página de busca do Conselho.NET.
import type { Uf } from '@imobiliary/shared/contracts';

const conselhoNet = (uf: string) =>
  `https://www.creci${uf}.conselho.net.br/form_pesquisa_cadastro_geral_site.php`;

export const BUSCA_DO_CRECI: Record<Uf, string> = {
  AC: 'https://www.creciac.gov.br/pesquisa-de-credenciados',
  AL: 'https://creci-al.gov.br/novo/consultar-corretor',
  AM: conselhoNet('am'),
  AP: conselhoNet('ap'),
  BA: conselhoNet('ba'),
  CE: conselhoNet('ce'),
  DF: 'https://app.crecidf.gov.br/consultacorretor',
  ES: 'https://area-restrita.crecies.gov.br/pesquisa-de-corretor-imobiliaria',
  GO: conselhoNet('go'),
  MA: 'https://www.crecima.gov.br/2025/10/14/buscar-por-corretor/',
  MG: 'https://crecimg.spiderware.com.br/spw/consultacadastral/TelaConsultaPublicaCompleta.aspx',
  MS: conselhoNet('ms'),
  MT: conselhoNet('mt'),
  PA: conselhoNet('pa'),
  PB: 'https://creci-pb.gov.br/canal-do-corretor/pesquisa-de-corretores-credenciados/',
  PE: conselhoNet('pe'),
  PI: conselhoNet('pi'),
  PR: 'https://www.crecipr.gov.br/pesquisa-credenciados',
  RJ: conselhoNet('rj'),
  RN: conselhoNet('rn'),
  RO: 'https://creciro.gov.br/busca-por-corretor/',
  RR: conselhoNet('rr'),
  RS: 'https://www.creci-rs.gov.br/siteNovo/pesquisaInscrito.php',
  SC: conselhoNet('sc'),
  SE: conselhoNet('se'),
  SP: 'https://www.crecisp.gov.br/cidadao/buscaporcorretores',
  TO: conselhoNet('to'),
};
