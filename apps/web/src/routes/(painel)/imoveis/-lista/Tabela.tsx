// Linhas da carteira com papéis de tabela (RNF-40): o leitor de tela conhece o total e a
// posição de cada linha mesmo com só uma janela delas no DOM.
import type { ListingSummary } from '@imobiliary/shared/contracts';
import {
  formatBRL,
  formatDate,
  formatPrice,
  LISTING_STATUS_LABELS,
} from '@imobiliary/shared/format';
import { diasNaLixeira, precisaConfirmar } from '@imobiliary/shared/lifecycle';
import {
  alertIcon,
  Checkbox,
  ellipsisIcon,
  Icon,
  IconButton,
  imageIcon,
  mapPinIcon,
  Tag,
  Truncate,
} from '@imobiliary/ui';
import { memo } from 'react';

import { rotaDoImovel, textos } from './textos';
import { useJanela, useLargo } from './useJanela';

/** As mesmas alturas do `imoveis.css`. */
export const ALTURA_TABELA = 72;
export const ALTURA_LISTA = 148;

export const nomeDoImovel = (item: ListingSummary) =>
  item.titulo?.trim() || `${textos.semTitulo} ${item.codigo}`;

const Oculto = ({ children }: { children: string }) => (
  <span className="imoveis-oculto">{children}</span>
);

interface PropsDaLinha {
  item: ListingSummary;
  indice: number;
  altura: number;
  marcado: boolean;
  editavel: boolean;
  naLixeira: boolean;
  onMarcar: (id: string, ligado: boolean) => void;
  onAbrir: (item: ListingSummary) => void;
}

const Linha = memo(function Linha({
  item,
  indice,
  altura,
  marcado,
  editavel,
  naLixeira,
  onMarcar,
  onAbrir,
}: PropsDaLinha) {
  const nome = nomeDoImovel(item);
  const parado = !naLixeira && precisaConfirmar(item);
  const local = [item.codigo, item.bairro, item.cidade].filter(Boolean).join(' · ');
  const preco =
    item.preco === null
      ? textos.semPreco
      : item.finalidade
        ? formatPrice(item.preco, item.finalidade)
        : formatBRL(item.preco);
  return (
    <div
      role="row"
      aria-rowindex={indice + 2}
      className="imoveis-linha"
      data-marcado={marcado || undefined}
      style={{ top: indice * altura, height: altura }}
    >
      <div role="cell" className="imoveis-c-sel">
        <Checkbox
          checked={marcado}
          disabled={!editavel}
          onCheckedChange={(ligado) => onMarcar(item.id, ligado)}
        >
          <Oculto>{textos.selecionar(nome)}</Oculto>
        </Checkbox>
      </div>
      <div role="cell" className="imoveis-c-capa">
        {item.capaUrl ? (
          <img src={item.capaUrl} alt="" loading="lazy" decoding="async" width={64} height={48} />
        ) : (
          <span className="imoveis-sem-capa">
            <Icon icon={imageIcon} />
          </span>
        )}
      </div>
      <div role="cell" className="imoveis-c-imovel">
        {naLixeira ? (
          <span className="imoveis-nome">
            <Truncate>{nome}</Truncate>
          </span>
        ) : (
          <a className="imoveis-nome" href={rotaDoImovel(item.id)}>
            <Truncate>{nome}</Truncate>
          </a>
        )}
        <span className="imoveis-sub">
          {item.finalidade && <Tag kind={item.finalidade} />}
          <Truncate>{local}</Truncate>
          {item.precisaLocalizacao && (
            <span className="imoveis-alerta">
              <Icon icon={mapPinIcon} size="sm" />
              {textos.fila}
            </span>
          )}
        </span>
      </div>
      <div role="cell" className="imoveis-c-status">
        <span className="imoveis-status" data-status={item.status}>
          {LISTING_STATUS_LABELS[item.status]}
        </span>
      </div>
      <div role="cell" className="imoveis-c-preco">
        {preco}
      </div>
      <div role="cell" className="imoveis-c-atualizado" data-parado={parado || undefined}>
        <span className="imoveis-rotulo">
          {item.excluidoEm ? textos.colunaSaiEm : textos.atualizado}{' '}
        </span>
        {item.excluidoEm
          ? textos.dias(diasNaLixeira(item.excluidoEm))
          : formatDate(item.atualizadoEm)}
        {parado && (
          <span className="imoveis-alerta">
            <Icon icon={alertIcon} size="sm" />
            {textos.confirmarCurto}
            <Oculto>{` ${textos.disponibilidade}`}</Oculto>
          </span>
        )}
      </div>
      <div role="cell" className="imoveis-c-leads">
        {item.leads30d}
        <span className="imoveis-rotulo"> {textos.palavraLeads(item.leads30d)}</span>
      </div>
      <div role="cell" className="imoveis-c-acoes">
        {editavel && (
          <IconButton
            icon={ellipsisIcon}
            label={textos.acoesDe(nome)}
            onClick={() => onAbrir(item)}
          />
        )}
      </div>
    </div>
  );
});

