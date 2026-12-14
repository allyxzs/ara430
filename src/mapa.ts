// mapa.ts — núcleo do ARA 430 Metrô.
//
// Lê manifestos de um monorepo local (package.json de cada pacote, mais
// os manifestos simples pnpm-workspace.yaml e lerna.json que declaram os
// workspaces) e monta o mapa: grafo de dependências internas, ciclos
// (componentes fortemente conexos), pacotes órfãos, pacotes fora dos
// workspaces declarados, dependências externas com versões divergentes
// entre pacotes e a ordem topológica de build (dependências primeiro).
//
// Tudo determinístico: mesma entrada, mesmo relatório, byte a byte.
// Nada aqui toca rede ou disco — quem lê arquivos é varredura.ts.

export interface ManifestoBruto {
  caminho: string;
  conteudo: string;
}

export interface DependenciaExterna {
  nome: string;
  versao: string;
  tipo: string;
}

export interface Pacote {
  nome: string;
  versao: string;
  caminho: string;
  pasta: string;
  linha: string;
  raiz: boolean;
  dentroDosWorkspaces: boolean;
  dependenciasInternas: string[];
  dependenciasExternas: DependenciaExterna[];
  dependentes: string[];
  camada: number;
  coluna: number;
  fileira: number;
}

export interface Baldeacao {
  de: string;
  para: string;
  tipo: string;
  versao: string;
}

export interface Divergente {
  nome: string;
  versoes: { versao: string; pacotes: string[] }[];
}

export interface Linha {
  nome: string;
  rotulo: string;
  cor: string;
  estacoes: string[];
}

export interface Relatorio {
  pacotes: Pacote[];
  baldeacoes: Baldeacao[];
  ciclos: string[][];
  orfaos: string[];
  foraDosWorkspaces: string[];
  divergentes: Divergente[];
  externas: { nome: string; versoes: string[]; pacotes: string[] }[];
  ordemBuild: string[] | null;
  ordemParcial: string[];
  bloqueados: string[];
  linhas: Linha[];
  padroesWorkspaces: string[];
  avisos: string[];
  resumo: {
    pacotes: number;
    baldeacoes: number;
    ciclos: number;
    orfaos: number;
    foraDosWorkspaces: number;
    divergentes: number;
    externas: number;
    linhas: number;
  };
}

const TIPOS_DEPENDENCIA = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

// Cores das linhas do mapa, na ordem em que linhas novas aparecem
// (ordenadas pelo nome da pasta). Vermelho, azul, verde, laranja,
// roxo, turquesa, rosa, marrom — como um mapa de metrô de verdade.
export const CORES_LINHAS = [
  "#c62828",
  "#1565c0",
  "#2e7d32",
  "#ef6c00",
  "#6a1b9a",
  "#00838f",
  "#ad1457",
  "#4e342e",
  "#283593",
  "#558b2f",
];

