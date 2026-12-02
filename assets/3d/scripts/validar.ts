// `pnpm --filter @imobiliary/assets-3d validar`
import { join } from 'node:path';
import { relatorio, validarMarcos } from '../src/validacao.ts';

const resultados = await validarMarcos(join(import.meta.dirname, '..', 'marcos'));
console.log(relatorio(resultados));
if (resultados.some((r) => r.erros.length)) process.exitCode = 1;
