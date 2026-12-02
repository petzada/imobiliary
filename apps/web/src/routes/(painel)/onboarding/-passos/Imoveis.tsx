// Último passo: o primeiro imóvel, ou a carteira quando a importação estiver ligada. Qualquer
// saída conclui o onboarding.
import { Button } from '@imobiliary/ui';

import { concluirMeuOnboarding } from '../../../../server/org/onboarding-funcoes';
import { Erro, useHidratado } from '../../-auth/Tela';
import { textos } from '../../-auth/textos';
import { useFuncao } from '../../-org/useFuncao';
import { textosOnboarding as t } from '../-textos';
import type { PropsDoPasso } from './Onboarding';
import { Passo } from './Passo';

export function Imoveis({ estado, progresso, anterior }: PropsDoPasso) {
  const { erro, enviando, chamar } = useFuncao();
  const hidratado = useHidratado();
  const concluir = (destino: string) => void chamar(() => concluirMeuOnboarding(), destino);
  const parado = !hidratado || enviando;

  return (
    <Passo titulo={t.primeiroImovel} progresso={progresso} anterior={anterior}>
      <div className="onboarding-acoes">
        {/* O cadastro é da E10; por ora o atalho leva à lista. */}
        <Button variant="primary" disabled={parado} onClick={() => concluir('/imoveis')}>
          {enviando ? textos.aguarde : t.cadastrar}
        </Button>
        {estado.importacao && (
          <Button disabled={parado} onClick={() => concluir('/importar')}>
            {t.importar}
          </Button>
        )}
        <Button
          variant="ghost"
          disabled={parado}
          onClick={() => concluir('/onboarding?passo=situacao')}
        >
          {t.depois}
        </Button>
        {erro && <Erro>{erro}</Erro>}
      </div>
    </Passo>
  );
}
