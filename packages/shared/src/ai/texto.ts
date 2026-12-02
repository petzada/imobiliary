// Entrada e saída do texto do anúncio.
import { AiTextResult, type AiTone, Feature } from '../contracts';
import type { AiModel } from './modelos';
import type { PedidoDeIa } from './pedido';
import { TEXTO_V1 } from './prompts/texto-v1';

/**
 * Só isto do imóvel vai para a IA. Ficam de fora tudo de leads e de pessoas, rua, número,
 * complemento, CEP, coordenadas e os textos livres já digitados (podem trazer contato).
 */
export const CAMPOS_DO_IMOVEL_PARA_IA = [
  'finalidade',
  'tipo',
  'preco',
  'condominio',
  'iptuAnual',
  'areaUtil',
  'areaTotal',
  'quartos',
  'suites',
  'banheiros',
  'vagas',
  'andar',
  'pavimentos',
  'ano',
  'aceitaPet',
  'mobiliado',
  'caracteristicas',
  'bairro',
  'cidade',
] as const;
export type CampoDoImovelParaIa = (typeof CAMPOS_DO_IMOVEL_PARA_IA)[number];
export type ImovelParaIa = Partial<Record<CampoDoImovelParaIa, unknown>>;

/** Copia campo a campo: o que vier a mais em `imovel` não passa. */
function fatos(imovel: ImovelParaIa) {
  return Object.fromEntries(
    CAMPOS_DO_IMOVEL_PARA_IA.flatMap((campo) => {
      let valor = imovel[campo];
      // Característica fora da lista padronizada é texto livre: não vai.
      if (campo === 'caracteristicas' && Array.isArray(valor)) {
        valor = valor.filter((item) => Feature.safeParse(item).success);
      }
      const vazio = valor == null || (Array.isArray(valor) && valor.length === 0);
      return vazio ? [] : [[campo, valor]];
    }),
  );
}

export function pedidoDeTexto(imovel: ImovelParaIa, tom: AiTone, modelo: AiModel): PedidoDeIa {
  const { versao, ...prompt } = TEXTO_V1;
  return {
    ...prompt,
    modelo,
    promptVersao: versao,
    partes: [{ tipo: 'texto', texto: JSON.stringify({ tom, imovel: fatos(imovel) }) }],
  };
}

const Saida = AiTextResult.pick({ titulo: true, descricao: true });

/** `null` quando a resposta não cabe no contrato (JSON quebrado, texto longo demais). */
export function lerSaidaDeTexto(resposta: string): AiTextResult | null {
  let json: unknown;
  try {
    json = JSON.parse(resposta);
  } catch {
    return null;
  }
  const saida = Saida.safeParse(json);
  return saida.success ? { ...saida.data, avisos: [] } : null;
}
