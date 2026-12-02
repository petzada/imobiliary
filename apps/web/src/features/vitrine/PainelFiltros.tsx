// Painel de filtros (RF-20). Só entra por `import()`, ao tocar em "Filtros": cada mudança vai
// para a URL e a lista e o mapa atrás respondem na hora; o botão mostra quantos imóveis sobram.
import type { Filters, ListingCard, SortOrder } from '@imobiliary/shared/contracts';
import { LISTING_TYPE_LABELS, SORT_LABELS } from '@imobiliary/shared/format';
import { Button, Chip, Field, Input, Modal, SegmentedControl, Select } from '@imobiliary/ui';
import { ORDENS, TIPOS } from './filtros';
import { textos } from './textos';
import { textosPainel } from './textos-painel';

export interface FiltrosProps {
  imoveis: ListingCard[];
  filtros: Filters;
  /** Imóveis que passam nos filtros atuais. */
  total: number;
  onFiltros: (filtros: Filters) => void;
  onFechar: () => void;
}

const t = { ...textos.filtros, ...textosPainel };
const TODOS = 'todos';
const MINIMOS = ['0', '1', '2', '3', '4'] as const;
const unicos = (valores: string[]) => [...new Set(valores)].sort((a, b) => a.localeCompare(b));
const alternar = <T,>(lista: T[] | undefined, item: T): T[] | undefined => {
  const nova = lista?.includes(item) ? lista.filter((x) => x !== item) : [...(lista ?? []), item];
  return nova.length ? nova : undefined;
};
/** Campo vazio ou inválido tira o filtro. */
const numero = (texto: string): number | undefined => {
  const valor = Number(texto.replace(/\D/g, ''));
  return texto.trim() && Number.isInteger(valor) && valor > 0 ? valor : undefined;
};

export default function Filtros({ imoveis, filtros, total, onFiltros, onFechar }: FiltrosProps) {
  const mudar = (parte: Partial<Filters>) => onFiltros({ ...filtros, ...parte });
  const cidades = unicos(imoveis.map((i) => i.localizacao.cidade));
  const bairros = unicos(
    imoveis
      .filter((i) => !filtros.cidade || i.localizacao.cidade === filtros.cidade)
      .map((i) => i.localizacao.bairro),
  );
  const minimo = (rotulo: string, campo: 'quartosMin' | 'vagasMin') => (
    <fieldset className="vt-filtro">
      <legend>{rotulo}</legend>
      <SegmentedControl
        label={rotulo}
        options={MINIMOS.map((value) => ({
          value,
          label: value === '0' ? t.qualquer : `${value}+`,
        }))}
        value={String(filtros[campo] ?? 0) as (typeof MINIMOS)[number]}
        onValueChange={(valor) => mudar({ [campo]: Number(valor) || undefined })}
      />
    </fieldset>
  );
  const valor = (rotulo: string, campo: 'precoMin' | 'precoMax' | 'areaMin') => (
    <Field label={rotulo}>
      <Input
        inputMode="numeric"
        defaultValue={filtros[campo] ?? ''}
        // Ao limpar tudo, o campo volta a ficar vazio.
        key={`${campo}-${filtros[campo] === undefined}`}
        onChange={(evento) => mudar({ [campo]: numero(evento.target.value) })}
      />
    </Field>
  );

  return (
    <Modal open onOpenChange={(aberto) => aberto || onFechar()} title={t.titulo}>
      <div className="vt-filtros">
        <fieldset className="vt-filtro">
          <legend>{t.finalidade}</legend>
          <SegmentedControl
            label={t.finalidade}
            options={[
              { value: TODOS, label: t.todas },
              { value: 'venda', label: textos.finalidade.venda },
              { value: 'locacao', label: textos.finalidade.locacao },
            ]}
            value={filtros.finalidade ?? TODOS}
            onValueChange={(v) => mudar({ finalidade: v === TODOS ? undefined : v })}
          />
        </fieldset>
        <fieldset className="vt-filtro">
          <legend>{t.tipo}</legend>
          <div className="vt-chips">
            {TIPOS.map((tipo) => (
              <Chip
                key={tipo}
                pressed={filtros.tipos?.includes(tipo) ?? false}
                onPressedChange={() => mudar({ tipos: alternar(filtros.tipos, tipo) })}
              >
                {LISTING_TYPE_LABELS[tipo]}
              </Chip>
            ))}
          </div>
        </fieldset>
        {cidades.length > 1 && (
          <Field label={t.cidade}>
            <Select
              options={[
                { value: TODOS, label: t.todas },
                ...cidades.map((c) => ({ value: c, label: c })),
              ]}
              value={filtros.cidade ?? TODOS}
              onValueChange={(c) =>
                mudar({ cidade: c === TODOS ? undefined : c, bairros: undefined })
              }
            />
          </Field>
        )}
        <fieldset className="vt-filtro">
          <legend>{t.bairro}</legend>
          <div className="vt-chips">
            {bairros.map((bairro) => (
              <Chip
                key={bairro}
                pressed={filtros.bairros?.includes(bairro) ?? false}
                onPressedChange={() => mudar({ bairros: alternar(filtros.bairros, bairro) })}
              >
                {bairro}
              </Chip>
            ))}
          </div>
        </fieldset>
        <div className="vt-par">
          {valor(t.precoMin, 'precoMin')}
          {valor(t.precoMax, 'precoMax')}
        </div>
        {minimo(t.quartos, 'quartosMin')}
        {minimo(t.vagas, 'vagasMin')}
        {valor(t.area, 'areaMin')}
        <Field label={t.ordem}>
          <Select
            options={ORDENS.map((ordem) => ({ value: ordem, label: SORT_LABELS[ordem] }))}
            value={filtros.ordem ?? 'relevancia'}
            onValueChange={(ordem) =>
              mudar({ ordem: ordem === 'relevancia' ? undefined : (ordem as SortOrder) })
            }
          />
        </Field>
        <div className="vt-filtros-acoes">
          <Button variant="ghost" onClick={() => onFiltros({})}>
            {t.limpar}
          </Button>
          <Button variant="primary" onClick={onFechar}>
            {t.ver(total)}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
