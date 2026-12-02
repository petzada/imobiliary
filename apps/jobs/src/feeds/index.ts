import type { JobHandler } from '../events';

// E13-05: o feed VRSync é montado pelo apps/web a cada pedido, direto do banco, para que vendido,
// alugado e pausado saiam na hora (RF-48). Não há cópia para regerar nem para invalidar aqui.
export const onListingChanged: JobHandler = () => Promise.resolve();

export const onListingPublished: JobHandler = () => Promise.resolve();
