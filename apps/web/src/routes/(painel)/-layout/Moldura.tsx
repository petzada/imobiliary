// Moldura das telas do painel: no celular, barra inferior (zona do polegar) com "Mais"; no
// desktop, coluna lateral. É carregada com o componente do layout, fora do pacote da vitrine.
import { Icon, menuIcon, Modal, OfflineBanner, Truncate } from '@imobiliary/ui';
import uiCss from '@imobiliary/ui/styles.css?url';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';

import type { ContextoDoPainel } from '../../../server/org/contas';
import type { OrganizacaoDoUsuario } from '../../../server/org/vinculos';
import { textos } from '../-auth/textos';
import { SeletorDeOrganizacao } from '../-org/SeletorDeOrganizacao';
import { textosOrg } from '../-org/textos';
import { sair } from '../-pwa/sair';
import { outrosItens, PRINCIPAIS } from './itens';
import painelCss from './painel.css?url';
import { textosPainel as t } from './textos';

type Props = { painel: ContextoDoPainel; atual: OrganizacaoDoUsuario; children: ReactNode };

export function Moldura({ painel, atual, children }: Props) {
  const [mais, setMais] = useState(false);
  const fechar = () => setMais(false);
  const variasOrganizacoes = painel.organizacoes.length > 1;

  const outros = (
    <>
      <ul className="painel-lista">
        {outrosItens(atual).map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="painel-item" onClick={fechar}>
              {item.rotulo}
            </Link>
          </li>
        ))}
      </ul>
      <ul className="painel-lista painel-conta">
        <li>
          <Link to="/cadastro/organizacao" className="painel-item" onClick={fechar}>
            {textosOrg.novaOrganizacao}
          </Link>
        </li>
        <li>
          <Link to="/entrar/duas-etapas" className="painel-item" onClick={fechar}>
            {t.seguranca}
          </Link>
        </li>
        <li>
          <button type="button" className="painel-item" onClick={() => void sair()}>
            {t.sair}
          </button>
        </li>
      </ul>
    </>
  );

  return (
    <div className="painel">
      {/* O React leva as folhas para o `<head>` e segura a pintura até carregarem. */}
      <link rel="stylesheet" href={uiCss} precedence="ui" />
      <link rel="stylesheet" href={painelCss} precedence="ui" />
      <a className="painel-pular" href="#conteudo">
        {t.pular}
      </a>
      <OfflineBanner />
      <header className="painel-lateral">
        <Link to="/painel" className="painel-marca">
          {textos.marca}
        </Link>
        <p className="painel-org" data-troca={variasOrganizacoes || undefined}>
          <Truncate>{atual.nome}</Truncate>
        </p>
        <div className="painel-troca">
          <SeletorDeOrganizacao {...painel} />
        </div>
        <nav className="painel-nav" aria-label={t.navegacao}>
          <ul className="painel-lista painel-principais">
            {PRINCIPAIS.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="painel-item">
                  <Icon icon={item.icone} />
                  {item.rotulo}
                </Link>
              </li>
            ))}
            <li className="painel-so-celular">
              <button
                type="button"
                className="painel-item"
                aria-haspopup="dialog"
                onClick={() => setMais(true)}
              >
                <Icon icon={menuIcon} />
                {t.mais}
              </button>
            </li>
          </ul>
          <div className="painel-so-desktop">{outros}</div>
        </nav>
      </header>
      <div id="conteudo" className="painel-conteudo" tabIndex={-1}>
        {children}
      </div>
      <Modal open={mais} onOpenChange={setMais} title={t.mais}>
        <div className="painel-mais">
          <SeletorDeOrganizacao {...painel} />
          {outros}
        </div>
      </Modal>
    </div>
  );
}
