// servidor.test.ts — API JSON 200/400/404/405 em porta efêmera local.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarServidor } from "../src/servidor.ts";
import { manifestosDoExemplo } from "../src/exemplo.ts";

let servidor: Server;
let base = "";

before(async () => {
  servidor = criarServidor();
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const endereco = servidor.address() as AddressInfo;
  base = `http://127.0.0.1:${endereco.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => servidor.close(() => resolve()));
});

test("GET / entrega a parede da estação com o mapa", async () => {
  const r = await fetch(base + "/");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /<title>ARA 430 Metrô/);
  assert.match(html, /Cada pacote, uma estação/);
  assert.match(html, /Avisos aos passageiros/);
  assert.match(html, /id="mapa"/);
  assert.doesNotMatch(html, /https?:\/\/cdn/);
});

test("GET /api/saude responde 200", async () => {
  const r = await fetch(base + "/api/saude");
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.ok, true);
  assert.equal(dados.servico, "ara430-metro");
});

test("GET /api/mapa traz os valores-âncora do exemplo", async () => {
  const r = await fetch(base + "/api/mapa");
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.resumo.pacotes, 12);
  assert.equal(dados.resumo.baldeacoes, 13);
  assert.deepEqual(dados.ciclos, [["@cidade/auth", "@cidade/sessao"]]);
  assert.deepEqual(dados.orfaos, ["@cidade/legado"]);
});

test("GET /api/exemplo traz os 12 manifestos", async () => {
  const r = await fetch(base + "/api/exemplo");
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.manifestos.length, 12);
});

test("GET /api/estacao detalha um pacote", async () => {
  const r = await fetch(base + "/api/estacao?nome=" + encodeURIComponent("@cidade/ui"));
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.linha, "packages");
  assert.deepEqual(dados.dependenciasInternas, ["@cidade/icones", "@cidade/tema"]);
  assert.deepEqual(dados.dependentes, ["@cidade/admin", "@cidade/web"]);
});

test("GET /api/estacao sem nome é 400, desconhecida é 404", async () => {
  assert.equal((await fetch(base + "/api/estacao")).status, 400);
  const r = await fetch(base + "/api/estacao?nome=banana");
  assert.equal(r.status, 404);
  assert.ok((await r.json()).erro);
});

test("POST /api/analisar com o exemplo reproduz o mapa", async () => {
  const r = await fetch(base + "/api/analisar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ manifestos: manifestosDoExemplo() }),
  });
  assert.equal(r.status, 200);
  const dados = await r.json();
  assert.equal(dados.resumo.divergentes, 2);
  assert.deepEqual(dados.bloqueados, [
    "@cidade/auth",
    "@cidade/sessao",
    "@cidade/web",
  ]);
});

test("POST /api/analisar inválido é 400", async () => {
  const casos = [
    "não é json",
    JSON.stringify({}),
    JSON.stringify({ manifestos: [] }),
    JSON.stringify({ manifestos: [{ caminho: "package.json" }] }),
    JSON.stringify({
      manifestos: [{ caminho: "package.json", conteudo: "{quebrado" }],
    }),
  ];
  for (const corpo of casos) {
    const r = await fetch(base + "/api/analisar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpo,
    });
    assert.equal(r.status, 400, corpo);
    assert.ok((await r.json()).erro);
  }
});

test("POST /api/varrer lê um monorepo de verdade do disco", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "ara430-teste-"));
  try {
    mkdirSync(join(pasta, "packages", "a"), { recursive: true });
    mkdirSync(join(pasta, "packages", "b"), { recursive: true });
    mkdirSync(join(pasta, "node_modules", "lixo"), { recursive: true });
    writeFileSync(
      join(pasta, "package.json"),
      JSON.stringify({ name: "raiz", workspaces: ["packages/*"] }),
    );
    writeFileSync(
      join(pasta, "packages", "a", "package.json"),
      JSON.stringify({ name: "a", dependencies: { b: "workspace:*" } }),
    );
    writeFileSync(
      join(pasta, "packages", "b", "package.json"),
      JSON.stringify({ name: "b" }),
    );
    writeFileSync(
      join(pasta, "node_modules", "lixo", "package.json"),
      JSON.stringify({ name: "lixo" }),
    );
    const r = await fetch(base + "/api/varrer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pasta }),
    });
    assert.equal(r.status, 200);
    const dados = await r.json();
    assert.equal(dados.resumo.pacotes, 3);
    assert.deepEqual(dados.ordemBuild, ["b", "a"]);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("POST /api/varrer com pasta ruim é 400", async () => {
  for (const corpo of [{}, { pasta: "" }, { pasta: "/nao/existe/mesmo" }]) {
    const r = await fetch(base + "/api/varrer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    assert.equal(r.status, 400, JSON.stringify(corpo));
  }
});

test("rota desconhecida é 404 e método errado é 405", async () => {
  assert.equal((await fetch(base + "/api/inexistente")).status, 404);
  assert.equal((await fetch(base + "/api/mapa", { method: "POST" })).status, 405);
  assert.equal((await fetch(base + "/api/analisar")).status, 405);
  assert.equal((await fetch(base + "/", { method: "DELETE" })).status, 405);
});
