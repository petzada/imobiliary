import { authClient } from '../-auth/cliente';
import { desligarAvisosAoSair } from './avisos';

/** Saída da conta: o aparelho para de receber os avisos dela antes de a sessão acabar. */
export async function sair() {
  await desligarAvisosAoSair();
  await authClient.signOut();
  window.location.assign('/entrar');
}
