// grafico.test.ts — o SVG gerado é determinístico e bate byte a byte
// com assets/grafico.svg versionado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gerarGrafico } from "../src/grafico.ts";

test("grafico é determinístico entre chamadas", () => {
  assert.equal(gerarGrafico(), gerarGrafico());
});

test("grafico bate byte a byte com assets/grafico.svg", () => {
  const emDisco = readFileSync(
    new URL("../assets/grafico.svg", import.meta.url),
    "utf-8",
  );
  assert.equal(gerarGrafico(), emDisco);
});

test("grafico é o mapa 820x460 com placa, linhas e legenda", () => {
  const svg = gerarGrafico();
  assert.match(svg, /width="820" height="460"/);
  assert.match(svg, /ESTAÇÃO METRÔ/);
  assert.match(svg, /Linha Packages \(8\)/);
  assert.match(svg, /13 baldeações · 1 ciclo · 1 órfão · 2 divergentes/);
  for (const estacao of ["tema", "ui", "auth", "sessao", "web", "legado"]) {
    assert.match(svg, new RegExp(`>${estacao}<`));
  }
});
