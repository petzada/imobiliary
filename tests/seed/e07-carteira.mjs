// Carteira de 500 imóveis publicados em `quinhentos-exemplo.localhost`, para medir a lista e os
// filtros da vitrine com volume (E07-02: filtro em menos de 100 ms com 500 imóveis).
import { fixtureOrg } from '@imobiliary/db/fixtures';
import { insertFixtures } from '@imobiliary/db/fixtures/insert';
import { openTestDatabase } from '@imobiliary/db/testing';

export default async function semear(databaseUrl) {
  const banco = openTestDatabase(databaseUrl, 2);
  try {
    await insertFixtures(banco.db, [
      fixtureOrg({ chave: 'quinhentos', imoveis: 500, agora: new Date() }),
    ]);
  } finally {
    await banco.close();
  }
}
