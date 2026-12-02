import type { Story } from '@ladle/react';
import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Chip,
  Field,
  Input,
  SegmentedControl,
  Select,
  Skeleton,
  Spinner,
  Tag,
  Textarea,
  ToastProvider,
  Tooltip,
  useToast,
} from '../index';

export default { title: 'Primitivos' };

const LONG_NAME = 'Residencial Parque das Nações Unidas e Jardim Bela Vista, torre 2';
const LONG_ADDRESS =
  'Avenida Presidente Juscelino Kubitschek de Oliveira, 12.450, bloco B, apartamento 1.204, Vila Assunção, Santo André';
const TYPES = [
  { value: 'casa', label: 'Casa' },
  { value: 'apartamento', label: 'Apartamento' },
  { value: 'terreno', label: 'Terreno' },
  { value: 'comercial', label: 'Sala comercial em condomínio com portaria 24 horas' },
];

export const Botoes: Story = () => (
  <section>
    <h1 className="ui-text-heading">Button</h1>
    <div className="catalogo-row">
      <Button variant="primary">Pedir visita</Button>
      <Button>Ver localização exata</Button>
      <Button variant="ghost">Compartilhar</Button>
    </div>
    <div className="catalogo-row">
      <Button variant="primary" disabled>
        Pedir visita
      </Button>
      <Button disabled>Ver localização exata</Button>
      <Button variant="ghost" disabled>
        Compartilhar
      </Button>
    </div>
    <div className="catalogo-stack">
      <Button variant="primary">Falar com o corretor sobre o {LONG_NAME}</Button>
    </div>
  </section>
);
Botoes.storyName = 'Button';

export const Segmentado: Story = () => {
  const [deal, setDeal] = useState('venda');
  const [rooms, setRooms] = useState('2');
  return (
    <section>
      <h1 className="ui-text-heading">SegmentedControl</h1>
      <div className="catalogo-row">
        <SegmentedControl
          label="Tipo de negócio"
          value={deal}
          onValueChange={setDeal}
          options={[
            { value: 'venda', label: 'Comprar' },
            { value: 'locacao', label: 'Alugar' },
          ]}
        />
        <SegmentedControl
          label="Quartos"
          value={rooms}
          onValueChange={setRooms}
          options={['1', '2', '3', '4+'].map((value) => ({ value, label: value }))}
        />
        <SegmentedControl
          label="Vista (desabilitado)"
          value="mapa"
          onValueChange={() => {}}
          disabled
          options={[
            { value: 'mapa', label: 'Mapa' },
            { value: 'lista', label: 'Lista' },
          ]}
        />
      </div>
    </section>
  );
};
Segmentado.storyName = 'SegmentedControl';

export const Chips: Story = () => {
  const [on, setOn] = useState<Record<string, boolean>>({ 'Aceita pet': true });
  return (
    <section>
      <h1 className="ui-text-heading">Chip</h1>
      <div className="catalogo-row">
        {['Aceita pet', 'Mobiliado', 'Com vaga', 'Perto do metrô', 'Piscina'].map((label) => (
          <Chip
            key={label}
            pressed={Boolean(on[label])}
            onPressedChange={(pressed) => setOn({ ...on, [label]: pressed })}
          >
            {label}
          </Chip>
        ))}
        <Chip pressed={false} onPressedChange={() => {}} disabled>
          Indisponível
        </Chip>
      </div>
    </section>
  );
};
Chips.storyName = 'Chip';

