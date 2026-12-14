// mapa.test.ts — núcleo: grafo, ciclos, órfãos, divergências, ordem.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analisar,
  dentroDosPadroes,
  padraoCasa,
  padroesDoPnpmWorkspace,
} from "../src/mapa.ts";
import type { ManifestoBruto } from "../src/mapa.ts";
import { manifestosDoExemplo } from "../src/exemplo.ts";

function manifesto(caminho: string, dados: Record<string, unknown>): ManifestoBruto {
  return { caminho, conteudo: JSON.stringify(dados) };
}

test("exemplo: valores-âncora do resumo", () => {
  const r = analisar(manifestosDoExemplo());
  assert.deepEqual(r.resumo, {
    pacotes: 12,
    baldeacoes: 13,
    ciclos: 1,
    orfaos: 1,
    foraDosWorkspaces: 1,
    divergentes: 2,
    externas: 7,
    linhas: 4,
  });
  assert.deepEqual(r.padroesWorkspaces, ["apps/*", "packages/*"]);
});

test("exemplo: ciclo auth ⇄ sessao, órfão legado, fora gerador", () => {
  const r = analisar(manifestosDoExemplo());
  assert.deepEqual(r.ciclos, [["@cidade/auth", "@cidade/sessao"]]);
  assert.deepEqual(r.orfaos, ["@cidade/legado"]);
  assert.deepEqual(r.foraDosWorkspaces, ["@cidade/gerador"]);
});

test("exemplo: divergentes react e zod com versões e pacotes", () => {
  const r = analisar(manifestosDoExemplo());
  assert.deepEqual(
    r.divergentes.map((d) => d.nome),
    ["react", "zod"],
  );
  const react = r.divergentes[0];
  assert.deepEqual(react.versoes, [
    { versao: "^18.2.0", pacotes: ["@cidade/admin", "@cidade/ui"] },
    { versao: "^18.3.1", pacotes: ["@cidade/web"] },
  ]);
  const zod = r.divergentes[1];
  assert.deepEqual(zod.versoes, [
    { versao: "^3.22.0", pacotes: ["@cidade/api"] },
    { versao: "^3.23.0", pacotes: ["@cidade/dados"] },
  ]);
});

test("exemplo: ordem parcial de build e bloqueados pelo ciclo", () => {
  const r = analisar(manifestosDoExemplo());
  assert.equal(r.ordemBuild, null);
  assert.deepEqual(r.ordemParcial, [
    "@cidade/dados",
    "@cidade/api",
    "@cidade/gerador",
    "@cidade/legado",
    "@cidade/tema",
    "@cidade/icones",
    "@cidade/ui",
    "@cidade/admin",
  ]);
  assert.deepEqual(r.bloqueados, [
    "@cidade/auth",
    "@cidade/sessao",
    "@cidade/web",
  ]);
});

test("exemplo: camadas do traçado (coluna = profundidade)", () => {
  const r = analisar(manifestosDoExemplo());
  const camada = new Map(r.pacotes.map((p) => [p.nome, p.camada]));
  assert.equal(camada.get("@cidade/tema"), 0);
  assert.equal(camada.get("@cidade/dados"), 0);
  assert.equal(camada.get("@cidade/icones"), 1);
  assert.equal(camada.get("@cidade/auth"), 1);
  assert.equal(camada.get("@cidade/sessao"), 1);
  assert.equal(camada.get("@cidade/ui"), 2);
  assert.equal(camada.get("@cidade/web"), 3);
  assert.equal(camada.get("@cidade/admin"), 3);
  // Nenhuma estação divide a mesma casa do mapa.
  const casas = new Set(r.pacotes.map((p) => `${p.coluna},${p.fileira}`));
  assert.equal(casas.size, r.pacotes.length);
});

test("exemplo: linhas por pasta de topo, com cores distintas", () => {
  const r = analisar(manifestosDoExemplo());
  assert.deepEqual(
    r.linhas.map((l) => [l.nome, l.estacoes.length]),
    [
      ["apps", 2],
      ["ferramentas", 1],
      ["packages", 8],
      ["raiz", 1],
    ],
  );
  assert.equal(new Set(r.linhas.map((l) => l.cor)).size, 4);
});

test("grafo simples sem ciclo: ordem de build completa", () => {
  const r = analisar([
    manifesto("package.json", { name: "raiz", workspaces: ["packages/*"] }),
    manifesto("packages/a/package.json", {
      name: "a",
      dependencies: { b: "workspace:*" },
    }),
    manifesto("packages/b/package.json", { name: "b" }),
  ]);
  assert.deepEqual(r.ciclos, []);
  assert.deepEqual(r.ordemBuild, ["b", "a"]);
  assert.deepEqual(r.bloqueados, []);
  assert.deepEqual(r.orfaos, []);
});

test("auto-dependência é ciclo de um pacote só", () => {
  const r = analisar([
    manifesto("packages/x/package.json", {
      name: "x",
      dependencies: { x: "workspace:*" },
    }),
  ]);
  assert.deepEqual(r.ciclos, [["x"]]);
  assert.deepEqual(r.bloqueados, ["x"]);
});

