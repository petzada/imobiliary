// Passo 3: endereço da vitrine, conferido enquanto se digita (`org.checkSlug`). Quem decide é o
// servidor ao gravar.
import { OrgSlug, type FnOutput } from '@imobiliary/shared/contracts';
import { Button, Field, Input } from '@imobiliary/ui';
import { useEffect, useState } from 'react';

import { orgCheckSlug, orgUpdate } from '../../../../server/org/functions';
import { Erro, useHidratado } from '../../-auth/Tela';
import { textos } from '../../-auth/textos';
import { useFuncao } from '../../-org/useFuncao';
import { textosOnboarding as t } from '../-textos';
import type { PropsDoPasso } from './Onboarding';
import { Passo } from './Passo';

const ESPERA = 350;

type Conferencia = { slug: string; resposta: FnOutput<'org.checkSlug'> | 'falhou' };

export function Endereco({ estado, seguinte, ...passo }: PropsDoPasso) {
  const { erro, enviando, chamar } = useFuncao();
  const hidratado = useHidratado();
  const [slug, setSlug] = useState(estado.slug);
  const [conferencia, setConferencia] = useState<Conferencia>();
  const atual = slug === estado.slug;
  const formato = OrgSlug.safeParse(slug);
  const resposta = conferencia?.slug === slug ? conferencia.resposta : undefined;

  useEffect(() => {
    if (slug === estado.slug || !OrgSlug.safeParse(slug).success) return undefined;
    let vale = true;
    const espera = setTimeout(() => {
      void orgCheckSlug({ data: { slug } })
        .catch(() => 'falhou' as const)
        .then((r) => vale && setConferencia({ slug, resposta: r }));
    }, ESPERA);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [slug, estado.slug]);

  const situacao = () => {
    if (atual || !formato.success) return '';
    if (!resposta) return t.conferindo;
    if (resposta === 'falhou') return t.naoConferido;
    if (resposta.disponivel) return t.disponivel;
    return resposta.motivo === 'reservado' ? t.reservado : t.emUso;
  };
  const sugestao = typeof resposta === 'object' ? resposta.sugestao : null;
  // Sem conferir (falha de rede), ainda dá para tentar: o servidor recusa o que estiver em uso.
  const pode =
    atual ||
    (formato.success && (resposta === 'falhou' || (resposta !== undefined && resposta.disponivel)));

  const salvar = () => {
    if (!pode) return;
    if (atual) window.location.assign(seguinte);
    else void chamar(() => orgUpdate({ data: { slug } }), seguinte);
  };

  return (
    <Passo titulo={t.endereco} {...passo}>
      <form
        method="post"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <Field
          label={t.endereco}
          error={formato.success ? undefined : formato.error.issues[0]?.message}
        >
          <div className="onboarding-endereco">
            <Input
              value={slug}
              maxLength={63}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/\s/g, '-'))}
            />
            <span className="ui-text-secondary">.{estado.dominioBase}</span>
          </div>
        </Field>
        <p className="auth-aviso" role="status">
          {situacao()}
        </p>
        {sugestao && (
          <Button variant="ghost" onClick={() => setSlug(sugestao)}>
            {t.usar(sugestao)}
          </Button>
        )}
        {erro && <Erro>{erro}</Erro>}
        <Button type="submit" variant="primary" disabled={!hidratado || enviando || !pode}>
          {enviando ? textos.aguarde : t.continuar}
        </Button>
      </form>
    </Passo>
  );
}
