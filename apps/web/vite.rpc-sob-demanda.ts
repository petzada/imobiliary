// O código que faz a chamada de uma server function no navegador (com o `seroval`, ~11 KB gzip)
// só baixa na primeira chamada: a vitrine hidrata com os dados do SSR e não chama nada ao abrir.
// O TanStack Start não tem opção para isso, então o import estático é trocado no build do cliente.
// Se uma versão nova mudar o arquivo interno, o build falha em vez de voltar a engordar calado.
import type { Plugin } from 'vite';

const QUEM_IMPORTA = '/client-rpc/createClientRpc.js';
const IMPORTADO = './serverFnFetcher.js';
const SOB_DEMANDA = '\0imobiliary:rpc-sob-demanda';

export function rpcSobDemanda(): Plugin {
  let original: string | undefined;
  return {
    name: 'imobiliary:rpc-sob-demanda',
    // Só no build: em dev o Vite pré-empacota as dependências e o tamanho não importa.
    apply: 'build',
    enforce: 'pre',
    applyToEnvironment: (ambiente) => ambiente.name === 'client',
    buildStart() {
      original = undefined;
    },
    async resolveId(origem, importador) {
      if (origem !== IMPORTADO || !importador?.replaceAll('\\', '/').endsWith(QUEM_IMPORTA)) return;
      original = (await this.resolve(origem, importador, { skipSelf: true }))?.id;
      return original && SOB_DEMANDA;
    },
    load(id) {
      if (id !== SOB_DEMANDA) return;
      return `export const serverFnFetcher = async (...args) =>
  (await import(${JSON.stringify(original)})).serverFnFetcher(...args);`;
    },
    buildEnd(erro) {
      if (!erro && !original)
        this.error(
          `${QUEM_IMPORTA} não importa mais ${IMPORTADO}: revise apps/web/vite.rpc-sob-demanda.ts.`,
        );
    },
  };
}
