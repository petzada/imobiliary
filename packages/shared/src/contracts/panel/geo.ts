// `geo.*` (E10): CEP com cache, rua mais próxima (`street_segment`) e prédio sob o ponto (RF-41).
import { z } from 'zod';

import { NearbyStreet, PickedBuilding } from '../map';
import { BrazilPoint, Cep, CodigoIbge, text, Uf } from '../primitives';
import { fnFactory } from './common';

const fn = fnFactory('E10');

export const CepAddress = z.strictObject({
  cep: z.string().regex(/^\d{8}$/),
  rua: text(160).nullable(),
  bairro: text(80).nullable(),
  cidade: text(80),
  uf: Uf,
  codigoIbge: CodigoIbge.nullable(),
  fonte: z.enum(['brasilapi', 'viacep', 'cache']),
});
export type CepAddress = z.infer<typeof CepAddress>;

const point = z.strictObject({ ponto: BrazilPoint });

export const geoFns = {
  /** Sem resposta das duas fontes: erro `nao_encontrado` e preenchimento manual. */
  cep: fn('membro', z.strictObject({ cep: Cep }), CepAddress),
  nearestStreet: fn('membro', point, z.strictObject({ rua: NearbyStreet.nullable() })),
  buildingAt: fn('membro', point, z.strictObject({ predio: PickedBuilding.nullable() })),
};
