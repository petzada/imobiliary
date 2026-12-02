// Convite de instalação (discreto e dispensável) e avisos do navegador. Fica no início do painel;
// a E09-06 e o perfil podem reposicionar.
import { Button } from '@imobiliary/ui';
import { useEffect, useState } from 'react';

import { isApiFailure } from '../../../api-error';
import { buscarChaveDePush } from '../../../server/notifications/funcoes';
import { Erro } from '../-auth/Tela';
import { SEM_CONEXAO } from '../-auth/textos';
import { ativarAvisos, desativarAvisos, sincronizarAvisos, type EstadoDosAvisos } from './avisos';
import { useInstalacao } from './instalacao';
import { textosPwa } from './textos';

const mensagem = (falha: unknown) => {
  if (isApiFailure(falha)) return falha.body.message;
  return navigator.onLine ? textosPwa.falhou : SEM_CONEXAO;
};

function useAvisos() {
  const [chave, setChave] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoDosAvisos>();
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  async function mudar(pedido: () => Promise<EstadoDosAvisos>) {
    setErro(undefined);
    setEnviando(true);
    try {
      setEstado(await pedido());
    } catch (falha) {
      setErro(mensagem(falha));
      setEstado((anterior) => anterior ?? 'inativo');
    } finally {
      setEnviando(false);
    }
  }

  useEffect(() => {
    void mudar(async () => {
      setChave(await buscarChaveDePush());
      return sincronizarAvisos();
    });
  }, []);

  return {
    // Sem chave no ambiente ou sem suporte no navegador, não há o que oferecer.
    estado: chave && estado !== 'sem_suporte' ? estado : undefined,
    erro,
    enviando,
    ativar: () => void mudar(() => ativarAvisos(chave!)),
    desativar: () => void mudar(desativarAvisos),
  };
}

export function NesteAparelho() {
  const { convite, instalar, dispensar } = useInstalacao();
  const avisos = useAvisos();
  if (!convite && !avisos.estado && !avisos.erro) return null;

  return (
    <section className="pwa-aparelho" aria-labelledby="pwa-aparelho">
      <h2 id="pwa-aparelho" className="ui-text-caption">
        {textosPwa.aparelho}
      </h2>
      <p className="auth-destaque" role="status">
        {avisos.estado === 'ativo' && textosPwa.ativos}
        {avisos.estado === 'bloqueado' && textosPwa.bloqueados}
      </p>
      {avisos.estado === 'inativo' && (
        <Button disabled={avisos.enviando} onClick={avisos.ativar}>
          {textosPwa.ativar}
        </Button>
      )}
      {avisos.estado === 'ativo' && (
        <Button variant="ghost" disabled={avisos.enviando} onClick={avisos.desativar}>
          {textosPwa.desativar}
        </Button>
      )}
      {avisos.erro && <Erro>{avisos.erro}</Erro>}
      {convite && (
        <div className="pwa-instalar">
          {convite === 'ios' ? (
            <p className="auth-destaque">{textosPwa.instalarIos}</p>
          ) : (
            <Button onClick={() => void instalar()}>{textosPwa.instalar}</Button>
          )}
          <Button variant="ghost" onClick={dispensar}>
            {textosPwa.agoraNao}
          </Button>
        </div>
      )}
    </section>
  );
}
