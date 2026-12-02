import type { Story } from '@ladle/react';
import { useEffect, useState } from 'react';

export default { title: 'Fundamentos / Tokens' };

const COLORS = [
  ['color-bg', 'Fundo e painéis'],
  ['color-surface', 'Cards'],
  ['color-ink', 'Texto, venda'],
  ['color-text-secondary', 'Texto secundário'],
  ['color-action', 'Ação e seleção'],
  ['color-on-action', 'Texto sobre ação'],
  ['color-action-soft', 'Selecionado'],
  ['color-evergreen', 'Locação'],
  ['color-danger', 'Erro'],
  ['color-border', 'Divisória'],
  ['color-border-control', 'Contorno de campo'],
  ['color-fill-subtle', 'Preenchimento'],
  ['color-fill-hover', 'Hover'],
  ['color-disabled', 'Desabilitado'],
  ['color-stone', 'Decorativo'],
] as const;

const TYPE = [
  ['display', 'Morar bem'],
  ['heading-lg', 'Santo André'],
  ['heading', 'Casas à venda'],
  ['heading-sm', 'Apartamento no Jardim'],
  ['subheading', 'Ficha do imóvel'],
  ['body-lg', 'R$ 1.250.000'],
  ['body', '3 quartos · 2 vagas · 128 m²'],
  ['body-sm', 'Rua das Figueiras, 1200, Jardim, Santo André'],
  ['caption', 'Atualizado em 2 de dezembro de 2026'],
  ['caption-sm', 'CRECI 123456-F'],
] as const;

const SPACES = [5, 6, 8, 9, 10, 12, 14, 15, 16, 18, 24, 30, 32, 36, 42, 54];
const RADII = ['radius-md', 'radius-lg', 'radius-pill'];
const SHADOWS = ['shadow-subtle', 'shadow-sm', 'shadow-md', 'shadow-panel'];
const WEIGHTS = ['light', 'regular', 'medium', 'semibold'];

function TokenMeta({ name, label }: { name: string; label?: string }) {
  const [value, setValue] = useState('');
  useEffect(() => {
    setValue(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
  }, [name]);
  return (
    <p className="catalogo-meta">
      <strong>{label ?? `--${name}`}</strong>
      {label ? `--${name} ` : ''}
      {value}
    </p>
  );
}

const cssVar = (name: string) => `var(--${name})`;

export const Cores: Story = () => (
  <section>
    <h1 className="ui-text-heading">Cores</h1>
    <div className="catalogo-grid">
      {COLORS.map(([name, label]) => (
        <div key={name}>
          <div className="catalogo-swatch" style={{ background: cssVar(name) }} />
          <TokenMeta name={name} label={label} />
        </div>
      ))}
    </div>
  </section>
);

export const Tipografia: Story = () => (
  <section>
    <h1 className="ui-text-heading">Tipografia</h1>
    {TYPE.map(([role, sample]) => (
      <div key={role} className="catalogo-type">
        <p className={`ui-text-${role}`} style={{ margin: 0 }}>
          {sample}
        </p>
        <TokenMeta name={`text-${role}`} />
      </div>
    ))}
    <div className="catalogo-row">
      {WEIGHTS.map((weight) => (
        <p
          key={weight}
          className="ui-text-body-lg"
          style={{ margin: 0, fontWeight: cssVar(`font-weight-${weight}`) }}
        >
          Peso {weight}
        </p>
      ))}
    </div>
    <div>
      <p className="ui-text-body-lg ui-num" style={{ margin: 0 }}>
        R$ 1.111.111
        <br />
        R$ 8.888.888
      </p>
      <p className="catalogo-meta">Números tabulares: as colunas alinham.</p>
    </div>
  </section>
);

export const Espacamentos: Story = () => (
  <section>
    <h1 className="ui-text-heading">Espaçamentos</h1>
    {SPACES.map((size) => (
      <div key={size} className="catalogo-row">
        <div className="catalogo-bar" style={{ width: cssVar(`space-${size}`) }} />
        <TokenMeta name={`space-${size}`} />
      </div>
    ))}
  </section>
);
Espacamentos.storyName = 'Espaçamentos';

export const RaiosESombras: Story = () => (
  <section>
    <h1 className="ui-text-heading">Raios e sombras</h1>
    <div className="catalogo-grid">
      {RADII.map((name) => (
        <div key={name}>
          <div className="catalogo-box" style={{ borderRadius: cssVar(name) }} />
          <TokenMeta name={name} />
        </div>
      ))}
      {SHADOWS.map((name) => (
        <div key={name}>
          <div
            className="catalogo-box"
            style={{ borderRadius: cssVar('radius-md'), boxShadow: cssVar(name) }}
          />
          <TokenMeta name={name} />
        </div>
      ))}
    </div>
  </section>
);
RaiosESombras.storyName = 'Raios e sombras';