function ordenar(textos: string[]): string[] {
  return [...textos].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function pastaDe(caminho: string): string {
  const limpo = caminho.replace(/\\/g, "/").replace(/^\.\//, "");
  const corte = limpo.lastIndexOf("/");
  return corte < 0 ? "." : limpo.slice(0, corte);
}

function nomeBase(caminho: string): string {
  const limpo = caminho.replace(/\\/g, "/");
  const corte = limpo.lastIndexOf("/");
  return corte < 0 ? limpo : limpo.slice(corte + 1);
}

interface ManifestoPacote {
  caminho: string;
  pasta: string;
  nome: string;
  versao: string;
  dependencias: { nome: string; versao: string; tipo: string }[];
  padroes: string[];
}

function lerObjeto(valor: unknown): Record<string, unknown> {
  if (typeof valor === "object" && valor !== null && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return {};
}

function lerTexto(valor: unknown): string {
  return typeof valor === "string" ? valor : "";
}

function padroesDeWorkspaces(bruto: unknown): string[] {
  if (Array.isArray(bruto)) {
    return bruto.filter((p): p is string => typeof p === "string");
  }
  const objeto = lerObjeto(bruto);
  if (Array.isArray(objeto.packages)) {
    return objeto.packages.filter((p): p is string => typeof p === "string");
  }
  return [];
}

// pnpm-workspace.yaml simples: só a lista `packages:` com itens `- '...'`
// (aspas simples, duplas ou sem aspas). Sem parser de YAML de verdade —
// é o formato que o pnpm gera e o que aparece em monorepos reais.
export function padroesDoPnpmWorkspace(conteudo: string): string[] {
  const padroes: string[] = [];
  let dentro = false;
  for (const linhaBruta of conteudo.split(/\r?\n/)) {
    const linha = linhaBruta.replace(/#.*$/, "");
    if (/^packages\s*:/.test(linha)) {
      dentro = true;
      continue;
    }
    if (dentro) {
      const item = linha.match(/^\s*-\s*(.+?)\s*$/);
      if (item) {
        padroes.push(item[1].replace(/^['"]|['"]$/g, ""));
      } else if (/^\S/.test(linha) && linha.trim() !== "") {
        dentro = false;
      }
    }
  }
  return padroes;
}

// Um padrão de workspace casa com a pasta de um pacote?
// "packages/*" casa "packages/ui" (um nível), "packages/**" casa
// qualquer profundidade abaixo de packages/, "apps/web" é exato e
// "*" casa qualquer pasta de um nível. Padrões com "!" excluem.
export function padraoCasa(padrao: string, pasta: string): boolean {
  const p = padrao.replace(/\\/g, "/").replace(/\/+$/, "");
  if (p === "" || p === ".") return pasta === ".";
  if (p.endsWith("/**")) {
    const prefixo = p.slice(0, -3);
    return pasta === prefixo || pasta.startsWith(prefixo + "/");
  }
  const partesPadrao = p.split("/");
  const partesPasta = pasta.split("/");
  if (partesPadrao.length !== partesPasta.length) return false;
  return partesPadrao.every(
    (parte, i) => parte === "*" || parte === partesPasta[i],
  );
}

export function dentroDosPadroes(padroes: string[], pasta: string): boolean {
  if (pasta === ".") return true;
  let dentro = false;
  for (const padrao of padroes) {
    if (padrao.startsWith("!")) {
      if (padraoCasa(padrao.slice(1), pasta)) dentro = false;
    } else if (padraoCasa(padrao, pasta)) {
      dentro = true;
    }
  }
  return dentro;
}

function analisarManifestos(manifestos: ManifestoBruto[]): {
  pacotesBrutos: ManifestoPacote[];
  padroes: string[];
  avisos: string[];
} {
  const pacotesBrutos: ManifestoPacote[] = [];
  const padroes: string[] = [];
  const avisos: string[] = [];

  const ordenados = [...manifestos].sort((a, b) =>
    a.caminho < b.caminho ? -1 : a.caminho > b.caminho ? 1 : 0,
  );

  for (const manifesto of ordenados) {
    const base = nomeBase(manifesto.caminho);
    if (base === "pnpm-workspace.yaml" || base === "pnpm-workspace.yml") {
      padroes.push(...padroesDoPnpmWorkspace(manifesto.conteudo));
      continue;
    }
    if (base !== "package.json" && base !== "lerna.json") {
      avisos.push(`manifesto ignorado (não reconhecido): ${manifesto.caminho}`);
      continue;
    }
    let dados: Record<string, unknown>;
    try {
      dados = lerObjeto(JSON.parse(manifesto.conteudo));
    } catch {
      throw new Error(`JSON inválido em ${manifesto.caminho}`);
    }
    if (base === "lerna.json") {
      padroes.push(...padroesDeWorkspaces(dados.packages));
      continue;
    }
    const nome = lerTexto(dados.name).trim();
    if (nome === "") {
      avisos.push(`package.json sem "name", ignorado: ${manifesto.caminho}`);
      continue;
    }
    const dependencias: ManifestoPacote["dependencias"] = [];
    for (const tipo of TIPOS_DEPENDENCIA) {
      const bloco = lerObjeto(dados[tipo]);
      for (const nomeDep of ordenar(Object.keys(bloco))) {
        dependencias.push({
          nome: nomeDep,
          versao: lerTexto(bloco[nomeDep]),
          tipo,
        });
      }
    }
    const proprios = padroesDeWorkspaces(dados.workspaces);
    if (pastaDe(manifesto.caminho) === ".") padroes.push(...proprios);
    pacotesBrutos.push({
      caminho: manifesto.caminho.replace(/\\/g, "/"),
      pasta: pastaDe(manifesto.caminho),
      nome,
      versao: lerTexto(dados.version),
      dependencias,
      padroes: proprios,
    });
  }

  // Nome duplicado: fica o primeiro (ordem de caminho), o resto vira aviso.
  const vistos = new Set<string>();
  const unicos: ManifestoPacote[] = [];
  for (const pacote of pacotesBrutos) {
    if (vistos.has(pacote.nome)) {
      avisos.push(
        `pacote duplicado "${pacote.nome}" em ${pacote.caminho}, ignorado`,
      );
      continue;
    }
    vistos.add(pacote.nome);
    unicos.push(pacote);
  }

  return {
    pacotesBrutos: unicos,
    padroes: ordenar([...new Set(padroes)]),
    avisos,
  };
}

// Componentes fortemente conexos (Kosaraju determinístico): cada SCC com
// mais de um pacote — ou um pacote que depende de si mesmo — é um ciclo.
function componentesFortes(
  nomes: string[],
  arestas: Map<string, string[]>,
): string[][] {
  const visitados = new Set<string>();
  const ordem: string[] = [];
  function visitar(nome: string): void {
    if (visitados.has(nome)) return;
    visitados.add(nome);
    for (const vizinho of ordenar(arestas.get(nome) ?? [])) visitar(vizinho);
    ordem.push(nome);
  }
  for (const nome of ordenar(nomes)) visitar(nome);

  const reversas = new Map<string, string[]>();
  for (const nome of nomes) reversas.set(nome, []);
  for (const [de, paras] of arestas) {
    for (const para of paras) reversas.get(para)?.push(de);
  }

  const atribuidos = new Set<string>();
  const componentes: string[][] = [];
  function coletar(nome: string, grupo: string[]): void {
    if (atribuidos.has(nome)) return;
    atribuidos.add(nome);
    grupo.push(nome);
    for (const vizinho of ordenar(reversas.get(nome) ?? [])) {
      coletar(vizinho, grupo);
    }
  }
  for (const nome of [...ordem].reverse()) {
    if (!atribuidos.has(nome)) {
      const grupo: string[] = [];
      coletar(nome, grupo);
      componentes.push(ordenar(grupo));
    }
  }
  return componentes.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function analisar(manifestos: ManifestoBruto[]): Relatorio {
  const { pacotesBrutos, padroes, avisos } = analisarManifestos(manifestos);
  const nomes = new Set(pacotesBrutos.map((p) => p.nome));

  const baldeacoes: Baldeacao[] = [];
  const internasPorPacote = new Map<string, string[]>();
  const externasPorPacote = new Map<string, DependenciaExterna[]>();
  const dependentesPorPacote = new Map<string, string[]>();
  for (const pacote of pacotesBrutos) {
    internasPorPacote.set(pacote.nome, []);
    externasPorPacote.set(pacote.nome, []);
    dependentesPorPacote.set(pacote.nome, []);
  }
  for (const pacote of pacotesBrutos) {
    for (const dep of pacote.dependencias) {
      if (nomes.has(dep.nome)) {
        baldeacoes.push({
          de: pacote.nome,
          para: dep.nome,
          tipo: dep.tipo,
          versao: dep.versao,
        });
        const internas = internasPorPacote.get(pacote.nome);
        if (internas && !internas.includes(dep.nome)) internas.push(dep.nome);
        const dependentes = dependentesPorPacote.get(dep.nome);
        if (dependentes && !dependentes.includes(pacote.nome)) {
          dependentes.push(pacote.nome);
        }
      } else {
        externasPorPacote.get(pacote.nome)?.push({
          nome: dep.nome,
          versao: dep.versao,
          tipo: dep.tipo,
        });
      }
    }
  }
  baldeacoes.sort((a, b) =>
    a.de === b.de
      ? a.para < b.para
        ? -1
        : a.para > b.para
          ? 1
          : 0
      : a.de < b.de
        ? -1
        : 1,
  );

  const todosNomes = pacotesBrutos.map((p) => p.nome);
  const componentes = componentesFortes(todosNomes, internasPorPacote);
  const ciclos = componentes.filter(
    (grupo) =>
      grupo.length > 1 ||
      (internasPorPacote.get(grupo[0]) ?? []).includes(grupo[0]),
  );

  // Camada (coluna no mapa): caminho mais longo de dependências até uma
  // folha, calculado sobre o DAG dos componentes — ciclo não infla.
  const componenteDe = new Map<string, number>();
  componentes.forEach((grupo, indice) => {
    for (const nome of grupo) componenteDe.set(nome, indice);
  });
  const camadaComponente = new Array<number>(componentes.length).fill(-1);
  function camadaDoComponente(indice: number): number {
    if (camadaComponente[indice] >= 0) return camadaComponente[indice];
    camadaComponente[indice] = 0;
    let maior = -1;
    for (const nome of componentes[indice]) {
      for (const dep of internasPorPacote.get(nome) ?? []) {
        const outro = componenteDe.get(dep);
        if (outro !== undefined && outro !== indice) {
          maior = Math.max(maior, camadaDoComponente(outro));
        }
      }
    }
    camadaComponente[indice] = maior + 1;
    return camadaComponente[indice];
  }
  componentes.forEach((_, indice) => camadaDoComponente(indice));

  // Linhas: uma por pasta de topo (apps, packages, ferramentas, raiz).
  const nomeLinha = (pasta: string): string =>
    pasta === "." ? "raiz" : pasta.split("/")[0];
  const linhasNomes = ordenar([
    ...new Set(pacotesBrutos.map((p) => nomeLinha(p.pasta))),
  ]);
  const corDaLinha = new Map<string, string>();
  linhasNomes.forEach((linha, indice) => {
    corDaLinha.set(linha, CORES_LINHAS[indice % CORES_LINHAS.length]);
  });

  const pacotes: Pacote[] = pacotesBrutos.map((bruto) => {
    const internas = ordenar(internasPorPacote.get(bruto.nome) ?? []);
    const camada = camadaComponente[componenteDe.get(bruto.nome) ?? 0] ?? 0;
    return {
      nome: bruto.nome,
      versao: bruto.versao,
      caminho: bruto.caminho,
      pasta: bruto.pasta,
      linha: nomeLinha(bruto.pasta),
      raiz: bruto.pasta === ".",
      dentroDosWorkspaces:
        padroes.length === 0 || dentroDosPadroes(padroes, bruto.pasta),
      dependenciasInternas: internas,
      dependenciasExternas: [...(externasPorPacote.get(bruto.nome) ?? [])].sort(
        (a, b) => (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0),
      ),
      dependentes: ordenar(dependentesPorPacote.get(bruto.nome) ?? []),
      camada,
      coluna: camada,
      fileira: 0,
    };
  });
  // Fileira dentro da coluna: ordem por linha, depois nome.
  const porColuna = new Map<number, Pacote[]>();
  for (const pacote of pacotes) {
    const lista = porColuna.get(pacote.coluna) ?? [];
    lista.push(pacote);
    porColuna.set(pacote.coluna, lista);
  }
  for (const lista of porColuna.values()) {
    lista
      .sort((a, b) =>
        a.linha === b.linha
          ? a.nome < b.nome
            ? -1
            : 1
          : a.linha < b.linha
            ? -1
            : 1,
      )
      .forEach((pacote, indice) => {
        pacote.fileira = indice;
      });
  }
  pacotes.sort((a, b) => (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0));

  const linhas: Linha[] = linhasNomes.map((linha) => ({
    nome: linha,
    rotulo: "Linha " + linha.charAt(0).toUpperCase() + linha.slice(1),
    cor: corDaLinha.get(linha) ?? CORES_LINHAS[0],
    estacoes: pacotes
      .filter((p) => p.linha === linha)
      .sort((a, b) => a.coluna - b.coluna || a.fileira - b.fileira)
      .map((p) => p.nome),
  }));

  const orfaos = ordenar(
    pacotes
      .filter(
        (p) =>
          !p.raiz &&
          p.dependenciasInternas.length === 0 &&
          p.dependentes.length === 0,
      )
      .map((p) => p.nome),
  );
  const foraDosWorkspaces = ordenar(
    pacotes.filter((p) => !p.dentroDosWorkspaces).map((p) => p.nome),
  );

  // Externas e divergências de versão entre pacotes.
  const usoExterno = new Map<
    string,
    Map<string, string[]>
  >();
  for (const pacote of pacotes) {
    for (const dep of pacote.dependenciasExternas) {
      const porVersao = usoExterno.get(dep.nome) ?? new Map<string, string[]>();
      const lista = porVersao.get(dep.versao) ?? [];
      if (!lista.includes(pacote.nome)) lista.push(pacote.nome);
      porVersao.set(dep.versao, lista);
      usoExterno.set(dep.nome, porVersao);
    }
  }
  const externas = ordenar([...usoExterno.keys()]).map((nome) => {
    const porVersao = usoExterno.get(nome) ?? new Map<string, string[]>();
    return {
      nome,
      versoes: ordenar([...porVersao.keys()]),
      pacotes: ordenar([...porVersao.values()].flat()),
    };
  });
  const divergentes: Divergente[] = externas
    .filter((externa) => externa.versoes.length > 1)
    .map((externa) => {
      const porVersao = usoExterno.get(externa.nome) ?? new Map();
      return {
        nome: externa.nome,
        versoes: externa.versoes.map((versao) => ({
          versao,
          pacotes: ordenar(porVersao.get(versao) ?? []),
        })),
      };
    });

  // Ordem de build: Kahn com desempate alfabético, dependências
  // primeiro, raiz fora (ela não compila). Com ciclo, sobra o parcial
  // e a lista de bloqueados — quem está no ciclo ou depende dele.
  const compilaveis = pacotes.filter((p) => !p.raiz).map((p) => p.nome);
  const pendentes = new Map<string, number>();
  for (const nome of compilaveis) {
    pendentes.set(
      nome,
      (internasPorPacote.get(nome) ?? []).filter((dep) =>
        compilaveis.includes(dep),
      ).length,
    );
  }
  const ordemParcial: string[] = [];
  const prontos = ordenar(
    compilaveis.filter((nome) => (pendentes.get(nome) ?? 0) === 0),
  );
  while (prontos.length > 0) {
    const nome = prontos.shift() as string;
    ordemParcial.push(nome);
    for (const dependente of ordenar(dependentesPorPacote.get(nome) ?? [])) {
      if (!pendentes.has(dependente)) continue;
      const restante = (pendentes.get(dependente) ?? 0) - 1;
      pendentes.set(dependente, restante);
      if (restante === 0) {
        prontos.push(dependente);
        prontos.sort();
      }
    }
  }
  const bloqueados = ordenar(
    compilaveis.filter((nome) => !ordemParcial.includes(nome)),
  );
  const ordemBuild = bloqueados.length === 0 ? [...ordemParcial] : null;

  return {
    pacotes,
    baldeacoes,
    ciclos,
    orfaos,
    foraDosWorkspaces,
    divergentes,
    externas,
    ordemBuild,
    ordemParcial,
    bloqueados,
    linhas,
    padroesWorkspaces: padroes,
    avisos,
    resumo: {
      pacotes: pacotes.length,
      baldeacoes: baldeacoes.length,
      ciclos: ciclos.length,
      orfaos: orfaos.length,
      foraDosWorkspaces: foraDosWorkspaces.length,
      divergentes: divergentes.length,
      externas: externas.length,
      linhas: linhas.length,
    },
  };
}
