// Fila de validação do CRECI (E16-01, RF-90, D24). Sem APIs do Worker: os testes rodam este mesmo
// código. Quem chama já conferiu o admin com 2FA (`comoPlataforma`); `db` é o login
// `imobiliary_admin`, e cada acesso fica em `audit_log`.
import { creciAtrasado, filaDoCreci, withAdmin, type Database } from '@imobiliary/db';
import { Creci, parseInput, type FnOutput, type FnParsed } from '@imobiliary/shared/contracts';

import { comoPlataforma, type Ambiente } from '../org/acesso';
import { decidirCreci, type PublicarAviso } from '../org/creci';
import { BUSCA_DO_CRECI } from './busca-creci';

export interface AcessoDoAdmin {
  adminId: string;
  ipHash?: string;
}

export async function listarFilaDoCreci(
  db: Database,
  { adminId, ipHash }: AcessoDoAdmin,
  { pagina, porPagina }: FnParsed<'admin.creciQueue'>,
  agora = new Date(),
): Promise<FnOutput<'admin.creciQueue'>> {
  const fila = await withAdmin(db, { adminId, ipHash, action: 'creci.fila' }, filaDoCreci);
  return {
    itens: fila.slice((pagina - 1) * porPagina, pagina * porPagina).map((item) => ({
      ...item,
      solicitadoEm: item.solicitadoEm.toISOString(),
      atrasado: creciAtrasado(item.solicitadoEm, agora),
      // Há uma entrada por UF do contrato (teste).
      buscaUrl: BUSCA_DO_CRECI[item.creci.uf]!,
    })),
    total: fila.length,
    pagina,
    porPagina,
  };
}

/** A decisão como a tela manda: a do contrato e o CRECI que a pessoa analisou. */
export interface DecisaoDaTela {
  decisao: FnParsed<'admin.creciDecide'>;
  visto: Creci;
}

export interface RecursosDaDecisao {
  /** Abre o banco do admin só depois de conferida a sessão. */
  comBanco: <T>(usar: (db: Database) => Promise<T>) => Promise<T>;
  publicar: PublicarAviso;
  ipHash?: string;
}

/**
 * `admin.creciDecide` com a conferência que o contrato não carrega: se o CRECI mudou durante a
 * análise, nada é gravado (`conflito`).
 */
export function decidirCreciVisto(
  ambiente: Ambiente,
  { comBanco, publicar, ipHash }: RecursosDaDecisao,
  { decisao, visto }: DecisaoDaTela,
) {
  return comoPlataforma(ambiente, 'admin.creciDecide', decisao, ({ userId }, entrada) => {
    const conferido = parseInput(Creci, visto);
    return comBanco((db) =>
      decidirCreci({ db, publicar }, { adminId: userId, ipHash, visto: conferido }, entrada),
    );
  });
}
