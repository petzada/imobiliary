import type { GlobalProvider } from '@ladle/react';
import '../src/styles/index.css';
import './catalogo.css';

export const Provider: GlobalProvider = ({ children }) => (
  <main className="catalogo">{children}</main>
);
