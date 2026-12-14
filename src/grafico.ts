// grafico.ts — SVG determinístico do mapa do exemplo (820×460).
//
// Parede de azulejos azuis e brancos, placa de estação em esmalte
// azul-marinho, o traçado das linhas com estações e baldeações e a
// legenda das linhas embaixo. Sem datas nem aleatoriedade: regenerar
// com `bin/ara430 grafico` produz exatamente os mesmos bytes.

import { analisar } from "./mapa.ts";
import { manifestosDoExemplo } from "./exemplo.ts";

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function nomeCurto(nome: string): string {
  const corte = nome.lastIndexOf("/");
  return corte < 0 ? nome : nome.slice(corte + 1);
}

export function gerarGrafico(): string {
  const relatorio = analisar(manifestosDoExemplo());
  const largura = 820;
  const altura = 460;
  const mapaX = 56;
  const mapaY = 128;
  const mapaL = 708;
  const mapaA = 252;
  const maxColuna = Math.max(...relatorio.pacotes.map((p) => p.coluna), 0);
  const maxFileira = Math.max(...relatorio.pacotes.map((p) => p.fileira), 0);
  const passoX = maxColuna === 0 ? 0 : mapaL / maxColuna;
  const passoY = maxFileira === 0 ? 0 : mapaA / maxFileira;
  const posicao = new Map<string, { x: number; y: number; cor: string }>();
  const corDaLinha = new Map(relatorio.linhas.map((l) => [l.nome, l.cor]));
  for (const pacote of relatorio.pacotes) {
    posicao.set(pacote.nome, {
      x: Math.round(mapaX + pacote.coluna * passoX),
      y: Math.round(mapaY + pacote.fileira * passoY),
      cor: corDaLinha.get(pacote.linha) ?? "#1565c0",
    });
  }

  const linhas: string[] = [];
  linhas.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="Mapa de metrô do monorepo de exemplo do ARA 430: ${relatorio.resumo.pacotes} estações em ${relatorio.resumo.linhas} linhas, ${relatorio.resumo.baldeacoes} baldeações, ${relatorio.resumo.ciclos} ciclo">`,
  );
  linhas.push(
    `<title>ARA 430 Metrô — mapa do monorepo de exemplo</title>`,
  );
  // Parede de azulejos: grade azul-clara sobre branco.
  linhas.push(`<rect width="${largura}" height="${altura}" fill="#f4f8fb"/>`);
  for (let x = 0; x <= largura; x += 41) {
    linhas.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${altura}" stroke="#c9dcea" stroke-width="2"/>`,
    );
  }
  for (let y = 0; y <= altura; y += 41) {
    linhas.push(
      `<line x1="0" y1="${y}" x2="${largura}" y2="${y}" stroke="#c9dcea" stroke-width="2"/>`,
    );
  }
  // Azulejos decorativos alternados nos cantos da parede.
  for (let i = 0; i < 20; i++) {
    if (i % 2 === 0) {
      linhas.push(
        `<rect x="${i * 41 + 3}" y="3" width="35" height="35" fill="#dcebf6"/>`,
      );
      linhas.push(
        `<rect x="${i * 41 + 3}" y="${altura - 38}" width="35" height="35" fill="#dcebf6"/>`,
      );
    }
  }

  // Placa de estação em esmalte.
  linhas.push(
    `<rect x="150" y="52" width="520" height="58" rx="6" fill="#0d2c54" stroke="#ffffff" stroke-width="3"/>`,
  );
  linhas.push(
    `<circle cx="196" cy="81" r="19" fill="none" stroke="#e53935" stroke-width="7"/>`,
  );
  linhas.push(
    `<rect x="172" y="74" width="48" height="14" fill="#0d2c54"/>`,
  );
  linhas.push(
    `<text x="196" y="86" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">430</text>`,
  );
  linhas.push(
    `<text x="428" y="79" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="bold" letter-spacing="3" fill="#ffffff">ESTAÇÃO METRÔ</text>`,
  );
  linhas.push(
    `<text x="428" y="100" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#bcd6f2">Cada pacote, uma estação — monorepo de exemplo, ${relatorio.resumo.pacotes} estações</text>`,
  );

  // Baldeações (dependências internas) por baixo das linhas.
  for (const baldeacao of relatorio.baldeacoes) {
    const de = posicao.get(baldeacao.de);
    const para = posicao.get(baldeacao.para);
    if (!de || !para) continue;
    const emCiclo = relatorio.ciclos.some(
      (ciclo) => ciclo.includes(baldeacao.de) && ciclo.includes(baldeacao.para),
    );
    linhas.push(
      `<line x1="${de.x}" y1="${de.y}" x2="${para.x}" y2="${para.y}" stroke="${emCiclo ? "#c62828" : "#90a4ae"}" stroke-width="${emCiclo ? 3 : 2}" stroke-dasharray="5 4" opacity="0.85"/>`,
    );
  }

  // Linhas coloridas ligando as estações de cada pasta.
  for (const linha of relatorio.linhas) {
    const pontos = linha.estacoes
      .map((nome) => posicao.get(nome))
      .filter((p): p is { x: number; y: number; cor: string } => Boolean(p))
      .map((p) => `${p.x},${p.y}`)
      .join(" ");
    if (linha.estacoes.length > 1) {
      linhas.push(
        `<polyline points="${pontos}" fill="none" stroke="${linha.cor}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>`,
      );
    }
  }

  // Estações: círculo branco com anel da linha; baldeação ganha anel duplo.
  for (const pacote of relatorio.pacotes) {
    const p = posicao.get(pacote.nome);
    if (!p) continue;
    const baldeia =
      pacote.dependenciasInternas.length > 0 || pacote.dependentes.length > 0;
    if (baldeia) {
      linhas.push(
        `<circle cx="${p.x}" cy="${p.y}" r="11" fill="#ffffff" stroke="#263238" stroke-width="2.5"/>`,
      );
    }
    linhas.push(
      `<circle cx="${p.x}" cy="${p.y}" r="7" fill="#ffffff" stroke="${p.cor}" stroke-width="4"/>`,
    );
    const ancora = pacote.coluna === maxColuna ? "end" : "start";
    const dx = pacote.coluna === maxColuna ? -14 : 14;
    linhas.push(
      `<text x="${p.x + dx}" y="${p.y + 4}" text-anchor="${ancora}" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#102a43">${escapar(nomeCurto(pacote.nome))}</text>`,
    );
  }

  // Legenda das linhas.
  let legendaX = 56;
  for (const linha of relatorio.linhas) {
    const rotulo = `${linha.rotulo} (${linha.estacoes.length})`;
    linhas.push(
      `<line x1="${legendaX}" y1="414" x2="${legendaX + 26}" y2="414" stroke="${linha.cor}" stroke-width="7" stroke-linecap="round"/>`,
    );
    linhas.push(
      `<text x="${legendaX + 33}" y="419" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#102a43">${escapar(rotulo)}</text>`,
    );
    legendaX += 50 + rotulo.length * 7;
  }
  linhas.push(
    `<text x="410" y="444" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#455a64">${relatorio.resumo.baldeacoes} baldeações · ${relatorio.resumo.ciclos} ciclo · ${relatorio.resumo.orfaos} órfão · ${relatorio.resumo.divergentes} divergentes · ordem de build parcial com ${relatorio.ordemParcial.length} estações</text>`,
  );

  linhas.push(`</svg>`);
  return linhas.join("\n") + "\n";
}
