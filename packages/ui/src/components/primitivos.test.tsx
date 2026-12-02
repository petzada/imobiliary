// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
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
import { axeViolations } from '../test/axe';

const TYPES = [
  { value: 'casa', label: 'Casa' },
  { value: 'apartamento', label: 'Apartamento' },
  { value: 'terreno', label: 'Terreno' },
];

describe('Button', () => {
  it('recebe foco por Tab e aciona com Enter e Espaço', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        Pedir visita
      </Button>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Pedir visita' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(await axeViolations()).toEqual([]);
  });

  it('desabilitado sai da ordem de Tab e não aciona', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <>
        <Button disabled onClick={onClick}>
          Salvar
        </Button>
        <Button variant="ghost">Cancelar</Button>
      </>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Salvar' }).getAttribute('type')).toBe('button');
  });
});

describe('SegmentedControl', () => {
  function Example() {
    const [value, setValue] = useState<'venda' | 'locacao'>('venda');
    return (
      <SegmentedControl
        label="Tipo de negócio"
        value={value}
        onValueChange={setValue}
        options={[
          { value: 'venda', label: 'Comprar' },
          { value: 'locacao', label: 'Alugar' },
        ]}
      />
    );
  }

  it('é um grupo de rádio nomeado: Tab entra na opção marcada e as setas trocam', async () => {
    const user = userEvent.setup();
    render(<Example />);
    expect(screen.getByRole('radiogroup', { name: 'Tipo de negócio' })).toBeTruthy();
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Comprar' })).toHaveFocus();
    // A tecla fica pressionada, como no uso real: o Radix marca a opção ao receber o foco.
    await user.keyboard('{ArrowRight>}');
    const alugar = screen.getByRole('radio', { name: 'Alugar' });
    expect(alugar).toHaveFocus();
    expect(alugar.getAttribute('aria-checked')).toBe('true');
    await user.keyboard('{/ArrowRight}{ArrowLeft>}');
    expect(screen.getByRole('radio', { name: 'Comprar' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Chip', () => {
  it('liga e desliga com Espaço e Enter e expõe aria-pressed', async () => {
    const user = userEvent.setup();
    function Example() {
      const [pressed, setPressed] = useState(false);
      return (
        <Chip pressed={pressed} onPressedChange={setPressed}>
          Aceita pet
        </Chip>
      );
    }
    render(<Example />);
    const chip = screen.getByRole('button', { name: 'Aceita pet' });
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    await user.tab();
    await user.keyboard(' ');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(await axeViolations()).toEqual([]);
    await user.keyboard('{Enter}');
    expect(chip.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('Field com Input e Textarea', () => {
  it('liga rótulo e controle e aceita digitação', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Field label="Nome">
          <Input name="nome" autoComplete="name" />
        </Field>
        <Field label="Mensagem">
          <Textarea name="mensagem" />
        </Field>
      </>,
    );
    await user.tab();
    await user.keyboard('Ana');
    expect(screen.getByLabelText<HTMLInputElement>('Nome').value).toBe('Ana');
    await user.tab();
    expect(screen.getByLabelText('Mensagem')).toHaveFocus();
    expect(screen.getByLabelText('Nome').getAttribute('aria-invalid')).toBeNull();
    expect(await axeViolations()).toEqual([]);
  });

  it('com erro marca aria-invalid e descreve o controle com a mensagem', async () => {
    render(
      <>
        <Field label="E-mail" error="Informe um e-mail válido">
          <Input type="email" name="email" autoComplete="email" />
        </Field>
        <Field label="Mensagem" error="Escreva uma mensagem">
          <Textarea />
        </Field>
      </>,
    );
    expect(
      screen.getByRole('textbox', { name: 'E-mail', description: 'Informe um e-mail válido' }),
    ).toBeTruthy();
    for (const name of ['E-mail', 'Mensagem']) {
      expect(screen.getByLabelText(name).getAttribute('aria-invalid')).toBe('true');
    }
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Select', () => {
  it('abre, navega e escolhe só com o teclado', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Field label="Tipo de imóvel">
        <Select options={TYPES} placeholder="Escolha" onValueChange={onValueChange} />
      </Field>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Tipo de imóvel' });
    await user.tab();
    expect(trigger).toHaveFocus();
    expect(await axeViolations()).toEqual([]);

    await user.keyboard('{Enter}');
    expect(await screen.findByRole('listbox')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('apartamento');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(trigger.textContent).toContain('Apartamento');
    expect(trigger).toHaveFocus();
  });

  it('fecha com Esc sem mudar o valor e mostra erro', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Field label="Tipo de imóvel" error="Escolha um tipo">
        <Select options={TYPES} placeholder="Escolha" onValueChange={onValueChange} />
      </Field>,
    );
    const trigger = screen.getByRole('combobox', {
      name: 'Tipo de imóvel',
      description: 'Escolha um tipo',
    });
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    await user.tab();
    await user.keyboard(' ');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(onValueChange).not.toHaveBeenCalled();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Checkbox', () => {
  it('marca com Espaço e pelo rótulo', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Checkbox onCheckedChange={onCheckedChange}>Aceito os termos</Checkbox>);
    const checkbox = screen.getByRole('checkbox', { name: 'Aceito os termos' });
    await user.tab();
    expect(checkbox).toHaveFocus();
    await user.keyboard(' ');
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByText('Aceito os termos'));
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
    expect(await axeViolations()).toEqual([]);
  });

  it('com erro fica inválido e descrito pela mensagem', async () => {
    render(<Checkbox error="Aceite para continuar">Aceito os termos</Checkbox>);
    const checkbox = screen.getByRole('checkbox', { description: 'Aceite para continuar' });
    expect(checkbox.getAttribute('aria-invalid')).toBe('true');
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Card, Tag, Skeleton e Spinner', () => {
  it('Tag diz venda ou locação em texto; o ponto é decorativo', async () => {
    render(
      <Card>
        <Tag kind="venda" />
        <Tag kind="locacao" />
      </Card>,
    );
    expect(screen.getByText('Venda')).toBeTruthy();
    expect(screen.getByText('Locação').dataset.kind).toBe('locacao');
    expect(await axeViolations()).toEqual([]);
  });

  it('Spinner anuncia o carregamento e Skeleton fica fora da leitura', async () => {
    const { container } = render(
      <>
        <Spinner />
        <Spinner label="Enviando fotos" />
        <Skeleton width={200} />
      </>,
    );
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Enviando fotos' })).toBeTruthy();
    expect(container.querySelector('.ui-skeleton')?.getAttribute('aria-hidden')).toBe('true');
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Toast', () => {
  function Example({ onUndo }: { onUndo: () => void }) {
    const toast = useToast();
    return (
      <Button
        onClick={() =>
          toast('Imóvel na lixeira', { action: { label: 'Desfazer', onClick: onUndo } })
        }
      >
        Excluir
      </Button>
    );
  }

  it('anuncia em região viva e a ação é alcançável por teclado', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    render(
      <ToastProvider>
        <Example onUndo={onUndo} />
      </ToastProvider>,
    );
    await user.tab();
    await user.keyboard('{Enter}');
    const live = await screen.findByRole('status');
    await waitFor(() => expect(live.textContent).toContain('Imóvel na lixeira'));
    expect(document.querySelector('.ui-toast')?.textContent).toContain('Imóvel na lixeira');
    expect(screen.getByRole('region', { name: /Avisos/ })).toBeTruthy();
    expect(await axeViolations()).toEqual([]);

    await user.keyboard('{F8}');
    await user.tab(); // o aviso
    await user.tab(); // a ação dele
    expect(screen.getByRole('button', { name: 'Desfazer' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onUndo).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText('Imóvel na lixeira')).toBeNull());
  });

  it('fecha com Esc', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Example onUndo={() => {}} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Excluir' }));
    await screen.findByText('Imóvel na lixeira');
    await user.keyboard('{F8}{Tab}{Escape}');
    await waitFor(() => expect(screen.queryByText('Imóvel na lixeira')).toBeNull());
  });
});

describe('Tooltip', () => {
  it('aparece ao focar pelo teclado, descreve o gatilho e fecha com Esc', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip label="Copiar link do imóvel">
        <Button variant="ghost">Compartilhar</Button>
      </Tooltip>,
    );
    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.tab();
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toBe('Copiar link do imóvel');
    expect(
      screen.getByRole('button', { name: 'Compartilhar', description: 'Copiar link do imóvel' }),
    ).toHaveFocus();
    expect(await axeViolations()).toEqual([]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });
});
