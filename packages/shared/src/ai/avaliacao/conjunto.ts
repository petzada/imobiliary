// Formato do conjunto de avaliação (E14-04). Os dados ficam em `tests/ia/conjunto`. Estrito: não
// há campo para pessoa, contato, rua, número ou coordenada.
import { z } from 'zod';

import {
  AiTextResult,
  AiTone,
  ListingDataFields,
  ListingLocationFields,
  LocationLevel,
  nearbyListFor,
  PhotoQualityFlag,
  RoomType,
} from '../../contracts';

const dados = ListingDataFields.shape;
const local = ListingLocationFields.shape;

export const CasoDeAvaliacao = z
  .strictObject({
    id: z.string().regex(/^ia-\d{3}$/),
    tom: AiTone,
    imovel: z.strictObject({
      finalidade: dados.finalidade,
      tipo: dados.tipo,
      preco: dados.preco,
      condominio: dados.condominio,
      iptuAnual: dados.iptuAnual,
      areaUtil: dados.areaUtil,
      areaTotal: dados.areaTotal,
      quartos: dados.quartos,
      suites: dados.suites,
      banheiros: dados.banheiros,
      vagas: dados.vagas,
      andar: local.andar,
      pavimentos: local.pavimentos,
      ano: dados.ano,
      aceitaPet: dados.aceitaPet,
      mobiliado: dados.mobiliado,
      caracteristicas: dados.caracteristicas,
      bairro: local.bairro,
      cidade: local.cidade,
    }),
    nivelLocalizacao: LocationLevel,
    entorno: z.array(z.unknown()),
    /** Chaves de `fotos.json`, na ordem do envio; repetida é foto duplicada. */
    fotos: z.array(z.string()),
    /** Resposta de referência, escrita à mão: é o que a IA gravada devolve. */
    esperado: AiTextResult.pick({ titulo: true, descricao: true }),
  })
  .transform((caso, ctx) => {
    const entorno = nearbyListFor(caso.nivelLocalizacao).safeParse(caso.entorno);
    if (!entorno.success) {
      ctx.addIssue({ code: 'custom', path: ['entorno'], message: 'Entorno fora do contrato' });
      return z.NEVER;
    }
    return { ...caso, entorno: entorno.data };
  });
export type CasoDeAvaliacao = z.infer<typeof CasoDeAvaliacao>;

export const FotoDeExemplo = z.strictObject({
  /** Relativo à raiz do repositório. */
  arquivo: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  largura: z.int().positive(),
  altura: z.int().positive(),
  comodo: RoomType,
  aceitos: z.array(RoomType).optional(),
  flags: z.array(PhotoQualityFlag),
});
export type FotoDeExemplo = z.infer<typeof FotoDeExemplo>;
