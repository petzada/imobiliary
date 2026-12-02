// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState, ErrorState, NoPermission, OfflineBanner, Truncate } from '../index';
import { axeViolations } from '../test/axe';

const LONG_ADDRESS =
  'Avenida Presidente Juscelino Kubitschek de Oliveira, 12.450, bloco B, apartamento 1.204';

describe('EmptyState', () => {
  it('mostra o título e a ação, acionável por teclado', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <EmptyState
        title="Nenhum imóvel com esses filtros"
        action={{ label: 'Limpar filtros', onClick }}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Nenhum imóvel com esses filtros' }),
    ).toBeTruthy();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });

  it('sem ação não mostra botão; o nível do título é configurável', () => {
    render(<EmptyState title="Nenhuma visita" headingLevel={3} size="page" />);
    expect(screen.queryByRole('button')).toBeNull();
    const state = screen.getByRole('heading', { level: 3 }).parentElement;
    expect(state?.dataset.size).toBe('page');
  });
});

describe('ErrorState', () => {
  it('é anunciado como alerta e oferece "Tentar de novo"', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível carregar');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });

  it('sem onRetry não oferece o botão', () => {
    render(<ErrorState title="Foto indisponível" />);
    expect(screen.getByRole('heading', { name: 'Foto indisponível' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('NoPermission', () => {
  it('tem texto padrão e aceita uma saída', async () => {
    const onClick = vi.fn();
    render(<NoPermission action={{ label: 'Voltar ao início', onClick }} />);
    expect(screen.getByRole('heading', { name: 'Você não tem acesso a esta página' })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Voltar ao início' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('OfflineBanner', () => {
  afterEach(() => vi.restoreAllMocks());
  const setOnline = (online: boolean) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
    act(() => {
      window.dispatchEvent(new Event(online ? 'online' : 'offline'));
    });
  };

  it('aparece quando a rede cai e some quando volta', async () => {
    render(<OfflineBanner />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    setOnline(false);
    expect(region.textContent).toBe('Sem conexão');
    expect(await axeViolations()).toEqual([]);
    setOnline(true);
    expect(region.textContent).toBe('');
  });

  it('pode ser forçado e ter outro texto', () => {
    render(<OfflineBanner offline message="Sem conexão. Mostrando imóveis salvos" />);
    expect(screen.getByRole('status').textContent).toBe('Sem conexão. Mostrando imóveis salvos');
  });
});

describe('Truncate', () => {
  it('guarda o texto inteiro no title e marca o número de linhas', () => {
    render(<Truncate lines={2}>{LONG_ADDRESS}</Truncate>);
    const text = screen.getByText(LONG_ADDRESS);
    expect(text.getAttribute('title')).toBe(LONG_ADDRESS);
    expect(text.dataset.lines).toBe('2');
  });
});
