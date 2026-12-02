// @vitest-environment jsdom
import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  BottomSheet,
  Button,
  Carousel,
  FloatingPanel,
  Lightbox,
  Modal,
  SideDrawer,
  type SheetSnap,
} from '../index';
import { axeViolations } from '../test/axe';
import { resolveSheetSnap, resolveSwipe, stepSnap } from './gestures';

type DialogLike = (props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) => ReactNode;

function DialogExample({ Surface }: { Surface: DialogLike }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Abrir</Button>
      <Surface open={open} onOpenChange={setOpen} title="Ficha do imóvel">
        <Button variant="primary">Pedir visita</Button>
      </Surface>
    </>
  );
}

describe.each([
  ['Modal', Modal],
  ['SideDrawer', SideDrawer],
] as [string, DialogLike][])('%s', (_name, Surface) => {
  it('prende o foco, fecha com Esc e devolve o foco a quem abriu', async () => {
    const user = userEvent.setup();
    render(<DialogExample Surface={Surface} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);

    const dialog = await screen.findByRole('dialog', { name: 'Ficha do imóvel' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    // O foco dá a volta sem sair do diálogo.
    for (let presses = 0; presses < 4; presses += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(await axeViolations()).toEqual([]);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('o botão Fechar fecha e devolve o foco', async () => {
    const user = userEvent.setup();
    render(<DialogExample Surface={Surface} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe('SideDrawer ao lado do mapa', () => {
  it('sem modal, o resto da tela continua utilizável e clicar fora não fecha', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const outside = vi.fn();
    render(
      <>
        <Button onClick={outside}>Aproximar mapa</Button>
        <SideDrawer open onOpenChange={onOpenChange} title="Ficha" modal={false}>
          Conteúdo
        </SideDrawer>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Aproximar mapa' }));
    expect(outside).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('FloatingPanel', () => {
  it('é uma região nomeada', async () => {
    render(<FloatingPanel aria-label="Filtros">Comprar</FloatingPanel>);
    expect(screen.getByRole('region', { name: 'Filtros' })).toBeTruthy();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('BottomSheet', () => {
  function Example({ onChange }: { onChange?: (snap: SheetSnap) => void }) {
    const [snap, setSnap] = useState<SheetSnap>('peek');
    return (
      <BottomSheet
        label="Imóveis"
        snap={snap}
        onSnapChange={(next) => {
          onChange?.(next);
          setSnap(next);
        }}
        header={<Button variant="ghost">Filtros</Button>}
      >
        12 imóveis
      </BottomSheet>
    );
  }
  const sheet = () => screen.getByRole('region', { name: 'Imóveis' });

  it('a alça muda a altura por toque e por teclado, sem depender do gesto', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(sheet().dataset.snap).toBe('peek');
    await user.click(screen.getByRole('button', { name: 'Ampliar painel' }));
    expect(sheet().dataset.snap).toBe('half');
    await user.keyboard('{Enter}');
    expect(sheet().dataset.snap).toBe('full');
    const handle = screen.getByRole('button', { name: 'Reduzir painel' });
    expect(handle).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(sheet().dataset.snap).toBe('half');
    await user.keyboard('{Home}');
    expect(sheet().dataset.snap).toBe('peek');
    await user.keyboard('{End}');
    expect(sheet().dataset.snap).toBe('full');
    expect(await axeViolations()).toEqual([]);
  });

  it('botões do cabeçalho não mudam a altura', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('arrastar a alça para cima amplia', () => {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    render(<Example />);
    Object.defineProperty(sheet(), 'offsetHeight', { value: 760 });
    const grip = screen.getByRole('button', { name: 'Ampliar painel' }).parentElement!;
    // Arrasto lento (0,1 px/ms): decide a posição, não o arremesso.
    const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientY: number) => {
      const event = createEvent[type](grip, { pointerId: 1, clientY });
      Object.defineProperty(event, 'timeStamp', { value: (600 - clientY) * 10 });
      fireEvent(grip, event);
    };
    pointer('pointerDown', 600);
    pointer('pointerMove', 400);
    pointer('pointerMove', 330);
    expect(sheet().dataset.dragging).toBe('true');
    pointer('pointerUp', 330);
    // 200 px visíveis + 270 px arrastados = 470 px, mais perto de 60% (480 px).
    expect(sheet().dataset.snap).toBe('half');
    expect(sheet().dataset.dragging).toBeUndefined();
  });
});

describe('gestos', () => {
  it('a folha para na altura mais próxima e um arremesso muda uma altura', () => {
    expect(resolveSheetSnap(500, 0, 800, 'half')).toBe('half');
    expect(resolveSheetSnap(700, 0, 800, 'half')).toBe('full');
    expect(resolveSheetSnap(250, 0, 800, 'half')).toBe('peek');
    expect(resolveSheetSnap(490, -0.6, 800, 'half')).toBe('full');
    expect(resolveSheetSnap(470, 0.6, 800, 'half')).toBe('peek');
    expect(resolveSheetSnap(760, -2, 800, 'full')).toBe('full');
    expect(stepSnap('peek', -1)).toBe('peek');
  });

  it('deslize curto e lento não troca de foto', () => {
    expect(resolveSwipe(-30, -0.1, 400)).toBe(0);
    expect(resolveSwipe(-120, -0.1, 400)).toBe(1);
    expect(resolveSwipe(120, 0.1, 400)).toBe(-1);
    expect(resolveSwipe(-30, -0.9, 400)).toBe(1);
    expect(resolveSwipe(3, 2, 400)).toBe(0);
  });
});

describe('Lightbox', () => {
  const images = ['Sala', 'Cozinha', 'Quarto'].map((room) => ({
    src: `data:image/svg+xml,${room}`,
    alt: `${room} do apartamento`,
    caption: room,
  }));
  function Example() {
    const [open, setOpen] = useState(false);
    const [index, setIndex] = useState(0);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Ver fotos</Button>
        <Lightbox
          label="Fotos do imóvel"
          open={open}
          onOpenChange={setOpen}
          images={images}
          index={index}
          onIndexChange={setIndex}
        />
      </>
    );
  }
  const openGallery = async (user: ReturnType<typeof userEvent.setup>) => {
    render(<Example />);
    await user.click(screen.getByRole('button', { name: 'Ver fotos' }));
    return screen.findByRole('dialog', { name: 'Fotos do imóvel' });
  };

  it('navega por setas do teclado e botões, com contador e legenda', async () => {
    const user = userEvent.setup();
    const dialog = await openGallery(user);
    expect(screen.getByRole('img', { name: 'Sala do apartamento' })).toBeTruthy();
    expect(dialog.textContent).toContain('Foto 1 de 3');
    expect(
      screen.getByRole('button', { name: 'Foto anterior' }).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(await axeViolations()).toEqual([]);

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('img', { name: 'Cozinha do apartamento' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Próxima foto' }));
    expect(dialog.textContent).toContain('Foto 3 de 3');
    expect(dialog.textContent).toContain('Quarto');
    await user.keyboard('{ArrowRight}');
    expect(dialog.textContent).toContain('Foto 3 de 3');
    await user.keyboard('{Home}');
    expect(dialog.textContent).toContain('Foto 1 de 3');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ver fotos' })).toHaveFocus());
  });

  it('deslizar troca de foto; pinça e botões dão zoom', async () => {
    const user = userEvent.setup();
    const dialog = await openGallery(user);
    const stage = screen.getByRole('img').parentElement!;
    Object.defineProperty(stage, 'clientWidth', { value: 400 });

    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 300, clientY: 200 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 150, clientY: 205 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 150, clientY: 205 });
    expect(dialog.textContent).toContain('Foto 2 de 3');

    const image = () => screen.getByRole('img');
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 150, clientY: 200 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 250, clientY: 200 });
    fireEvent.pointerMove(stage, { pointerId: 2, clientX: 400, clientY: 200 });
    expect(image().style.transform).toContain('scale(2.5)');
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 400, clientY: 200 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 150, clientY: 200 });
    // Com zoom, soltar não troca de foto.
    expect(dialog.textContent).toContain('Foto 2 de 3');

    await user.click(screen.getByRole('button', { name: 'Afastar' }));
    await user.click(screen.getByRole('button', { name: 'Afastar' }));
    expect(image().style.transform).toContain('scale(1)');
    await user.click(screen.getByRole('button', { name: 'Aproximar' }));
    expect(image().style.transform).toContain('scale(2)');
  });
});

describe('Carousel', () => {
  it('a faixa recebe foco e os botões rolam uma página', async () => {
    const user = userEvent.setup();
    const scrollBy = vi.fn();
    Object.assign(Element.prototype, { scrollBy });
    const widths = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (
      this: Element,
    ) {
      return this.getAttribute('role') === 'region' ? 1200 : 0;
    });
    const clients = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: Element,
    ) {
      return this.getAttribute('role') === 'region' ? 400 : 0;
    });
    render(
      <Carousel label="Imóveis">
        <span>Casa</span>
        <span>Apartamento</span>
      </Carousel>,
    );
    const track = screen.getByRole('region', { name: 'Imóveis' });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await user.tab();
    expect(track).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Anterior' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 360 });
    expect(await axeViolations()).toEqual([]);
    widths.mockRestore();
    clients.mockRestore();
  });
});
