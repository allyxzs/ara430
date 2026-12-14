# Changelog — ARA 430 Metrô

## 1.0.0 — 2026-12-14

- Primeira versão: mapa de monorepo/workspaces locais em TypeScript
  (Node 22+, zero dependências, sem etapa de build).
- Lê `package.json` de cada pacote mais `pnpm-workspace.yaml` e
  `lerna.json`; monta o grafo de dependências internas (baldeações).
- Detecta ciclos (componentes fortemente conexos), pacotes órfãos,
  pacotes fora dos workspaces declarados e dependências externas com
  versões divergentes entre pacotes.
- Ordem topológica de build com desempate alfabético; com ciclo,
  entrega a ordem parcial e os bloqueados.
- CLI `bin/ara430` (`demo`, `scan <pasta> [--json]`, `serve`,
  `grafico`, `help`), API JSON local e interface de parede de estação
  em `127.0.0.1:4300`, com mapa SVG traçado dos dados.
- Exemplo embutido determinístico (a “Cidade”: 12 pacotes, 13
  baldeações, 1 ciclo, 1 órfão, 2 divergentes) e `assets/grafico.svg`
  gerado pelo código, byte a byte.
