// `geo.*` (E10). Stubs de demonstração: troque o corpo do `handler` pela
// implementação real, com checagem de sessão e organização.
import type { FnInput } from '@imobiliary/shared/contracts';
import { createServerFn } from '@tanstack/react-start';
import { fnStub } from '../stubs/fn';

export const geoCep = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'geo.cep'>) => data)
  .handler(({ data }) => fnStub('geo.cep', data));

export const geoNearestStreet = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'geo.nearestStreet'>) => data)
  .handler(({ data }) => fnStub('geo.nearestStreet', data));

export const geoBuildingAt = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'geo.buildingAt'>) => data)
  .handler(({ data }) => fnStub('geo.buildingAt', data));
