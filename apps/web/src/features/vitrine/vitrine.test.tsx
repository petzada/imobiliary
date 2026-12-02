// O que a vitrine escreve no HTML, sem navegador: cabeçalho com CRECI (RF-03, RF-15) e cards
// (RF-04, D21). Largura, destaque e sobreposição são conferidos no Chromium (tests/e2e/e07).
import type { ListingCard, OrgPublic } from '@imobiliary/shared/contracts';
import { demoBrokerProfile, demoListings, demoOrg } from '@imobiliary/shared/stubs';
import { toListingCard } from '@imobiliary/shared/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Cabecalho } from './Cabecalho';
import { Cartao } from './Cartao';

const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const card = (id: string): ListingCard => toListingCard(demoListings.find((l) => l.id === id)!);

describe('cabeçalho', () => {
  it('autônomo: nome, CRECI-F e selo de exemplo', () => {
    const html = renderToStaticMarkup(<Cabecalho org={demoOrg} corretor={demoBrokerProfile} />);
    expect(html).toContain('data-legal="cabecalho"');
    expect(html).toMatch(/<h1[^>]*>Marina Toledo Imóveis \(Exemplo\)<\/h1>/);
    expect(texto(html)).toContain('CRECI-SP 000000-F');
    expect(texto(html)).toContain('Exemplo');
    expect(texto(html)).not.toContain('Responsável');
  });

  it('imobiliária: CRECI-J da conta e o F do responsável, quando houver', () => {
    const org: OrgPublic = {
      ...demoOrg,
      tipo: 'imobiliaria',
      nomeVitrine: 'Horizonte Imóveis',
      creci: { numero: '111111', uf: 'SP', tipo: 'J' },
      exemplo: false,
    };
    const comResponsavel = texto(
      renderToStaticMarkup(<Cabecalho org={org} corretor={demoBrokerProfile} />),
    );
    expect(comResponsavel).toContain('CRECI-SP 111111-J');
    expect(comResponsavel).toContain('Responsável: Marina Toledo · CRECI-SP 000000-F');
    const sem = texto(renderToStaticMarkup(<Cabecalho org={org} corretor={null} />));
    expect(sem).toContain('CRECI-SP 111111-J');
    expect(sem).not.toMatch(/Responsável|Exemplo/);
  });
});

describe('card', () => {
  it('publicado: preço, finalidade, tipo, bairro, área, quartos e vagas', () => {
    const html = renderToStaticMarkup(<Cartao imovel={card('a2')} />);
    expect(html).toContain('data-legal="anuncio" data-status="publicado"');
    expect(texto(html)).toContain(
      'R$ 1.480.000 Venda · Apartamento · Jardim 142 m² · 3 quartos · 3 vagas',
    );
    expect(html).toMatch(/<img[^>]*loading="lazy"[^>]*>/);
    expect(html).toMatch(/<img[^>]*width="120"[^>]*height="90"/);
  });

  it('locação mostra o valor por mês; zero quartos e zero vagas não aparecem', () => {
    const studio = texto(renderToStaticMarkup(<Cartao imovel={card('a3')} />));
    expect(studio).toContain('R$ 2.300/mês');
    expect(studio).toContain('1 quarto');
    expect(studio).not.toMatch(/vaga/);
  });

  it('vendido: selo, sem preço (D21)', () => {
    const html = renderToStaticMarkup(<Cartao imovel={card('h3')} />);
    expect(html).toContain('data-status="vendido"');
    expect(texto(html)).toContain('Vendido');
    expect(html).not.toContain('R$');
  });

  it('reservado: selo e preço mantido (RF-45)', () => {
    const reservado = texto(renderToStaticMarkup(<Cartao imovel={card('h2')} />));
    expect(reservado).toContain('Reservado');
    expect(reservado).toContain('R$ 720.000');
  });

  it('sem capa, fica o aviso no lugar da foto', () => {
    const html = renderToStaticMarkup(<Cartao imovel={{ ...card('a1'), capa: null }} />);
    expect(html).not.toContain('<img');
    expect(texto(html)).toContain('Sem foto');
  });

  it('é um link para o endereço canônico; o card aberto fica marcado', () => {
    const fechado = renderToStaticMarkup(<Cartao imovel={card('a1')} />);
    expect(fechado).toContain('href="/apartamento-de-2-dormitorios-perto-do-paco-municipal-MTA1"');
    expect(fechado).not.toContain('aria-current');
    const aberto = renderToStaticMarkup(<Cartao imovel={card('a1')} atual />);
    expect(aberto).toContain('aria-current="true"');
  });

  it('só o primeiro card carrega a foto com prioridade', () => {
    expect(renderToStaticMarkup(<Cartao imovel={card('a2')} prioridade />)).toMatch(
      /<img[^>]*loading="eager"/,
    );
  });
});
