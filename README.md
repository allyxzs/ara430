# ARA 430 · Metrô

![Demonstração do ARA 430 Metrô: parede de azulejos de estação, placa de esmalte azul-marinho com o círculo vermelho 430 e o mapa da rede do monorepo de exemplo, com o trem visitando as estações na ordem de build até o ciclo auth ⇄ sessao piscar](assets/demo.gif)

<p align="center">
  <img src="assets/logo.svg" alt="Logotipo do ARA 430: círculo vermelho de estação com a faixa 430 sobre azulejos azuis, com linhas verde e azul do mapa chegando" width="140">
</p>

## Cada pacote, uma estação; cada dependência, uma baldeação

Mapa de monorepo/workspaces que roda **só na sua máquina**: nenhum
manifesto é enviado a serviço nenhum, não há rede, conta nem
telemetria. Aponte para a pasta do seu monorepo e veja a rede inteira
como um mapa de metrô — linhas coloridas por pasta (`apps`,
`packages`, …), estações clicáveis, baldeações onde há dependência
interna — com os avisos que importam: **ciclos**, **pacotes órfãos**,
pacotes **fora dos workspaces** declarados, dependências externas com
**versões divergentes** entre pacotes e a **ordem topológica de
build**. Em TypeScript no Node 22+, com **zero dependências** e sem
etapa de build (tipos erasáveis, *type stripping* nativo).

Faz parte da família **4xx**: ferramentas de desenvolvimento locais e
privadas, uma especialidade por número.

![Print da interface: placa de estação em esmalte azul-marinho sobre parede de azulejos, mapa da rede emoldurado com as linhas Apps, Ferramentas, Packages e Raiz, estações de dados a web, legenda das linhas e faixa amarela de avisos aos passageiros](assets/print.png)

## O que ele lê

| Manifesto | O que aproveita |
|---|---|
| `package.json` (raiz e de cada pacote) | `name`, `version`, `workspaces` (lista ou `{packages: [...]}`) e as quatro gavetas de dependência: `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` |
| `pnpm-workspace.yaml` / `.yml` | a lista `packages:` de padrões de workspace |
| `lerna.json` | a lista `packages` de padrões de workspace |

A varredura é recursiva e pula `node_modules`, `.git`, `dist`,
`build`, `coverage`, `.next`, `.turbo` e `.cache`, sem seguir links
simbólicos. Padrões de workspace entendem `packages/*` (um nível),
`packages/**` (qualquer profundidade), caminho exato (`apps/web`) e
negação (`!packages/legado`).

## O que ele aponta

- **Baldeações** — toda dependência cujo nome é um pacote da própria
  rede vira uma aresta do grafo (o protocolo `workspace:*` é só a
  versão declarada; quem decide é o nome).
- **Ciclos** — componentes fortemente conexos do grafo: cada grupo de
  pacotes que se alcançam mutuamente (ou um pacote que depende de si
  mesmo) é um ciclo, e quem depende do ciclo fica bloqueado junto.
- **Órfãos** — pacotes (fora a raiz) sem baldeação de entrada nem de
  saída: ninguém depende deles e eles não dependem de ninguém da rede.
- **Fora dos workspaces** — pacotes cuja pasta não casa com nenhum
  padrão declarado na raiz, no pnpm ou no Lerna.
- **Versões divergentes** — a mesma dependência externa pedida com
  especificações diferentes por pacotes diferentes (comparação textual
  da especificação: `^18.2.0` ≠ `^18.3.1`).
- **Ordem de build** — ordenação topológica (Kahn) com desempate
  alfabético, dependências primeiro, raiz fora. Com ciclo, entrega a
  ordem parcial e a lista de bloqueados, em vez de fingir uma ordem.

A posição de cada estação no mapa também sai dos dados: a coluna é a
profundidade da cadeia de dependências (caminho mais longo até uma
folha, calculado sobre o DAG dos componentes para o ciclo não inflar)
e a fileira ordena por linha e nome. Nenhuma estação divide a mesma
casa do mapa.

## O exemplo embutido (valores-âncora)

`bin/ara430 demo` traça o mapa da “Cidade”, um monorepo fictício de
**12 pacotes** em **4 linhas** (Apps, Ferramentas, Packages, Raiz),
idêntico à pasta [`exemplo/`](exemplo/) deste repositório:

- **13 baldeações** internas e **7 dependências externas** distintas;
- **1 ciclo**: `@cidade/auth ⇄ @cidade/sessao`;
- **1 órfão**: `@cidade/legado`;
- **1 fora dos workspaces**: `@cidade/gerador` (os padrões declarados
  são `apps/*` e `packages/*`, e ele mora em `ferramentas/`);
