// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button, Icon, ICON_SIZES, ICON_STROKE, ICONS, type IconName } from '../index';
import { axeViolations } from '../test/axe';

describe('Icon', () => {
  it('é decorativo por padrão e fica fora da leitura de tela', async () => {
    const { container } = render(
      <Button>
        <Icon name="share" />
        Compartilhar
      </Button>,
    );
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Compartilhar' })).toBeTruthy();
    expect(await axeViolations()).toEqual([]);
  });

  it('com label vira imagem com nome acessível', async () => {
    render(<Icon name="lock" label="Sem permissão" />);
    const image = screen.getByRole('img', { name: 'Sem permissão' });
    expect(image.hasAttribute('aria-hidden')).toBe(false);
    expect(await axeViolations()).toEqual([]);
  });

  it('todo ícone usa os tamanhos e o traço padronizados', () => {
    for (const name of Object.keys(ICONS) as IconName[]) {
      for (const [size, pixels] of Object.entries(ICON_SIZES)) {
        const { container, unmount } = render(
          <Icon name={name} size={size as keyof typeof ICON_SIZES} />,
        );
        const svg = container.querySelector('svg')!;
        expect(svg.getAttribute('width')).toBe(String(pixels));
        expect(svg.getAttribute('height')).toBe(String(pixels));
        expect(svg.getAttribute('stroke-width')).toBe(String(ICON_STROKE));
        expect(svg.getAttribute('stroke')).toBe('currentColor');
        unmount();
      }
    }
  });
});
