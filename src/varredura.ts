// varredura.ts — coleta os manifestos de uma pasta local.
//
// Procura package.json, pnpm-workspace.yaml/.yml e lerna.json de forma
// recursiva, sem seguir links simbólicos e pulando node_modules e
// pastas de build. Só lê; nunca escreve na pasta varrida.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { ManifestoBruto } from "./mapa.ts";

const PASTAS_IGNORADAS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".next",
  ".turbo",
  ".cache",
]);

const ARQUIVOS = new Set([
  "package.json",
  "pnpm-workspace.yaml",
  "pnpm-workspace.yml",
  "lerna.json",
]);

const LIMITE_ARQUIVO = 1024 * 1024;
const LIMITE_MANIFESTOS = 2000;

export function coletarManifestos(pasta: string): ManifestoBruto[] {
  const raiz = resolve(pasta);
  const estado = statSync(raiz);
  if (!estado.isDirectory()) {
    throw new Error(`não é uma pasta: ${pasta}`);
  }
  const manifestos: ManifestoBruto[] = [];

  function varrer(dir: string): void {
    const entradas = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entrada of entradas) {
      if (manifestos.length >= LIMITE_MANIFESTOS) return;
      const caminho = join(dir, entrada.name);
      if (entrada.isDirectory()) {
        if (!PASTAS_IGNORADAS.has(entrada.name)) varrer(caminho);
      } else if (entrada.isFile() && ARQUIVOS.has(entrada.name)) {
        if (statSync(caminho).size <= LIMITE_ARQUIVO) {
          manifestos.push({
            caminho: relative(raiz, caminho).split("\\").join("/"),
            conteudo: readFileSync(caminho, "utf-8"),
          });
        }
      }
    }
  }

  varrer(raiz);
  manifestos.sort((a, b) => (a.caminho < b.caminho ? -1 : 1));
  return manifestos;
}
