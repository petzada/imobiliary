// Lista de imóveis (T10, E10-01): tabela no desktop, lista no celular, sempre virtualizada.
// Os filtros moram na URL; cada ação grava no servidor e recarrega a lista.
import type { ListingSummary } from '@imobiliary/shared/contracts';
import { LISTING_STATUS_LABELS } from '@imobiliary/shared/format';
import { ehConfirmavel } from '@imobiliary/shared/lifecycle';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  homeIcon,
  Modal,
  NoPermission,
  OfflineBanner,
  Select,
  Skeleton,
  ToastProvider,
  trashIcon,
  useToast,
} from '@imobiliary/ui';
import {
  getRouteApi,
  useRouter,
  useRouterState,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';

import { isApiFailure } from '../../../../api-error';
import {
  listingsConfirmAvailable,
  listingsDuplicate,
  listingsRestore,
  listingsSetStatus,
  listingsTrash,
} from '../../../../server/listings/functions';
import { podeIrPara, type Destino, type Situacao } from '../../../../server/listings/regras';
import { ehGestor } from '../../../../server/org/papeis';
import { useHidratado } from '../../-auth/Tela';
import { SEM_CONEXAO } from '../../-auth/textos';
import { lerBusca, STATUS, temFiltro, type Busca } from './busca';
import { nomeDoImovel, Tabela } from './Tabela';
import { ROTA_NOVO, rotaDoImovel, textos } from './textos';

const rota = getRouteApi('/(painel)/imoveis/');

/** Limite de ids por chamada no contrato. */
const LOTE = 200;
const TODAS = 'todas';

const situacao = (item: ListingSummary): Situacao => ({
  status: item.status,
  finalidade: item.finalidade,
  excluido: item.excluidoEm !== null,
});

async function emLotes(ids: string[], chamar: (lote: string[]) => Promise<unknown>) {
  for (let i = 0; i < ids.length; i += LOTE) await chamar(ids.slice(i, i + LOTE));
}

function Moldura({ children, ocupada }: { children: ReactNode; ocupada?: boolean }) {
  const hidratado = useHidratado();
  return (
    <main
      className="imoveis"
      data-ok="painel/imoveis"
      data-pronto={(hidratado && !ocupada) || undefined}
      aria-busy={ocupada || undefined}
    >
      <OfflineBanner />
      {children}
    </main>
  );
}

function Topo({ cabeca }: { cabeca?: Ref<HTMLHeadingElement> }) {
  return (
    <header className="imoveis-topo">
      <h1 className="ui-text-heading-sm" tabIndex={-1} ref={cabeca}>
        {textos.titulo}
      </h1>
      <a className="ui-button" data-variant="primary" href={ROTA_NOVO}>
        {textos.novo}
      </a>
    </header>
  );
}

export function Carregando() {
  return (
    <Moldura ocupada>
      <Topo />
      <p className="imoveis-oculto" role="status">
        {textos.carregando}
      </p>
      <div className="imoveis-esqueleto">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} shape="block" width="100%" height={56} />
        ))}
      </div>
    </Moldura>
  );
}

export function Falha({ error }: ErrorComponentProps) {
  const router = useRouter();
  const semAcesso = isApiFailure(error) && error.body.code === 'sem_permissao';
  return (
    <Moldura>
      <Topo />
      {semAcesso ? (
        <NoPermission size="page" />
      ) : (
        <ErrorState size="page" onRetry={() => void router.invalidate()} />
      )}
    </Moldura>
  );
}

export function Tela() {
  return (
    <ToastProvider>
      <Lista />
    </ToastProvider>
  );
}