export function Tabela({
  itens,
  marcados,
  naLixeira,
  editavel,
  onMarcar,
  onMarcarTodos,
  onAbrir,
}: {
  itens: ListingSummary[];
  marcados: ReadonlySet<string>;
  naLixeira: boolean;
  editavel: (item: ListingSummary) => boolean;
  onMarcar: PropsDaLinha['onMarcar'];
  onMarcarTodos: (ligado: boolean) => void;
  onAbrir: PropsDaLinha['onAbrir'];
}) {
  const altura = useLargo() ? ALTURA_TABELA : ALTURA_LISTA;
  const { ref, inicio, fim } = useJanela(itens.length, altura);
  const marcaveis = itens.filter(editavel);
  const todos = marcaveis.length > 0 && marcaveis.every((item) => marcados.has(item.id));

  return (
    <div
      role="table"
      className="imoveis-tabela"
      aria-label={textos.titulo}
      aria-rowcount={itens.length + 1}
    >
      <div role="rowgroup">
        <div role="row" aria-rowindex={1} className="imoveis-linha imoveis-cabeca">
          <div role="columnheader" className="imoveis-c-sel">
            <Checkbox
              checked={todos}
              disabled={marcaveis.length === 0}
              onCheckedChange={onMarcarTodos}
            >
              <Oculto>{textos.selecionarTodos}</Oculto>
            </Checkbox>
          </div>
          <div role="columnheader" className="imoveis-c-capa">
            <Oculto>{textos.colunaCapa}</Oculto>
          </div>
          <div role="columnheader" className="imoveis-c-imovel">
            {textos.colunaImovel}
          </div>
          <div role="columnheader" className="imoveis-c-status">
            {textos.colunaStatus}
          </div>
          <div role="columnheader" className="imoveis-c-preco">
            {textos.colunaPreco}
          </div>
          <div role="columnheader" className="imoveis-c-atualizado">
            {naLixeira ? textos.colunaSaiEm : textos.colunaAtualizado}
          </div>
          <div role="columnheader" className="imoveis-c-leads">
            {textos.colunaLeads}
          </div>
          <div role="columnheader" className="imoveis-c-acoes">
            <Oculto>{textos.colunaAcoes}</Oculto>
          </div>
        </div>
      </div>
      <div
        role="rowgroup"
        ref={ref}
        className="imoveis-corpo"
        style={{ height: itens.length * altura }}
      >
        {itens.slice(inicio, fim).map((item, k) => (
          <Linha
            key={item.id}
            item={item}
            indice={inicio + k}
            altura={altura}
            marcado={marcados.has(item.id)}
            editavel={editavel(item)}
            naLixeira={naLixeira}
            onMarcar={onMarcar}
            onAbrir={onAbrir}
          />
        ))}
      </div>
    </div>
  );
}
