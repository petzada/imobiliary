import type { Story } from '@ladle/react';
import { useState } from 'react';
import {
  BottomSheet,
  Button,
  Card,
  Carousel,
  Field,
  FloatingPanel,
  Input,
  Lightbox,
  Modal,
  SideDrawer,
  Tag,
  type LightboxImage,
  type SheetSnap,
} from '../index';

export default { title: 'Superfícies' };

const LONG_NAME = 'Residencial Parque das Nações Unidas e Jardim Bela Vista, torre 2';
const LONG_ADDRESS =
  'Avenida Presidente Juscelino Kubitschek de Oliveira, 12.450, bloco B, apartamento 1.204, Vila Assunção, Santo André';
const ROOMS = ['Sala', 'Cozinha', 'Quarto', 'Varanda com vista para o Parque Central', 'Fachada'];

/** Foto de exemplo desenhada em SVG, sem pedir nada a outro domínio. */
const photo = (name: string, ratio = 1.5) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${600 * ratio} 600">` +
      `<rect width="100%" height="100%" fill-opacity=".1"/>` +
      `<text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="40">${name}</text></svg>`,
  )}`;
const PHOTOS: LightboxImage[] = ROOMS.map((room, index) => ({
  src: photo(room, index === 2 ? 0.7 : 1.5),
  alt: `${room} do apartamento`,
  caption: room,
}));

function Listing({ long = false }: { long?: boolean }) {
  return (
    <>
      <Tag kind={long ? 'locacao' : 'venda'} />
      <p className="ui-text-body-lg ui-num">{long ? 'R$ 4.800 por mês' : 'R$ 1.250.000'}</p>
      <p className="ui-text-caption ui-text-secondary">
        {long ? LONG_ADDRESS : '3 quartos · 2 vagas · 128 m²'}
      </p>
    </>
  );
}

const Details = () => (
  <div className="catalogo-stack">
    {ROOMS.concat(ROOMS).map((room, index) => (
      <Card key={index}>
        <Listing long={index % 2 === 1} />
      </Card>
    ))}
  </div>
);

export const Painel: Story = () => (
  <section>
    <h1 className="ui-text-heading">FloatingPanel</h1>
    <div className="catalogo-map">
      <FloatingPanel aria-label="Imóvel em destaque">
        <Listing />
      </FloatingPanel>
      <FloatingPanel aria-label="Imóvel com endereço longo">
        <h2 className="ui-text-subheading">{LONG_NAME}</h2>
        <Listing long />
      </FloatingPanel>
    </div>
  </section>
);
Painel.storyName = 'FloatingPanel';

function ModalDemo({ initial = false, long = false }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="catalogo-tall">
      <h1 className="ui-text-heading">Modal</h1>
      <div className="catalogo-row">
        <Button onClick={() => setOpen(true)}>Ver perfil</Button>
      </div>
      <Modal open={open} onOpenChange={setOpen} title={long ? LONG_NAME : 'Marina Duarte'}>
        <div className="catalogo-stack">
          <p className="ui-text-body-sm">CRECI 123456-F</p>
          <Field label="Seu nome">
            <Input autoComplete="name" />
          </Field>
          {long && <Details />}
          <Button variant="primary">Falar com a corretora</Button>
        </div>
      </Modal>
    </section>
  );
}
export const ModalFechado: Story = () => <ModalDemo />;
ModalFechado.storyName = 'Modal';
export const ModalAberto: Story = () => <ModalDemo initial />;
ModalAberto.storyName = 'Modal aberto';
export const ModalLongoAberto: Story = () => <ModalDemo initial long />;
ModalLongoAberto.storyName = 'Modal longo aberto';

function DrawerDemo({ initial = false, modal = true }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="catalogo-tall">
      <h1 className="ui-text-heading">SideDrawer</h1>
      <div className="catalogo-row">
        <Button onClick={() => setOpen(true)}>Abrir ficha</Button>
      </div>
      <SideDrawer open={open} onOpenChange={setOpen} title={LONG_NAME} modal={modal}>
        <div className="catalogo-stack">
          <Button variant="primary">Pedir visita</Button>
          <Details />
        </div>
      </SideDrawer>
    </section>
  );
}
export const Gaveta: Story = () => <DrawerDemo />;
Gaveta.storyName = 'SideDrawer';
export const GavetaAberta: Story = () => <DrawerDemo initial />;
GavetaAberta.storyName = 'SideDrawer aberto';
export const GavetaSemBloqueio: Story = () => <DrawerDemo initial modal={false} />;
GavetaSemBloqueio.storyName = 'SideDrawer ao lado do mapa';

function SheetDemo({ initial }: { initial: SheetSnap }) {
  const [snap, setSnap] = useState<SheetSnap>(initial);
  return (
    <section className="catalogo-tall">
      <h1 className="ui-text-heading">BottomSheet</h1>
      <div className="catalogo-row">
        <Button onClick={() => setSnap('peek')}>25%</Button>
        <Button onClick={() => setSnap('half')}>60%</Button>
        <Button onClick={() => setSnap('full')}>95%</Button>
      </div>
      <BottomSheet
        label="Imóveis"
        snap={snap}
        onSnapChange={setSnap}
        header={<h2 className="ui-text-subheading">12 imóveis</h2>}
      >
        <Details />
      </BottomSheet>
    </section>
  );
}
export const Folha: Story = () => <SheetDemo initial="half" />;
Folha.storyName = 'BottomSheet';
export const FolhaBaixa: Story = () => <SheetDemo initial="peek" />;
FolhaBaixa.storyName = 'BottomSheet 25';
export const FolhaAlta: Story = () => <SheetDemo initial="full" />;
FolhaAlta.storyName = 'BottomSheet 95';

function LightboxDemo({ initial = false }) {
  const [open, setOpen] = useState(initial);
  const [index, setIndex] = useState(3);
  return (
    <section className="catalogo-tall">
      <h1 className="ui-text-heading">Lightbox</h1>
      <div className="catalogo-row">
        <Button onClick={() => setOpen(true)}>Ver fotos</Button>
      </div>
      <Lightbox
        label="Fotos do imóvel"
        open={open}
        onOpenChange={setOpen}
        images={PHOTOS}
        index={index}
        onIndexChange={setIndex}
      />
    </section>
  );
}
export const Galeria: Story = () => <LightboxDemo />;
Galeria.storyName = 'Lightbox';
export const GaleriaAberta: Story = () => <LightboxDemo initial />;
GaleriaAberta.storyName = 'Lightbox aberto';

export const Carrossel: Story = () => (
  <section>
    <h1 className="ui-text-heading">Carousel</h1>
    <Carousel label="Imóveis">
      {ROOMS.concat(ROOMS).map((room, index) => (
        <Card key={index} className="catalogo-slide">
          <Listing long={index === 1} />
        </Card>
      ))}
    </Carousel>
    <Carousel label="Um imóvel só">
      <Card className="catalogo-slide">
        <Listing />
      </Card>
    </Carousel>
  </section>
);
Carrossel.storyName = 'Carousel';
