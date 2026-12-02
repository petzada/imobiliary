import type { Story } from '@ladle/react';
import {
  Card,
  EmptyState,
  ErrorState,
  FloatingPanel,
  NoPermission,
  OfflineBanner,
  Tag,
  Truncate,
} from '../index';
import { calendarIcon } from '../icons';

export default { title: 'Estados' };

const LONG_NAME = 'Residencial Parque das Nações Unidas e Jardim Bela Vista, torre 2';
const LONG_ADDRESS =
  'Avenida Presidente Juscelino Kubitschek de Oliveira, 12.450, bloco B, apartamento 1.204, Vila Assunção, Santo André';
const LONG_TITLE =
  'Nenhum imóvel em São Bernardo do Campo, Santo André ou São Caetano do Sul com esses filtros';
const noop = () => {};

export const Vazio: Story = () => (
  <section>
    <h1 className="ui-text-heading">EmptyState</h1>
    <div className="catalogo-grid-wide">
      <Card>
        <EmptyState
          title="Nenhum imóvel com esses filtros"
          action={{ label: 'Limpar filtros', onClick: noop }}
        />
      </Card>
      <Card>
        <EmptyState icon={calendarIcon} title="Nenhuma visita" />
      </Card>
      <Card>
        <EmptyState title={LONG_TITLE} action={{ label: 'Limpar filtros', onClick: noop }} />
      </Card>
    </div>
  </section>
);
Vazio.storyName = 'EmptyState';

export const Erro: Story = () => (
  <section>
    <h1 className="ui-text-heading">ErrorState</h1>
    <div className="catalogo-grid-wide">
      <Card>
        <ErrorState onRetry={noop} />
      </Card>
      <Card>
        <ErrorState title="Foto indisponível" />
      </Card>
      <Card>
        <ErrorState title={`Não foi possível carregar as fotos de ${LONG_NAME}`} onRetry={noop} />
      </Card>
    </div>
  </section>
);
Erro.storyName = 'ErrorState';

export const SemPermissao: Story = () => (
  <section>
    <h1 className="ui-text-heading">NoPermission</h1>
    <div className="catalogo-grid-wide">
      <Card>
        <NoPermission />
      </Card>
      <Card>
        <NoPermission
          title="Só quem administra a imobiliária vê a equipe"
          action={{ label: 'Voltar ao início', onClick: noop }}
        />
      </Card>
    </div>
  </section>
);
SemPermissao.storyName = 'NoPermission';

export const TelaInteira: Story = () => <ErrorState size="page" headingLevel={1} onRetry={noop} />;
TelaInteira.storyName = 'Tela inteira';

export const Offline: Story = () => (
  <section className="catalogo-tall catalogo-banner">
    <h1 className="ui-text-heading">OfflineBanner</h1>
    <OfflineBanner offline />
  </section>
);
Offline.storyName = 'OfflineBanner';

export const OfflineLongo: Story = () => (
  <section className="catalogo-tall catalogo-banner">
    <h1 className="ui-text-heading">OfflineBanner</h1>
    <OfflineBanner offline message="Sem conexão. Mostrando os imóveis salvos na última visita" />
  </section>
);
OfflineLongo.storyName = 'OfflineBanner longo';

export const ConteudoLongo: Story = () => (
  <section>
    <h1 className="ui-text-heading">Nomes e endereços</h1>
    <div className="catalogo-grid-wide">
      <Card>
        <Tag kind="venda" />
        <p className="ui-text-body-lg">
          <Truncate>Casa no Jardim</Truncate>
        </p>
        <p className="ui-text-caption ui-text-secondary">
          <Truncate lines={2}>Rua das Figueiras, 1200, Jardim, Santo André</Truncate>
        </p>
      </Card>
      <Card>
        <Tag kind="locacao" />
        <p className="ui-text-body-lg">
          <Truncate>{LONG_NAME}</Truncate>
        </p>
        <p className="ui-text-caption ui-text-secondary">
          <Truncate lines={2}>{LONG_ADDRESS}</Truncate>
        </p>
      </Card>
      <FloatingPanel aria-label="Ficha com nome longo">
        <h2 className="ui-text-subheading">{LONG_NAME}</h2>
        <p className="ui-text-body-sm ui-text-secondary">{LONG_ADDRESS}</p>
      </FloatingPanel>
      <FloatingPanel aria-label="Texto sem espaços">
        <h2 className="ui-text-subheading">Edifício</h2>
        <p className="ui-text-body-sm ui-text-secondary ui-break">
          imobiliaria.com.br/imoveis/apartamento-3-quartos-vila-assuncao-santo-andre-1204
        </p>
      </FloatingPanel>
    </div>
  </section>
);
ConteudoLongo.storyName = 'Conteúdo longo';

export const RegrasDeTexto: Story = () => (
  <section>
    <h1 className="ui-text-heading">Regras de texto</h1>
    <ul className="catalogo-stack ui-text-body">
      <li>Um título grande por bloco, em peso 300.</li>
      <li>Sem subtítulo e sem parágrafo explicativo.</li>
      <li>Rótulos curtos e concretos: “Pedir visita”.</li>
      <li>Em lista e card, nome em 1 linha e endereço em 2.</li>
      <li>Na ficha, o texto aparece inteiro e quebra linha.</li>
    </ul>
  </section>
);
RegrasDeTexto.storyName = 'Regras de texto';
