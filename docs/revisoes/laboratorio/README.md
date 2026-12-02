# Laboratório de aparelhos (E20-04, RNF-52)

Referência fixa para as metas da §9.7. Estado: primeira medição do M0 feita no substituto (E05-01, [ADR 0001](../../adr/0001-prova-mapa.md)); **a medição em aparelho está pendente** e depende de uma pessoa.

## Aparelhos de referência

| # | Classe | Modelo de referência | Configuração da medição |
|---|---|---|---|
| A1 | Notebook com gráfico integrado | Notebook com Intel Core i5-1235U ou i5-1335U (Iris Xe), 16 GB em dois canais (com um só canal o Iris Xe não vale) | Windows 11, Chrome estável, 1920×1080 a 125%, na tomada, sem outros programas |
| A2 | Android intermediário | Motorola Moto G32 4 GB (Snapdragon 680); alternativa: Samsung Galaxy A23 4G de 4 GB | Chrome estável, 4G, bateria > 50%, economia de energia desligada, só a aba medida |
| A3 | iPhone de 3 gerações atrás | iPhone 14 (A15), três gerações antes da linha 17 | Safari, iOS atualizado (mínimo 16), 4G, modo de pouca energia desligado |

Troca de modelo só com registro aqui e linha nova na planilha. A cada geração nova de iPhone, reavaliar o A3.

**Tarefa humana:** obter os três aparelhos (compra ou empréstimo) e executar a seção "Aparelho físico".

## Substituto automático desta execução

Vale como prova local (ADR 0002). **Não substitui aparelho físico** e não cumpre o RNF-52.

Máquina: Windows 11 Pro (26300), Intel Core i7-13620H, 16 GB, Intel UHD Graphics (driver 32.0.101.7092), 1920×1080 a 60 Hz. Navegador: Chrome for Testing 159 do Playwright 1.65.1 (o Google Chrome não está instalado; se for, o script o prefere).

GPU confirmada em modo com janela e headless. Renderer WebGL: `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)`.

| Perfil | Substitui | Tela | CPU | Rede | Entrada |
|---|---|---|---|---|---|
| `notebook` | A1 | 1536×864, DPR 1,25 | normal | local | mouse e roda |
| `android` | A2 | 412×823, DPR 2,625, `deviceMemory` 4 | 4× mais lenta | 4G: 9 / 1,5 Mbps, 170 ms | toque (1 e 2 dedos) |
| — | A3 | **sem substituto** | | | |

Limites do substituto:
- A redução de CPU não alcança Web Workers (medido: laço na thread principal de 240 para 1160 ms; no worker, 209 para 197 ms). A decodificação de tiles fica otimista.
- A GPU não é reduzida: o fps do perfil `android` é o desta máquina. Só reprova, nunca aprova o celular.
- O i7-13620H é mais forte que o processador do A1, e o UHD Graphics não é Iris Xe.
- O fps tem teto de 60 (tela e headless).
- A máquina roda vários agentes. Cada JSON grava `cargaCpuInicialPct`; acima de 20%, repetir. Fechar o que puder antes de medir.

## Como rodar

Na raiz do repositório (o pacote é o `@imobiliary/tests`):

```sh
pnpm install
pnpm --filter @imobiliary/tests exec playwright install chromium # só se o navegador faltar
node tests/lab/autoteste.mjs   # prova o laboratório numa página WebGL local (--headless opcional)
node tests/lab/medir.mjs <url> --ficha <url-da-ficha> --marco M0 \
  --planilha docs/revisoes/laboratorio/resultados.csv
```

Padrões: os dois perfis, 3 execuções, 60 s de navegação, 20 s no foco, com janela. Outras opções: `--perfil`, `--execucoes`, `--duracao`, `--duracao-foco`, `--headless`, `--canal`, `--rede`, `--aparelho`, `--observacoes`, `--timeout`. O JSON completo vai para `tests/lab/resultados/` (ignorado pelo git); anexar ao relatório do marco o que for citado. Saída 0 = mediu (o veredito está no JSON); 2 = WebGL por software, medição inválida.

## Roteiro

Igual em toda medição; mudou o roteiro, não compare com linhas antigas.

1. **Abrir a vitrine:** contexto novo, sem cache; espera `window.__mapReady`.
2. **Navegar 60 s:** ciclo fixo sobre o maior canvas, 1,5 s por gesto: arrastar, aproximar, girar, arrastar de volta, afastar, girar de volta. No desktop, girar é arrastar com o botão direito; no celular, dois dedos.
3. **Abrir a ficha:** URL de `--ficha`, na mesma aba (cache aquecido).
4. **Foco com imersão:** toca em `[data-lab="foco"]` (ou `--foco <seletor>`), espera `window.__immersionReady` e navega 20 s. No celular não há imersão (§9.6): mede só o fps.

