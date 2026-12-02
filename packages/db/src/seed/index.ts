// `@imobiliary/db/seed`: o seed como função, para testes de ponta a ponta. Só roda em Node.
// O R2 local fica em `@imobiliary/db/seed/local-r2` (carrega o wrangler).
export { demoFixture } from './demo';
export { productionDataSignals, productionSignals } from './guard';
export { GEO_VERSION, readPrototypeGeo } from './prototype';
export { seedDatabase, type SeedOptions } from './seed';
export { MemoryStorage, type ObjectStorage } from './storage';