function Lista() {
  const { itens, total, pagina, porPagina } = rota.useLoaderData();
  const cru = rota.useSearch();
  const busca = useMemo(() => lerBusca(cru), [cru]);
  const navegar = rota.useNavigate();
  const { painel } = rota.useRouteContext();
  const router = useRouter();
  const avisar = useToast();
  const recarregando = useRouterState({ select: (estado) => estado.isLoading });
  const cabeca = useRef<HTMLHeadingElement>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [aberto, setAberto] = useState<ListingSummary | null>(null);
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);

  const gestor = painel?.atual ? ehGestor(painel.atual.papel) : false;
  const euId = painel?.sessao.userId;
  const editavel = useCallback(
    (item: ListingSummary) => gestor || item.responsavelId === euId,
    [gestor, euId],
  );
  const selecionados = itens.filter((item) => marcados.has(item.id));
  const naLixeira = busca.lixeira === true;

  const filtrar = (mudanca: Record<string, unknown>) => {
    setErro(undefined);
    void navegar({
      search: (antes) => lerBusca({ ...antes, ...mudanca, pagina: undefined }),
      replace: true,
    });
  };

  /** Grava, recarrega a lista e avisa; `desfazer` vira o botão do aviso (§8.1, item 8). */
  async function executar(
    pedido: () => Promise<unknown>,
    feito: string,
    desfazer?: () => Promise<unknown>,
  ) {
    setErro(undefined);
    setEnviando(true);
    try {
      await pedido();
      setAberto(null);
      setMarcados(new Set());
      await router.invalidate();
      // A linha que tinha o foco pode ter saído da lista.
      cabeca.current?.focus({ preventScroll: true });
      avisar(
        feito,
        desfazer && {
          action: {
            label: textos.desfazer,
            onClick: () => void executar(desfazer, textos.desfeito),
          },
        },
      );
    } catch (falha) {
      setAberto(null);
      setErro(isApiFailure(falha) ? falha.body.message : SEM_CONEXAO);
      // Um lote pode ter sido gravado antes da falha: a lista mostra o que ficou.
      await router.invalidate().catch(() => undefined);
    } finally {
      setEnviando(false);
    }
  }

  const idsPara = (alvos: ListingSummary[], destino: Destino, finalidade?: 'venda' | 'locacao') =>
    alvos
      .filter(
        (item) =>
          editavel(item) &&
          (!finalidade || item.finalidade === finalidade) &&
          podeIrPara(situacao(item), destino),
      )
      .map((item) => item.id);

  function mudar(alvos: ListingSummary[], destino: Destino) {
    const ids = idsPara(alvos, destino);
    if (!ids.length) return setErro(textos.nadaAMudar);
    void executar(
      () =>
        emLotes(ids, (lote) => listingsSetStatus({ data: { listingIds: lote, status: destino } })),
      textos.mudados(ids.length, destino),
    );
  }

  /** Vendido ou alugado, conforme a finalidade de cada imóvel. */
  function encerrar(alvos: ListingSummary[]) {
    const vendas = idsPara(alvos, 'vendido', 'venda');
    const locacoes = idsPara(alvos, 'alugado', 'locacao');
    if (!vendas.length && !locacoes.length) return setErro(textos.nadaAMudar);
    void executar(
      async () => {
        await emLotes(vendas, (lote) =>
          listingsSetStatus({ data: { listingIds: lote, status: 'vendido' } }),
        );
        await emLotes(locacoes, (lote) =>
          listingsSetStatus({ data: { listingIds: lote, status: 'alugado' } }),
        );
      },
      locacoes.length === 0
        ? textos.mudados(vendas.length, 'vendido')
        : vendas.length === 0
          ? textos.mudados(locacoes.length, 'alugado')
          : textos.encerrados(vendas.length + locacoes.length),
    );
  }

  function excluir(alvos: ListingSummary[]) {
    const ids = alvos.filter(editavel).map((item) => item.id);
    if (!ids.length) return setErro(textos.nadaAMudar);
    const desfazer = () => emLotes(ids, (lote) => listingsRestore({ data: { listingIds: lote } }));
    void executar(
      () => emLotes(ids, (lote) => listingsTrash({ data: { listingIds: lote } })),
      textos.naLixeira(ids.length),
      desfazer,
    );
  }

  function restaurar(alvos: ListingSummary[]) {
    const ids = alvos.filter(editavel).map((item) => item.id);
    if (!ids.length) return setErro(textos.nadaAMudar);
    void executar(
      () => emLotes(ids, (lote) => listingsRestore({ data: { listingIds: lote } })),
      textos.restaurados(ids.length),
    );
  }

  const confirmar = (item: ListingSummary) =>
    void executar(
      () => listingsConfirmAvailable({ data: { listingId: item.id } }),
      textos.confirmada,
    );

  const duplicar = (item: ListingSummary) =>
    void executar(() => listingsDuplicate({ data: { listingId: item.id } }), textos.copiaCriada);

  const marcar = useCallback((id: string, ligado: boolean) => {
    setMarcados((antes) => {
      const depois = new Set(antes);
      if (ligado) depois.add(id);
      else depois.delete(id);
      return depois;
    });
  }, []);
  const marcarTodos = (ligado: boolean) =>
    setMarcados(new Set(ligado ? itens.filter(editavel).map((item) => item.id) : []));

  function filtrarPagina(nova: number) {
    void navegar({ search: (antes) => lerBusca({ ...antes, pagina: nova }) });
    window.scrollTo({ top: 0 });
  }

  const ocupada = enviando || recarregando;
  return (
    <Moldura ocupada={ocupada}>
      <Topo cabeca={cabeca} />
      <Filtros busca={busca} itens={itens} onChange={filtrar} />
      {erro && (
        <p className="ui-error imoveis-erro" role="alert">
          {erro}
        </p>
      )}

      {itens.length === 0 ? (
        temFiltro(busca) ? (
          <EmptyState
            title={textos.vazioFiltrado}
            action={{ label: textos.limparFiltros, onClick: () => void navegar({ search: {} }) }}
          />
        ) : naLixeira ? (
          <EmptyState icon={trashIcon} title={textos.lixeiraVazia} />
        ) : (
          <EmptyState icon={homeIcon} title={textos.vazio} />
        )
      ) : (
        <Tabela
          itens={itens}
          marcados={marcados}
          naLixeira={naLixeira}
          editavel={editavel}
          onMarcar={marcar}
          onMarcarTodos={marcarTodos}
          onAbrir={setAberto}
        />
      )}

      {(total > itens.length || pagina > 1) && (
        <nav className="imoveis-paginas" aria-label={textos.paginas}>
          <span className="ui-text-secondary">{textos.mostrando(itens.length, total)}</span>
          {pagina > 1 && (
            <Button variant="ghost" onClick={() => filtrarPagina(pagina - 1)}>
              {textos.anterior}
            </Button>
          )}
          {pagina * porPagina < total && (
            <Button variant="ghost" onClick={() => filtrarPagina(pagina + 1)}>
              {textos.proxima}
            </Button>
          )}
        </nav>
      )}

      {selecionados.length > 0 && (
        <div className="imoveis-lote" role="region" aria-label={textos.lote}>
          <p className="imoveis-lote-total" role="status">
            {textos.selecionados(selecionados.length)}
          </p>
          {naLixeira ? (
            <Button disabled={ocupada} onClick={() => restaurar(selecionados)}>
              {textos.restaurar}
            </Button>
          ) : (
            <>
              <Button disabled={ocupada} onClick={() => mudar(selecionados, 'pausado')}>
                {textos.pausar}
              </Button>
              <Button disabled={ocupada} onClick={() => mudar(selecionados, 'publicado')}>
                {textos.reativar}
              </Button>
              <Button disabled={ocupada} onClick={() => encerrar(selecionados)}>
                {textos.vendidoOuAlugado}
              </Button>
              <Button disabled={ocupada} onClick={() => excluir(selecionados)}>
                {textos.excluir}
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setMarcados(new Set())}>
            {textos.limparSelecao}
          </Button>
        </div>
      )}

      <Modal
        open={aberto !== null}
        onOpenChange={(abrir) => !abrir && setAberto(null)}
        title={aberto ? nomeDoImovel(aberto) : textos.colunaAcoes}
      >
        {aberto && (
          <div className="imoveis-menu">
            {naLixeira ? (
              <Button disabled={ocupada} onClick={() => restaurar([aberto])}>
                {textos.restaurar}
              </Button>
            ) : (
              <>
                <a className="ui-button" href={rotaDoImovel(aberto.id)}>
                  {textos.editar}
                </a>
                {ehConfirmavel(aberto.status) && (
                  <Button disabled={ocupada} onClick={() => confirmar(aberto)}>
                    {textos.confirmar}
                  </Button>
                )}
                <Button disabled={ocupada} onClick={() => duplicar(aberto)}>
                  {textos.duplicar}
                </Button>
                {ACOES_DE_STATUS.filter(([destino]) => podeIrPara(situacao(aberto), destino)).map(
                  ([destino, rotulo]) => (
                    <Button
                      key={destino}
                      disabled={ocupada}
                      onClick={() => mudar([aberto], destino)}
                    >
                      {rotulo}
                    </Button>
                  ),
                )}
                <Button disabled={ocupada} onClick={() => excluir([aberto])}>
                  {textos.excluir}
                </Button>
              </>
            )}
          </div>
        )}
      </Modal>
    </Moldura>
  );
}

