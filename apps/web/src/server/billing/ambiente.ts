// Cobrança a partir das variáveis do Worker. Segredos por `wrangler secret`. Faltou algo, a
// resposta é fechada: o Asaas falso só existe no modo local.
import { ApiException } from '@imobiliary/shared/contracts';

import { asaasFalso } from './asaas/falso';
import type { Asaas, ConfigNotaFiscal } from './asaas/gateway';
import { asaasHttp } from './asaas/http';

export interface VariaveisAsaas {
  /** `sandbox` (preview) ou `producao`. */
  ASAAS_AMBIENTE?: string;
  ASAAS_API_KEY?: string;
  ASAAS_WEBHOOK_TOKEN?: string;
  /** Serviço municipal e ISS (%) da NFS-e, definidos com a contabilidade. */
  ASAAS_NFSE_CODIGO?: string;
  ASAAS_NFSE_SERVICO?: string;
  ASAAS_NFSE_ISS?: string;
}

/** Estado em memória: vale enquanto o servidor local está de pé. */
let falsoLocal: Asaas | undefined;

export function criarAsaas(vars: VariaveisAsaas, local: boolean): Asaas {
  const { ASAAS_API_KEY: chave, ASAAS_AMBIENTE: ambiente } = vars;
  // O modo local nunca fala com a produção do Asaas.
  if (chave && (ambiente === 'sandbox' || (ambiente === 'producao' && !local))) {
    return asaasHttp({ chave, ambiente });
  }
  if (local) return (falsoLocal ??= asaasFalso());
  throw new ApiException('servico_indisponivel');
}

/** Sem os dados fiscais não se cria assinatura: a nota é obrigatória (§16). */
export function configNotaFiscal(vars: VariaveisAsaas, local: boolean): ConfigNotaFiscal {
  const { ASAAS_NFSE_CODIGO: codigo, ASAAS_NFSE_SERVICO: nome, ASAAS_NFSE_ISS: iss } = vars;
  const aliquota = Number(iss?.replace(',', '.'));
  if (codigo && nome && iss && aliquota >= 0 && aliquota <= 100) {
    return { municipalServiceCode: codigo, municipalServiceName: nome, iss: aliquota };
  }
  if (local) {
    return { municipalServiceCode: '1.05', municipalServiceName: 'Serviço de teste', iss: 2 };
  }
  throw new ApiException('servico_indisponivel');
}
