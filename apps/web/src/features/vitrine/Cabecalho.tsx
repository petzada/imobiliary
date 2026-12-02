// Quem anuncia, sempre com o CRECI à vista (RF-03, RF-15, Lei 6.530/78). A marcação
// `data-legal` é conferida em toda largura pelas checagens legais (tests/legal).
import { formatCreci } from '@imobiliary/shared/format';
import { textos } from './textos';
import type { VitrineHeader } from './tipos';

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join('')
    .toUpperCase();

export function Cabecalho({ org, corretor }: VitrineHeader) {
  const imagem = org.logoUrl ?? corretor?.fotoUrl;
  // Na imobiliária, o CRECI-J da conta e o F do corretor responsável, quando houver.
  const responsavel = org.tipo === 'imobiliaria' ? corretor : null;
  return (
    <header className="vt-cab" data-legal="cabecalho">
      {imagem ? (
        <img className="vt-cab-foto" src={imagem} alt="" width={44} height={44} />
      ) : (
        <span className="vt-cab-foto" aria-hidden="true">
          {iniciais(org.nomeVitrine)}
        </span>
      )}
      <div className="vt-cab-texto">
        <h1 className="vt-cab-nome">{org.nomeVitrine}</h1>
        <p className="vt-cab-creci">{formatCreci(org.creci)}</p>
        {responsavel && (
          <p className="vt-cab-creci">
            {textos.responsavel}: {responsavel.nome} · {formatCreci(responsavel.creci)}
          </p>
        )}
      </div>
      {org.exemplo && <span className="vt-selo">{textos.exemplo}</span>}
    </header>
  );
}