const ACOES_DE_STATUS: readonly (readonly [Destino, string])[] = [
  ['pausado', textos.pausar],
  ['publicado', textos.reativar],
  ['vendido', textos.vendido],
  ['alugado', textos.alugado],
];

function Filtros({
  busca,
  itens,
  onChange,
}: {
  busca: Busca;
  itens: ListingSummary[];
  onChange: (mudanca: Record<string, unknown>) => void;
}) {
  // As cidades vêm da própria lista; as já vistas ficam, para trocar de uma para outra.
  const [vistas, setVistas] = useState<string[]>([]);
  const cidades = useMemo(() => {
    const atuais = itens.flatMap((item) => (item.cidade ? [item.cidade] : []));
    const todas = new Set([...vistas, ...atuais, ...(busca.cidade ? [busca.cidade] : [])]);
    return [...todas].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [vistas, itens, busca.cidade]);
  useEffect(() => {
    setVistas((antes) => (antes.length === cidades.length ? antes : cidades));
  }, [cidades]);

  const comStatus = (status: (typeof STATUS)[number], ligado: boolean) => {
    const atual = new Set(busca.status ?? []);
    if (ligado) atual.add(status);
    else atual.delete(status);
    onChange({ status: [...atual] });
  };

  return (
    <div className="imoveis-filtros" role="group" aria-label={textos.filtros}>
      <div className="imoveis-chips">
        {STATUS.map((status) => (
          <Chip
            key={status}
            pressed={busca.status?.includes(status) ?? false}
            onPressedChange={(ligado) => comStatus(status, ligado)}
          >
            {LISTING_STATUS_LABELS[status]}
          </Chip>
        ))}
        <Chip pressed={busca.fila === true} onPressedChange={(fila) => onChange({ fila })}>
          {textos.fila}
        </Chip>
        <Chip pressed={busca.lixeira === true} onPressedChange={(lixeira) => onChange({ lixeira })}>
          {textos.lixeira}
        </Chip>
      </div>
      <div className="imoveis-selects">
        <Select
          aria-label={textos.finalidade}
          placeholder={textos.finalidade}
          value={busca.finalidade ?? ''}
          onValueChange={(finalidade) => onChange({ finalidade })}
          options={[
            { value: TODAS, label: textos.todas },
            { value: 'venda', label: textos.venda },
            { value: 'locacao', label: textos.locacao },
          ]}
        />
        <Select
          aria-label={textos.cidade}
          placeholder={textos.cidade}
          value={busca.cidade ?? ''}
          onValueChange={(cidade) => onChange({ cidade: cidade === TODAS ? undefined : cidade })}
          options={[
            { value: TODAS, label: textos.todas },
            ...cidades.map((cidade) => ({ value: cidade, label: cidade })),
          ]}
        />
      </div>
    </div>
  );
}