Passo sem o elemento é pulado e aparece como "sem dado".

### O que a página precisa expor (E05, E06, E07)

| Item | Quando | Estado |
|---|---|---|
| `window.__mapReady = true` | mapa aceita gestos | pedido na E20-04 |
| `window.__immersionReady = true` | imersão visível no foco | proposta deste laboratório |
| `data-lab="foco"` no controle de foco | na tela final do passo 3 | proposta; alternativa: `--foco` |

Sem `__mapReady`, o tempo até interativo fica nulo (o `load` da página é gravado só como informação).

## Métricas e metas (§9.7)

| Coluna | Definição | Meta notebook / celular |
|---|---|---|
| `interativo_p75_ms` | navegação até `__mapReady`, p75 das execuções | ≤ 3000 / ≤ 4500 |
| `fps_medio`, `fps_p5` | quadros ÷ tempo (`requestAnimationFrame`); p5 = fps do quadro no percentil 95 de duração. Mediana das execuções | média ≥ 50 (meta 60) / ≥ 30 |
| `ficha_lcp_p75_ms` | LCP da ficha | ≤ 2000 / ≤ 2500 |
| `imersao_p75_ms` | toque no foco até `__immersionReady` | ≤ 1500 / — |
| `dados_ate_interativo_mb` | bytes na rede (inclui workers) até o `__mapReady`; 1 MB = 10⁶ bytes | ≤ 1,5 / ≤ 1 |
| `total_mb` | bytes do roteiro inteiro | registro |
| `heap_js_mb` | heap JS da página e dos workers, maior amostra | registro |
| `memoria_aba_mb` | memória privada do maior processo de renderização (só Windows; não inclui o processo de GPU) | ≤ 600 / ≤ 300 |

O JSON traz ainda CLS (soma simples), FCP, tarefas longas (> 50 ms, regra 1 da §9.9), pior quadro, bytes por tipo e erros da página. INP não é medido aqui (E20-03).

`resultado`: `ok`, `falhou`, `incompleto` (falta alguma métrica com meta) ou `invalido` (sem GPU).

## Planilha

[`resultados.csv`](resultados.csv): uma linha por perfil e medição, só acrescentar. `tipo` = `substituto` ou `fisico`. A URL é gravada sem query. O autoteste não entra na planilha.

## Aparelho físico (tarefa humana)

**A1:** no próprio notebook, `node tests/lab/medir.mjs <url> --perfil notebook --fisico --aparelho "A1 <modelo>" ...`.

**A2:** mesmo roteiro no Chrome do aparelho. Ligar a depuração USB e, com o `adb`:

```sh
adb forward tcp:9222 localabstract:chrome_devtools_remote
adb reverse tcp:8787 tcp:8787   # só se a URL for local (porta do servidor)
node tests/lab/medir.mjs <url> --cdp http://127.0.0.1:9222 --aparelho "A2 Moto G32" --marco M0 ...
```

Com URL local o tráfego passa pelo cabo: usar `--rede 4g` e anotar em `--observacoes`. Memória: `adb shell dumpsys meminfo com.android.chrome`, anotada à mão. O modo `--cdp` foi testado só contra Chromium de desktop; **validar na primeira vez no aparelho**.

**A3 (manual):**
1. Tempo até interativo e LCP: gravar a tela, carga fria, 3 vezes; contar do toque no link até o mapa aceitar gesto.
2. fps (precisa de um Mac com Safari Web Inspector): colar `tests/lab/coletor.js` no console, rodar `__labColetor.iniciar()`, repetir o ciclo do passo 2 por 60 s e rodar `__labColetor.resumir(__labColetor.parar().intervalos)`. Colado depois da carga, ignore as marcas.
3. Memória: Timelines do Web Inspector. Sem Mac, registrar "sem dado".

## Autoteste do laboratório (02/12/2026)

Página falsa local ([`vitrine.html`](../../../tests/lab/fixtures/vitrine.html): 40 mil instâncias WebGL 2 e 400 KB baixados por worker), 1 execução, 10 s. **Não é medição do produto.**

| Perfil | Modo | Interativo | fps médio / p5 | Dados | Heap JS | Memória da aba |
|---|---|---|---|---|---|---|
| notebook | janela | 116 ms | 59,7 / 59,5 | 0,4 MB | 4,2 MB | 40 MB |
| android | janela | 1093 ms | 59,7 / 59,5 | 0,4 MB | 3,3 MB | 39 MB |
| notebook | headless | 110 ms | 59,6 / 59,5 | 0,4 MB | 3,5 MB | 37 MB |
| android | headless | 930 ms | 60 / 59,5 | 0,4 MB | 4,7 MB | 41 MB |

O autoteste confere: WebGL 2 com GPU, marcas, download do worker contado, 4G aplicado ao worker, gestos de mouse e toque chegando ao canvas, ficha, foco e memória.
