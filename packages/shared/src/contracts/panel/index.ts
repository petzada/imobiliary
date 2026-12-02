// Registro das server functions: o nome do PRD (`listings.publish`) é a chave.
import type { z } from 'zod';

import { adminFns } from './admin';
import { aiFns } from './ai';
import { billingFns } from './billing';
import type { ServerFn } from './common';
import { domainsFns } from './domains';
import { orgFns, profileFns } from './account';
import { geoFns } from './geo';
import { leadsFns, visitsFns } from './leads';
import { listingsFns } from './listings';
import { notificationsFns } from './notifications';
import { photosFns } from './photos';
import { privacyFns } from './privacy';
import { teamFns } from './team';
import { exportsFns, importsFns } from './transfers';

export * from './account';
export * from './admin';
export * from './ai';
export * from './billing';
export * from './common';
export * from './domains';
export * from './geo';
export * from './leads';
export * from './listings';
export * from './notifications';
export * from './photos';
export * from './privacy';
export * from './team';
export * from './transfers';

export const SERVER_NAMESPACES = {
  listings: listingsFns,
  photos: photosFns,
  ai: aiFns,
  leads: leadsFns,
  visits: visitsFns,
  team: teamFns,
  imports: importsFns,
  exports: exportsFns,
  billing: billingFns,
  domains: domainsFns,
  profile: profileFns,
  org: orgFns,
  geo: geoFns,
  notifications: notificationsFns,
  privacy: privacyFns,
  admin: adminFns,
};

type Namespaces = typeof SERVER_NAMESPACES;
export type ServerFnName = {
  [N in keyof Namespaces]: `${N}.${keyof Namespaces[N] & string}`;
}[keyof Namespaces];

type Definition<K extends ServerFnName> = K extends `${infer N}.${infer F}`
  ? N extends keyof Namespaces
    ? F extends keyof Namespaces[N]
      ? Namespaces[N][F]
      : never
    : never
  : never;
type Schema<K extends ServerFnName, P extends 'input' | 'output'> =
  Definition<K> extends Record<P, infer S extends z.ZodType> ? S : never;

/** O que a tela envia. */
export type FnInput<K extends ServerFnName> = z.input<Schema<K, 'input'>>;
/** O que o handler recebe depois de validar. */
export type FnParsed<K extends ServerFnName> = z.output<Schema<K, 'input'>>;
export type FnOutput<K extends ServerFnName> = z.output<Schema<K, 'output'>>;

export const SERVER_FUNCTIONS = Object.fromEntries(
  Object.entries(SERVER_NAMESPACES).flatMap(([namespace, fns]) =>
    Object.entries(fns).map(([name, definition]) => [`${namespace}.${name}`, definition]),
  ),
) as Record<ServerFnName, ServerFn>;