- **2 divergentes**: `react` (`^18.2.0` em admin/ui, `^18.3.1` em web)
  e `zod` (`^3.22.0` em api, `^3.23.0` em dados);
- **ordem de build parcial** com 8 estações — `dados → api → gerador →
  legado → tema → icones → ui → admin` — e **3 bloqueados** pelo
  ciclo: `auth`, `sessao` e `web`.

![Gráfico gerado pelo código: parede de azulejos, placa ESTAÇÃO METRÔ, traçado das quatro linhas com as 12 estações, baldeações tracejadas, ciclo em vermelho e legenda das linhas](assets/grafico.svg)

O `assets/grafico.svg` acima é gerado pelo próprio código
(`bin/ara430 grafico`), sem datas nem aleatoriedade: regenerar produz
exatamente os mesmos bytes, e um teste confere isso byte a byte.

## Como rodar

Requer Node 22.18+ (o *type stripping* nativo executa o TypeScript
direto). Nada para instalar:

```sh
chmod +x bin/ara430        # uma vez, se o download perder o bit executável
./bin/ara430 demo          # mapa do monorepo de exemplo embutido
./bin/ara430 scan ~/meu-monorepo          # mapa do seu monorepo
./bin/ara430 scan ~/meu-monorepo --json   # o mesmo, em JSON
./bin/ara430 serve         # interface em http://127.0.0.1:4300
./bin/ara430 grafico       # imprime assets/grafico.svg
./bin/ara430 help
```

Também há `make test`, `make demo`, `make grafico` e `make serve`.

Códigos de saída do `scan`: **0** sem ciclos nem divergências, **1**
com ciclos ou versões divergentes (dá para usar como trava no CI do
seu monorepo), **2** uso incorreto ou pasta ilegível.

## Interface e API

A interface é a parede da estação: azulejos azuis e brancos, placa de
esmalte com o nome da estação, o mapa da rede emoldurado com linhas
coloridas, estações clicáveis e legenda, faixa de **avisos aos
passageiros**, placa da estação selecionada, o itinerário de build
como sequência de paradas e a **bilheteira**, onde você aponta a
pasta do monorepo ou cola manifestos em JSON. Fontes do sistema, sem
CDN, e o traçado SVG é gerado dos dados a cada mapa.

A API JSON local (só `127.0.0.1:4300`):

| Rota | O que faz |
|---|---|
| `GET /` | a parede da estação com o mapa do exemplo |
| `GET /api/saude` | `{ok: true, servico: "ara430-metro"}` |
| `GET /api/exemplo` | os 12 manifestos do exemplo embutido |
| `GET /api/mapa` | o relatório completo do exemplo |
| `GET /api/estacao?nome=@cidade/ui` | detalhe de um pacote do exemplo (400 sem nome, 404 desconhecido) |
| `POST /api/analisar` | `{"manifestos":[{"caminho":"...","conteudo":"..."}]}` → relatório (400 se inválido) |
| `POST /api/varrer` | `{"pasta":"/caminho/do/monorepo"}` → relatório da pasta local (400 se ilegível) |

Rota desconhecida responde 404 e método errado, 405 — tudo em JSON.

## Privacidade

Tudo roda localmente: a varredura lê apenas os manifestos da pasta que
você apontar, o servidor escuta somente em `127.0.0.1` e nenhuma
requisição sai da máquina. Não há conta, telemetria nem cache em
disco; fechar o processo apaga o mapa da memória.

## Limitações

- Só manifestos do ecossistema JavaScript: `package.json`,
  `pnpm-workspace.yaml` e `lerna.json`. `Cargo.toml`, `go.mod` e
  amigos ficam para outro número da família.
- O `pnpm-workspace.yaml` é lido por um parser simples da lista
  `packages:` (o formato que o pnpm gera); YAML exótico pode escapar.
- Divergência é comparação textual da especificação de versão —
  `^18.2.0` e `18.2.0` contam como divergentes mesmo resolvendo igual.
  Não há resolução de semver nem leitura de lockfile.
- Dependência interna é decidida pelo nome do pacote; um pacote
  externo com o mesmo nome de um interno é tratado como interno.
- O traçado posiciona por profundidade e linha, sem otimização de
  cruzamentos: em monorepos enormes o mapa continua legível como
  inventário, mas não vira pôster de estação central.

## Testes

```sh
node --test tests/*.test.ts
```

32 testes: núcleo (grafo, ciclos de 1 e 3 pacotes, órfãos,
divergências, padrões de workspace, pnpm/Lerna, determinismo e os
valores-âncora do exemplo), API (200/400/404/405, varredura de pasta
real em diretório temporário) e gráfico byte a byte contra
`assets/grafico.svg`.

## Licença

MIT © 2026 allyxzs — veja [LICENSE](LICENSE).
