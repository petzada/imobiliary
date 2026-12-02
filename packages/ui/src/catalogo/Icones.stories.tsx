import type { Story } from '@ladle/react';
import sprite from '../../dist/sprite/pins@2x.png';
import { Button, Icon, ICON_SIZES } from '../index';
import * as icons from '../icons';
import { PIN_KINDS, PIN_NAMES, PIN_SIZE, PIN_STATES } from '../pins';

export default { title: 'Fundamentos / Ícones' };

// Só o catálogo (e o teste) importa o conjunto inteiro; nas telas, um export por ícone.
const ALL = Object.entries(icons);

export const Conjunto: Story = () => (
  <section>
    <h1 className="ui-text-heading">Ícones</h1>
    <div className="catalogo-grid">
      {ALL.map(([name, glyph]) => (
        <p key={name} className="catalogo-meta">
          <Icon icon={glyph} size="lg" />
          <strong>{name}</strong>
        </p>
      ))}
    </div>
  </section>
);

export const Tamanhos: Story = () => (
  <section>
    <h1 className="ui-text-heading">Tamanhos</h1>
    <div className="catalogo-row">
      {(Object.keys(ICON_SIZES) as (keyof typeof ICON_SIZES)[]).map((size) => (
        <p key={size} className="catalogo-meta">
          <Icon icon={icons.homeIcon} size={size} />
          <strong>
            {size} · {ICON_SIZES[size]} px
          </strong>
        </p>
      ))}
    </div>
    <div className="catalogo-row">
      <Button variant="primary">
        <Icon icon={icons.calendarIcon} />
        Pedir visita
      </Button>
      <Button>
        <Icon icon={icons.mapPinIcon} />
        Ver localização exata
      </Button>
      <Button variant="ghost">
        <Icon icon={icons.shareIcon} size="sm" />
        Compartilhar
      </Button>
      <Icon icon={icons.lockIcon} label="Sem permissão" />
    </div>
  </section>
);

export const Pins: Story = () => (
  <section>
    <h1 className="ui-text-heading">Pins do mapa</h1>
    <img
      src={sprite}
      width={PIN_STATES.length * PIN_SIZE}
      height={PIN_KINDS.length * PIN_SIZE}
      alt="Sprite com pins de casa e apartamento em venda, locação e selecionado"
    />
    <p className="catalogo-meta">{PIN_NAMES.join(' · ')}</p>
  </section>
);
Pins.storyName = 'Pins do mapa';
