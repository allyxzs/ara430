// main.ts — CLI do ARA 430 Metrô.
//
//   bin/ara430 demo            traça o mapa do monorepo de exemplo
//   bin/ara430 scan <pasta>    traça o mapa de um monorepo local
//   bin/ara430 serve [porta]   interface web em 127.0.0.1:4300
//   bin/ara430 grafico         imprime o SVG determinístico
//   bin/ara430 help            esta ajuda
//
// Tudo local: nenhum manifesto sai da máquina.

import { analisar } from "./mapa.ts";
import type { Relatorio } from "./mapa.ts";
import { manifestosDoExemplo } from "./exemplo.ts";
import { coletarManifestos } from "./varredura.ts";
import { gerarGrafico } from "./grafico.ts";
import { servir, PORTA_PADRAO } from "./servidor.ts";

const VERSAO = "1.0.0";

const AJUDA = `ARA 430 · Metrô ${VERSAO}
Cada pacote, uma estação; cada dependência, uma baldeação.

Mapa de monorepo/workspaces locais em TypeScript (Node 22+, zero
dependências): lê package.json, pnpm-workspace.yaml e lerna.json,
monta o grafo de dependências internas e aponta ciclos, pacotes
órfãos, pacotes fora dos workspaces, dependências externas com
versões divergentes e a ordem topológica de build.
Nada é enviado a serviço nenhum — a análise roda só nesta máquina.

Uso:
  bin/ara430 demo              mapa do monorepo de exemplo embutido
  bin/ara430 scan <pasta>      mapa do monorepo na pasta (recursivo)
  bin/ara430 scan <pasta> --json
                               o mesmo, em JSON
  bin/ara430 serve [porta]     interface web em http://127.0.0.1:${PORTA_PADRAO}
  bin/ara430 grafico           imprime assets/grafico.svg (determinístico)
  bin/ara430 help              esta ajuda
  bin/ara430 --version         versão

Códigos de saída do scan: 0 sem ciclos nem divergências,
1 com ciclos ou versões divergentes, 2 uso incorreto ou pasta ilegível.
`;

export function formatarRelatorio(relatorio: Relatorio, titulo: string): string {
  const linhas: string[] = [];
  linhas.push(titulo);
  linhas.push("=".repeat(titulo.length));
  const r = relatorio.resumo;
  linhas.push(
    `Estações: ${r.pacotes} pacote(s) em ${r.linhas} linha(s) · ` +
      `${r.baldeacoes} baldeação(ões) interna(s) · ${r.externas} dependência(s) externa(s)`,
  );
  if (relatorio.padroesWorkspaces.length > 0) {
    linhas.push(
      `Workspaces declarados: ${relatorio.padroesWorkspaces.join(", ")}`,
    );
  }
  linhas.push("");
  linhas.push("Linhas do mapa:");
  for (const linha of relatorio.linhas) {
    linhas.push(`  ${linha.rotulo} (${linha.cor}): ${linha.estacoes.join(" → ")}`);
  }
  linhas.push("");
  if (relatorio.baldeacoes.length > 0) {
    linhas.push("Baldeações (dependências internas):");
    for (const b of relatorio.baldeacoes) {
      linhas.push(`  ${b.de} → ${b.para} (${b.tipo}: ${b.versao})`);
    }
    linhas.push("");
  }
  linhas.push("Avisos aos passageiros:");
  let avisos = 0;
  for (const ciclo of relatorio.ciclos) {
    linhas.push(`  [ciclo] ${ciclo.join(" ⇄ ")}`);
    avisos++;
  }
  for (const orfao of relatorio.orfaos) {
    linhas.push(`  [órfão] ${orfao} — sem baldeação de entrada nem de saída`);
    avisos++;
  }
  for (const fora of relatorio.foraDosWorkspaces) {
    linhas.push(`  [fora dos workspaces] ${fora}`);
    avisos++;
  }
  for (const divergente of relatorio.divergentes) {
    const detalhe = divergente.versoes
      .map((v) => `${v.versao} em ${v.pacotes.join(", ")}`)
      .join(" · ");
    linhas.push(`  [divergente] ${divergente.nome}: ${detalhe}`);
    avisos++;
  }
  for (const aviso of relatorio.avisos) {
    linhas.push(`  [aviso] ${aviso}`);
    avisos++;
  }
  if (avisos === 0) linhas.push("  Serviço normal em todas as linhas.");
  linhas.push("");
  if (relatorio.ordemBuild) {
    linhas.push(
      `Ordem de build (dependências primeiro): ${relatorio.ordemBuild.join(" → ")}`,
    );
  } else {
    linhas.push(
      `Ordem de build parcial: ${relatorio.ordemParcial.join(" → ") || "(nenhum pacote pronto)"}`,
    );
    linhas.push(
      `Bloqueados pelo ciclo: ${relatorio.bloqueados.join(", ")}`,
    );
  }
  return linhas.join("\n") + "\n";
}

function principal(argv: string[]): number {
  const [comando, ...resto] = argv;
  if (
    comando === undefined ||
    comando === "help" ||
    comando === "--help" ||
    comando === "-h"
  ) {
    process.stdout.write(AJUDA);
    return 0;
  }
  if (comando === "--version" || comando === "-v") {
    console.log(`ara430-metro ${VERSAO}`);
    return 0;
  }
  if (comando === "demo") {
    const relatorio = analisar(manifestosDoExemplo());
    process.stdout.write(
      formatarRelatorio(relatorio, "ARA 430 Metrô — monorepo de exemplo"),
    );
    return 0;
  }
  if (comando === "scan") {
    const json = resto.includes("--json");
    const pasta = resto.find((arg) => !arg.startsWith("--"));
    if (!pasta) {
      console.error("uso: bin/ara430 scan <pasta> [--json]");
      return 2;
    }
    try {
      const manifestos = coletarManifestos(pasta);
      if (manifestos.length === 0) {
        console.error(`nenhum manifesto encontrado em ${pasta}`);
        return 2;
      }
      const relatorio = analisar(manifestos);
      if (json) {
        console.log(JSON.stringify(relatorio, null, 2));
      } else {
        process.stdout.write(
          formatarRelatorio(relatorio, `ARA 430 Metrô — ${pasta}`),
        );
      }
      return relatorio.ciclos.length > 0 || relatorio.divergentes.length > 0
        ? 1
        : 0;
    } catch (erro) {
      console.error(erro instanceof Error ? erro.message : "pasta ilegível");
      return 2;
    }
  }
  if (comando === "grafico") {
    process.stdout.write(gerarGrafico());
    return 0;
  }
  if (comando === "serve") {
    const porta = resto[0] === undefined ? PORTA_PADRAO : Number(resto[0]);
    if (!Number.isInteger(porta) || porta < 0 || porta > 65535) {
      console.error("uso: bin/ara430 serve [porta]");
      return 2;
    }
    servir(porta);
    return 0;
  }
  console.error(`comando desconhecido: ${comando}\n`);
  process.stderr.write(AJUDA);
  return 2;
}

const executadoDireto =
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].split("/").pop() ?? "");
if (executadoDireto) {
  process.exitCode = principal(process.argv.slice(2));
}