export const Campos: Story = () => (
  <section>
    <h1 className="ui-text-heading">Campos</h1>
    <div className="catalogo-grid-wide">
      <div className="catalogo-stack">
        <Field label="Nome">
          <Input placeholder="Como você se chama" autoComplete="name" />
        </Field>
        <Field label="Endereço">
          <Input defaultValue={LONG_ADDRESS} />
        </Field>
        <Field label="Tipo de imóvel">
          <Select options={TYPES} placeholder="Escolha" />
        </Field>
        <Field label="Mensagem">
          <Textarea placeholder="Escreva para o corretor" />
        </Field>
        <Checkbox defaultChecked>Quero receber novidades deste imóvel</Checkbox>
        <Checkbox>Li e aceito os termos de uso e a política de privacidade do {LONG_NAME}</Checkbox>
      </div>
      <div className="catalogo-stack">
        <Field label="E-mail" error="Informe um e-mail válido">
          <Input type="email" defaultValue="ana@" autoComplete="email" />
        </Field>
        <Field label="Tipo de imóvel" error="Escolha um tipo">
          <Select options={TYPES} placeholder="Escolha" />
        </Field>
        <Field label="Mensagem" error="Escreva uma mensagem com pelo menos 10 letras">
          <Textarea defaultValue="Oi" />
        </Field>
        <Checkbox error="Aceite para continuar">Aceito os termos</Checkbox>
        <Field label="CRECI (desabilitado)">
          <Input defaultValue="123456-F" disabled />
        </Field>
        <Field label="Cidade (desabilitado)">
          <Select options={[{ value: 'sa', label: 'Santo André' }]} defaultValue="sa" disabled />
        </Field>
        <Checkbox disabled>Destaque indisponível</Checkbox>
      </div>
    </div>
  </section>
);

export const SelectAberto: Story = () => (
  <section className="catalogo-tall">
    <h1 className="ui-text-heading">Select aberto</h1>
    <div className="catalogo-stack">
      <Field label="Tipo de imóvel">
        <Select options={TYPES} defaultValue="apartamento" defaultOpen />
      </Field>
    </div>
  </section>
);
SelectAberto.storyName = 'Select aberto';

export const CardETag: Story = () => (
  <section>
    <h1 className="ui-text-heading">Card e Tag</h1>
    <div className="catalogo-row">
      <Tag kind="venda" />
      <Tag kind="locacao" />
    </div>
    <div className="catalogo-grid-wide">
      <Card>
        <Tag kind="venda" />
        <p className="ui-text-body-lg ui-num">R$ 1.250.000</p>
        <p className="ui-text-caption ui-text-secondary">3 quartos · 2 vagas · 128 m²</p>
      </Card>
      <Card>
        <Tag kind="locacao" />
        <p className="ui-text-body-lg">{LONG_NAME}</p>
        <p className="ui-text-caption ui-text-secondary">{LONG_ADDRESS}</p>
      </Card>
    </div>
  </section>
);
CardETag.storyName = 'Card e Tag';

function ToastDemo() {
  const toast = useToast();
  const undo = () => toast('Imóvel restaurado');
  useEffect(() => {
    toast('Imóvel na lixeira', { action: { label: 'Desfazer', onClick: undo }, duration: 600000 });
    // Só na abertura da página do catálogo.
  }, []);
  return (
    <div className="catalogo-row">
      <Button onClick={() => toast('Link copiado')}>Copiar link</Button>
      <Button
        onClick={() => toast('Imóvel na lixeira', { action: { label: 'Desfazer', onClick: undo } })}
      >
        Excluir imóvel
      </Button>
      <Button onClick={() => toast(`As fotos de ${LONG_NAME} foram enviadas e estão em análise`)}>
        Aviso longo
      </Button>
    </div>
  );
}

export const Toasts: Story = () => (
  <section className="catalogo-tall">
    <h1 className="ui-text-heading">Toast</h1>
    <ToastProvider>
      <ToastDemo />
    </ToastProvider>
  </section>
);
Toasts.storyName = 'Toast';

export const Dicas: Story = () => (
  <section>
    <h1 className="ui-text-heading">Tooltip</h1>
    <div className="catalogo-row catalogo-pad">
      <Tooltip label="Copiar link do imóvel" defaultOpen>
        <Button variant="ghost">Compartilhar</Button>
      </Tooltip>
      <Tooltip label="Distância em linha reta até a estação Prefeito Celso Daniel, sem considerar o trajeto a pé">
        <Button variant="ghost">900 m do trem</Button>
      </Tooltip>
    </div>
  </section>
);
Dicas.storyName = 'Tooltip';

export const Carregando: Story = () => (
  <section>
    <h1 className="ui-text-heading">Skeleton e Spinner</h1>
    <div className="catalogo-row">
      <Spinner />
      <Spinner label="Enviando fotos" />
    </div>
    <div className="catalogo-stack" aria-busy="true">
      <Card>
        <Skeleton shape="block" />
        <p className="ui-text-body-lg">
          <Skeleton width="60%" />
        </p>
        <p className="ui-text-caption">
          <Skeleton />
        </p>
      </Card>
    </div>
  </section>
);
Carregando.storyName = 'Skeleton e Spinner';
