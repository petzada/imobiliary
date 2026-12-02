import { VITRINE_TAG, vitrineOrgTag } from '@imobiliary/shared/vitrine-cache';
import type { JobContext, JobHandler } from '../events';
import { purgerFor } from './purge';

const purge = ({ env }: JobContext, tag: string) => purgerFor(env).purge([tag]);

/** E07-09: invalida o cache da vitrine da organização. */
export const onListingChanged: JobHandler<'listing.changed'> = ({ dados }, context) =>
  purge(context, vitrineOrgTag(dados.orgId));

/** E07-09: invalida o cache. O cálculo do entorno é do E07-04. */
export const onListingPublished: JobHandler<'listing.published'> = ({ dados }, context) =>
  purge(context, vitrineOrgTag(dados.orgId));

/**
 * E07-09: município com 3D novo. Quem tem imóvel nele pode ser qualquer vitrine, e o evento é
 * raro (rodada mensal e expansão): invalida todas, sem consultar o banco.
 */
export const onCoveragePublished: JobHandler<'coverage.published'> = ({ dados }, context) =>
  dados.status === 'publicado' ? purge(context, VITRINE_TAG) : Promise.resolve();

/** E07-04: recalcula o entorno. */
export const onPoiUpdated: JobHandler = () => Promise.resolve();
