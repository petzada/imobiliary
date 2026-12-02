// Entrada do Worker: a padrão do Start, mais a captura dos erros de renderização (E01-04).
import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { createServerEntry } from '@tanstack/react-start/server-entry';
import { captureRenderErrors } from './server/observability/report';

const fetch = createStartHandler((context) => {
  captureRenderErrors(context.router);
  return defaultStreamHandler(context);
});

export default createServerEntry({ fetch });
