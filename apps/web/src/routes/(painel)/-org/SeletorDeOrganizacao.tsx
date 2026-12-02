// Troca de organização, para quem pertence a mais de uma. A E09-06 leva para o cabeçalho.
import { Field, Select } from '@imobiliary/ui';

import { DESTINOS } from '../../../server/auth/regras';
import type { ContextoDoPainel } from '../../../server/org/contas';
import { trocarMinhaOrganizacao } from '../../../server/org/funcoes';
import { Erro } from '../-auth/Tela';
import { textosOrg } from './textos';
import { useFuncao } from './useFuncao';

export function SeletorDeOrganizacao({ organizacoes, atual }: ContextoDoPainel) {
  const { erro, enviando, chamar } = useFuncao();
  if (!atual || organizacoes.length < 2) return null;
  return (
    <>
      <Field label={textosOrg.organizacao}>
        <Select
          value={atual.id}
          disabled={enviando}
          options={organizacoes.map((o) => ({ value: o.id, label: o.nome }))}
          onValueChange={(orgId) =>
            void chamar(() => trocarMinhaOrganizacao({ data: { orgId } }), DESTINOS.painel)
          }
        />
      </Field>
      {erro && <Erro>{erro}</Erro>}
    </>
  );
}
