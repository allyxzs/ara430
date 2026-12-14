// exemplo.ts — monorepo fictício embutido, determinístico.
//
// A "Cidade": 12 pacotes em 4 linhas (raiz, apps, ferramentas,
// packages), com um ciclo de verdade (auth ⇄ sessao), um órfão
// (legado), um pacote fora dos workspaces (ferramentas/gerador) e
// duas dependências externas divergentes (react e zod). É o mesmo
// conteúdo da pasta exemplo/ no repositório.

import type { ManifestoBruto } from "./mapa.ts";

function manifesto(
  caminho: string,
  dados: Record<string, unknown>,
): ManifestoBruto {
  return { caminho, conteudo: JSON.stringify(dados, null, 2) + "\n" };
}

export function manifestosDoExemplo(): ManifestoBruto[] {
  return [
    manifesto("package.json", {
      name: "@cidade/raiz",
      version: "1.0.0",
      private: true,
      workspaces: ["apps/*", "packages/*"],
      devDependencies: { typescript: "^5.4.0" },
    }),
    manifesto("packages/tema/package.json", {
      name: "@cidade/tema",
      version: "2.1.0",
    }),
    manifesto("packages/icones/package.json", {
      name: "@cidade/icones",
      version: "1.4.0",
      dependencies: { "@cidade/tema": "workspace:*" },
    }),
    manifesto("packages/ui/package.json", {
      name: "@cidade/ui",
      version: "3.0.0",
      dependencies: {
        "@cidade/icones": "workspace:*",
        "@cidade/tema": "workspace:*",
        react: "^18.2.0",
      },
    }),
    manifesto("packages/dados/package.json", {
      name: "@cidade/dados",
      version: "0.9.0",
      dependencies: { zod: "^3.23.0" },
    }),
    manifesto("packages/api/package.json", {
      name: "@cidade/api",
      version: "1.2.0",
      dependencies: {
        "@cidade/dados": "workspace:*",
        axios: "^1.6.0",
        zod: "^3.22.0",
      },
    }),
    manifesto("packages/auth/package.json", {
      name: "@cidade/auth",
      version: "1.0.0",
      dependencies: {
        "@cidade/dados": "workspace:*",
        "@cidade/sessao": "workspace:*",
        jsonwebtoken: "^9.0.2",
      },
    }),
    manifesto("packages/sessao/package.json", {
      name: "@cidade/sessao",
      version: "1.0.0",
      dependencies: { "@cidade/auth": "workspace:*" },
    }),
    manifesto("packages/legado/package.json", {
      name: "@cidade/legado",
      version: "0.1.0",
      dependencies: { lodash: "^4.17.21" },
    }),
    manifesto("apps/web/package.json", {
      name: "@cidade/web",
      version: "4.0.0",
      dependencies: {
        "@cidade/api": "workspace:*",
        "@cidade/auth": "workspace:*",
        "@cidade/ui": "workspace:*",
        next: "14.2.0",
        react: "^18.3.1",
      },
    }),
    manifesto("apps/admin/package.json", {
      name: "@cidade/admin",
      version: "2.0.0",
      dependencies: {
        "@cidade/dados": "workspace:*",
        "@cidade/ui": "workspace:*",
        react: "^18.2.0",
      },
    }),
    manifesto("ferramentas/gerador/package.json", {
      name: "@cidade/gerador",
      version: "0.3.0",
      dependencies: { "@cidade/dados": "workspace:*" },
    }),
  ];
}
