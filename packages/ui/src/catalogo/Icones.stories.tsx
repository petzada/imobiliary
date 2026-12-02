import type { Story } from '@ladle/react';
import sprite from '../../dist/sprite/pins@2x.png';
import { Button, Icon, ICON_SIZES, ICONS, type IconName } from '../index';
import { PIN_KINDS, PIN_NAMES, PIN_SIZE, PIN_STATES } from '../pins';

export default { title: 'Fundamentos / Ícones' };

const NAMES = Object.keys(ICONS) as IconName[];

export const Conjunto: Story = () => (
  <section>
    <h1 className="ui-text-heading">Ícones</h1>
    <div className="catalogo-grid">
      {NAMES.map((name) => (
        <p key={name} className="catalogo-meta">
          <Icon name={name} size="lg" />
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
          <Icon name="home" size={size} />
          <strong>
            {size} · {ICON_SIZES[size]} px
          </strong>
        </p>
      ))}
    </div>
    <div className="catalogo-row">
      <Button variant="primary">
        <Icon name="calendar" />
        Pedir visita
      </Button>
      <Button>
        <Icon name="map-pin" />
        Ver localização exata
      </Button>
      <Button variant="ghost">
        <Icon name="share" size="sm" />
        Compartilhar
      </Button>
      <Icon name="lock" label="Sem permissão" />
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
