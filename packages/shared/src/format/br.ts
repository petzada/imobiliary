// Documentos, contatos e endereço em pt-BR.
import type { Creci } from '../contracts/primitives';

/** `(11) 91234-5678`. Recebe DDD + número; o que não reconhecer volta igual. */
export const formatPhone = (digits: string): string =>
  digits.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

/** `09015-000` */
export const formatCep = (digits: string): string => digits.replace(/^(\d{5})(\d{3})$/, '$1-$2');

/** `CRECI-SP 123456-F` */
export const formatCreci = ({ uf, numero, tipo }: Creci): string => `CRECI-${uf} ${numero}-${tipo}`;

/** `9º de 12`, `Térreo`, `2 pavimentos`; `null` quando não há o que mostrar. */
export function formatFloor(andar: number | null, pavimentos: number | null): string | null {
  if (andar !== null) {
    const floor = andar === 0 ? 'Térreo' : andar < 0 ? `Subsolo ${-andar}` : `${andar}º`;
    return pavimentos === null ? floor : `${floor} de ${pavimentos}`;
  }
  if (pavimentos === null) return null;
  return pavimentos === 1 ? '1 pavimento' : `${pavimentos} pavimentos`;
}