test("ciclo de três pacotes aparece como um componente só", () => {
  const r = analisar([
    manifesto("packages/a/package.json", { name: "a", dependencies: { b: "*" } }),
    manifesto("packages/b/package.json", { name: "b", dependencies: { c: "*" } }),
    manifesto("packages/c/package.json", { name: "c", dependencies: { a: "*" } }),
    manifesto("packages/d/package.json", { name: "d", dependencies: { a: "*" } }),
  ]);
  assert.deepEqual(r.ciclos, [["a", "b", "c"]]);
  assert.deepEqual(r.bloqueados, ["a", "b", "c", "d"]);
  assert.deepEqual(r.ordemParcial, []);
});

test("dev/peer/optional também são baldeações", () => {
  const r = analisar([
    manifesto("packages/a/package.json", {
      name: "a",
      devDependencies: { b: "*" },
      peerDependencies: { c: "*" },
      optionalDependencies: { d: "*" },
    }),
    manifesto("packages/b/package.json", { name: "b" }),
    manifesto("packages/c/package.json", { name: "c" }),
    manifesto("packages/d/package.json", { name: "d" }),
  ]);
  assert.equal(r.resumo.baldeacoes, 3);
  assert.deepEqual(
    r.baldeacoes.map((b) => b.tipo),
    ["devDependencies", "peerDependencies", "optionalDependencies"],
  );
});

test("pnpm-workspace.yaml declara os padrões", () => {
  const padroes = padroesDoPnpmWorkspace(
    "packages:\n  - 'apps/*'\n  - \"packages/*\"\n  - libs/core # comentário\nonlyBuiltDependencies: []\n",
  );
  assert.deepEqual(padroes, ["apps/*", "packages/*", "libs/core"]);
  const r = analisar([
    { caminho: "pnpm-workspace.yaml", conteudo: "packages:\n  - 'packages/*'\n" },
    manifesto("package.json", { name: "raiz" }),
    manifesto("packages/a/package.json", { name: "a" }),
    manifesto("solto/b/package.json", { name: "b" }),
  ]);
  assert.deepEqual(r.foraDosWorkspaces, ["b"]);
});

test("lerna.json e workspaces em objeto {packages: [...]}", () => {
  const r = analisar([
    manifesto("lerna.json", { packages: ["modulos/*"] }),
    manifesto("package.json", {
      name: "raiz",
      workspaces: { packages: ["apps/*"] },
    }),
    manifesto("modulos/a/package.json", { name: "a" }),
    manifesto("apps/web/package.json", { name: "web" }),
    manifesto("outro/x/package.json", { name: "x" }),
  ]);
  assert.deepEqual(r.padroesWorkspaces, ["apps/*", "modulos/*"]);
  assert.deepEqual(r.foraDosWorkspaces, ["x"]);
});

test("padrões: um nível, **, exato e negação", () => {
  assert.equal(padraoCasa("packages/*", "packages/ui"), true);
  assert.equal(padraoCasa("packages/*", "packages/ui/interno"), false);
  assert.equal(padraoCasa("packages/**", "packages/ui/interno"), true);
  assert.equal(padraoCasa("apps/web", "apps/web"), true);
  assert.equal(padraoCasa("apps/web", "apps/admin"), false);
  assert.equal(
    dentroDosPadroes(["packages/*", "!packages/legado"], "packages/legado"),
    false,
  );
  assert.equal(
    dentroDosPadroes(["packages/*", "!packages/legado"], "packages/ui"),
    true,
  );
});

test("sem padrões declarados, ninguém fica fora do mapa", () => {
  const r = analisar([
    manifesto("qualquer/coisa/package.json", { name: "solto" }),
  ]);
  assert.deepEqual(r.foraDosWorkspaces, []);
  assert.deepEqual(r.orfaos, ["solto"]);
});

test("JSON inválido lança erro com o caminho", () => {
  assert.throws(
    () => analisar([{ caminho: "packages/a/package.json", conteudo: "{oops" }]),
    /JSON inválido em packages\/a\/package\.json/,
  );
});

test("sem name e duplicado viram avisos, não quebram", () => {
  const r = analisar([
    manifesto("packages/a/package.json", { version: "1.0.0" }),
    manifesto("packages/b/package.json", { name: "b" }),
    manifesto("packages/c/package.json", { name: "b" }),
    { caminho: "README.md", conteudo: "# oi" },
  ]);
  assert.equal(r.resumo.pacotes, 1);
  assert.equal(r.avisos.length, 3);
});

test("determinismo: mesma entrada, mesmo relatório", () => {
  const a = JSON.stringify(analisar(manifestosDoExemplo()));
  const b = JSON.stringify(
    analisar([...manifestosDoExemplo()].reverse()),
  );
  assert.equal(a, b);
});

test("externa com mesma versão em vários pacotes não diverge", () => {
  const r = analisar([
    manifesto("packages/a/package.json", {
      name: "a",
      dependencies: { react: "^18.2.0" },
    }),
    manifesto("packages/b/package.json", {
      name: "b",
      dependencies: { react: "^18.2.0" },
    }),
  ]);
  assert.deepEqual(r.divergentes, []);
  assert.deepEqual(r.externas, [
    { nome: "react", versoes: ["^18.2.0"], pacotes: ["a", "b"] },
  ]);
});
