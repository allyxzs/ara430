// servidor.ts — interface web local e API JSON do ARA 430 Metrô.
//
// Escuta somente em 127.0.0.1: o mapa do seu monorepo nunca sai da
// máquina. A interface é uma parede de estação: azulejos azuis e
// brancos, placa de esmalte com o nome da estação, o mapa da rede
// emoldurado com linhas coloridas e estações clicáveis, legenda das
// linhas, avisos aos passageiros e a bilheteira onde você aponta a
// pasta do monorepo ou cola os manifestos. Fontes do sistema, sem CDN.

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { analisar } from "./mapa.ts";
import type { ManifestoBruto, Relatorio } from "./mapa.ts";
import { manifestosDoExemplo } from "./exemplo.ts";
import { coletarManifestos } from "./varredura.ts";

export const PORTA_PADRAO = 4300;
const LIMITE_CORPO = 2 * 1024 * 1024;

function pagina(): string {
  const exemplo = analisar(manifestosDoExemplo());
  const dados = JSON.stringify(exemplo).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ARA 430 Metrô — mapa do seu monorepo</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; color:#102a43;
         font-family: Arial, Helvetica, sans-serif; line-height:1.5;
         background-color:#eef4f9;
         background-image:
           linear-gradient(#c9dcea 2px, transparent 2px),
           linear-gradient(90deg, #c9dcea 2px, transparent 2px),
           linear-gradient(45deg, rgba(21,101,192,.06) 25%, transparent 25%, transparent 75%, rgba(21,101,192,.06) 75%);
         background-size:52px 52px, 52px 52px, 104px 104px; }
  :focus-visible { outline:3px solid #c62828; outline-offset:2px; }
  .parede { max-width:1060px; margin:0 auto; padding:28px 18px 48px; }

  /* Placa de estação em esmalte azul-marinho, parafusada na parede. */
  .placa-estacao { position:relative; background:#0d2c54; color:#fff;
    border:4px solid #fff; border-radius:8px; box-shadow:0 4px 0 rgba(13,44,84,.35);
    padding:22px 26px; display:flex; align-items:center; gap:22px; }
  .placa-estacao::before, .placa-estacao::after { content:""; position:absolute;
    top:10px; width:11px; height:11px; border-radius:50%;
    background:radial-gradient(circle at 35% 35%, #eceff1, #78909c 70%); }
  .placa-estacao::before { left:10px; } .placa-estacao::after { right:10px; }
  .roundel { flex:0 0 auto; width:92px; height:92px; border:13px solid #e53935;
    border-radius:50%; display:grid; place-items:center; position:relative;
    background:#0d2c54; }
  .roundel span { position:absolute; left:-24px; right:-24px; top:50%;
    transform:translateY(-50%); background:#0d2c54; color:#fff; text-align:center;
    font-weight:bold; font-size:1.5rem; letter-spacing:.14em; padding:2px 0; }
  .placa-estacao h1 { margin:0; font-size:clamp(1.9rem,5vw,3rem);
    letter-spacing:.06em; text-transform:uppercase; line-height:1.05; }
  .placa-estacao .slogan { margin:6px 0 0; color:#bcd6f2; font-size:1.12rem; }
  .placa-estacao .linha-info { margin:2px 0 0; color:#7fa8cf; font-size:.95rem;
    letter-spacing:.12em; text-transform:uppercase; }

  /* O mapa da rede, emoldurado como nas estações. */
  .moldura-mapa { margin-top:26px; background:#fdfefe; border:6px solid #0d2c54;
    border-radius:4px; box-shadow:0 6px 0 rgba(13,44,84,.3); padding:14px 10px 6px; }
  .moldura-mapa h2 { margin:2px 10px 4px; font-size:1.05rem; letter-spacing:.18em;
    text-transform:uppercase; color:#0d2c54; }
  #mapa { width:100%; height:auto; display:block; }
  #mapa .estacao { cursor:pointer; }
  #mapa .estacao:hover circle.anel, #mapa .estacao:focus circle.anel { stroke:#c62828; }
  #mapa text { font-family: Arial, Helvetica, sans-serif; }
  .legenda { display:flex; flex-wrap:wrap; gap:10px 26px; padding:10px 14px 14px;
    border-top:2px solid #c9dcea; }
  .legenda .item { display:inline-flex; align-items:center; gap:9px; font-size:.98rem; }
  .legenda .traco { width:38px; height:8px; border-radius:4px; display:inline-block; }
  .legenda .nota { color:#455a64; font-size:.92rem; }

  /* Avisos aos passageiros: faixa amarela de serviço. */
  .avisos { margin-top:22px; background:#fff8e1; border:3px solid #f9a825;
    border-radius:4px; padding:14px 20px 16px; }
  .avisos h2 { margin:0 0 8px; font-size:1.02rem; letter-spacing:.16em;
    text-transform:uppercase; color:#7a5200; }
  .avisos ul { margin:0; padding-left:22px; }
  .avisos li { margin:4px 0; }
  .avisos .tudo-certo { color:#2e7d32; font-weight:bold; }

  /* Placa da estação selecionada, em azulejo. */
  .placa-detalhe { margin-top:22px; background:#fff; border:4px solid #1565c0;
    border-radius:4px; padding:0 0 16px; box-shadow:0 4px 0 rgba(21,101,192,.3); }
  .placa-detalhe .nome { background:#0d2c54; color:#fff; padding:12px 20px;
    font-size:1.45rem; font-weight:bold; letter-spacing:.04em; }
  .placa-detalhe .nome small { color:#bcd6f2; font-size:.95rem; font-weight:normal; }
  .placa-detalhe p { margin:12px 20px 0; }
  .placa-detalhe .rotulo { font-weight:bold; color:#0d2c54;
    text-transform:uppercase; letter-spacing:.1em; font-size:.85rem; }

  /* Itinerário da ordem de build: estações em sequência numa linha. */
  .itinerario { margin-top:22px; background:#fdfefe; border:3px solid #0d2c54;
    border-radius:4px; padding:14px 20px 18px; overflow-x:auto; }
  .itinerario h2 { margin:0 0 12px; font-size:1.02rem; letter-spacing:.16em;
    text-transform:uppercase; color:#0d2c54; }
  .sequencia { display:flex; align-items:flex-start; min-width:min-content; }
  .parada { display:flex; flex-direction:column; align-items:center; min-width:86px;
    text-align:center; font-size:.88rem; }
  .parada .ponto { width:18px; height:18px; border-radius:50%; background:#fff;
    border:5px solid #2e7d32; margin-bottom:6px; }
  .parada.bloqueada .ponto { border-color:#c62828; }
  .trecho { flex:1 0 26px; height:7px; background:#2e7d32; border-radius:4px;
    margin-top:6px; }
  .trecho.bloqueado { background:repeating-linear-gradient(90deg,#c62828 0 8px,#fff 8px 14px); }

  /* Bilheteira: onde você aponta a pasta ou cola os manifestos. */
  .bilheteira { margin-top:26px; background:#0d2c54; color:#fff; border-radius:8px;
    border:4px solid #fff; box-shadow:0 4px 0 rgba(13,44,84,.35); padding:20px 24px 24px; }
  .bilheteira h2 { margin:0 0 4px; letter-spacing:.16em; text-transform:uppercase;
    font-size:1.05rem; }
  .bilheteira p { color:#bcd6f2; margin:4px 0 14px; }
  .bilheteira label { display:block; font-weight:bold; margin:14px 0 6px; }
  .bilheteira input[type="text"], .bilheteira textarea { width:100%; padding:11px 13px;
    border:3px solid #7fa8cf; border-radius:4px; font-size:1rem;
    font-family:"DejaVu Sans Mono", Consolas, monospace; background:#fff; color:#102a43; }
  .bilheteira textarea { min-height:110px; }
  .botoes { display:flex; flex-wrap:wrap; gap:12px; margin-top:16px; }
  button { font:inherit; font-weight:bold; cursor:pointer; border-radius:4px;
    padding:12px 22px; border:3px solid #fff; background:#e53935; color:#fff;
    letter-spacing:.05em; text-transform:uppercase; }
  button.secundario { background:#fff; color:#0d2c54; }
  button:hover { filter:brightness(1.12); }
  #status { min-height:1.5em; margin-top:12px; color:#ffe082; font-weight:bold; }
  footer { margin-top:26px; color:#37474f; font-size:.95rem; text-align:center; }
</style>
</head>
<body>
<div class="parede">
  <header class="placa-estacao">
    <div class="roundel" aria-hidden="true"><span>430</span></div>
    <div>
      <h1>Estação Metrô</h1>
      <p class="slogan">Cada pacote, uma estação; cada dependência, uma baldeação.</p>
      <p class="linha-info">ARA 430 · mapa de monorepo · 100% local</p>
    </div>
  </header>

  <section class="moldura-mapa" aria-label="Mapa da rede de pacotes">
    <h2>Mapa da rede — <span id="titulo-mapa">monorepo de exemplo</span></h2>
    <svg id="mapa" role="img" aria-label="Traçado das linhas do monorepo com estações clicáveis"></svg>
    <div class="legenda" id="legenda"></div>
  </section>

  <section class="avisos" aria-label="Avisos aos passageiros">
    <h2>Avisos aos passageiros</h2>
    <div id="avisos" aria-live="polite"></div>
  </section>

  <section class="placa-detalhe" aria-label="Placa da estação selecionada">
    <div class="nome" id="detalhe-nome">Selecione uma estação</div>
    <div id="detalhe-corpo"><p>Clique numa estação do mapa para ver as baldeações dela.</p></div>
  </section>

  <section class="itinerario" aria-label="Ordem de build">
    <h2>Itinerário de build — dependências primeiro</h2>
    <div class="sequencia" id="sequencia"></div>
  </section>

  <section class="bilheteira" aria-label="Bilheteira: traçar outro mapa">
    <h2>Bilheteira — traçar outro mapa</h2>
    <p>Aponte a pasta do seu monorepo (a varredura roda nesta máquina e lê só
    <code>package.json</code>, <code>pnpm-workspace.yaml</code> e <code>lerna.json</code>),
    ou cole um JSON de manifestos no formato
    <code>[{"caminho":"packages/ui/package.json","conteudo":"{...}"}]</code>.</p>
    <label for="campo-pasta">Pasta do monorepo</label>
    <input type="text" id="campo-pasta" placeholder="/home/voce/meu-monorepo" autocomplete="off">
    <label for="campo-manifestos">Ou manifestos colados (JSON)</label>
    <textarea id="campo-manifestos" placeholder='[{"caminho":"package.json","conteudo":"{\\"name\\":\\"raiz\\",\\"workspaces\\":[\\"packages/*\\"]}"}]'></textarea>
    <div class="botoes">
      <button type="button" id="botao-varrer">Traçar da pasta</button>
      <button type="button" id="botao-colado" class="secundario">Traçar do colado</button>
      <button type="button" id="botao-exemplo" class="secundario">Voltar ao exemplo</button>
    </div>
    <p id="status" aria-live="polite"></p>
  </section>

  <footer>ARA 430 Metrô roda só em 127.0.0.1 — nenhum manifesto sai desta máquina.
  CLI: <code>bin/ara430 demo · scan &lt;pasta&gt; · serve · grafico</code></footer>
</div>
<script>
"use strict";
var relatorio = ${dados};
var exemplo = relatorio;
function curto(nome) { var i = nome.lastIndexOf("/"); return i < 0 ? nome : nome.slice(i + 1); }
function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

function desenhar(r) {
  relatorio = r;
  var pacotes = r.pacotes;
  var maxCol = 0, maxFil = 0;
  pacotes.forEach(function (p) { maxCol = Math.max(maxCol, p.coluna); maxFil = Math.max(maxFil, p.fileira); });
  var margemX = 70, margemY = 46, passoX = 210, passoY = 64;
  var largura = margemX * 2 + Math.max(maxCol, 0) * passoX + 120;
  var altura = margemY * 2 + Math.max(maxFil, 0) * passoY;
  var corLinha = {};
  r.linhas.forEach(function (l) { corLinha[l.nome] = l.cor; });
  var pos = {};
  pacotes.forEach(function (p) {
    pos[p.nome] = { x: margemX + p.coluna * passoX, y: margemY + p.fileira * passoY, cor: corLinha[p.linha] || "#1565c0" };
  });
  var svg = [];
  r.baldeacoes.forEach(function (b) {
    var de = pos[b.de], para = pos[b.para];
    if (!de || !para) return;
    var emCiclo = r.ciclos.some(function (c) { return c.indexOf(b.de) >= 0 && c.indexOf(b.para) >= 0; });
    svg.push('<line x1="' + de.x + '" y1="' + de.y + '" x2="' + para.x + '" y2="' + para.y + '" stroke="' + (emCiclo ? "#c62828" : "#90a4ae") + '" stroke-width="' + (emCiclo ? 3 : 2) + '" stroke-dasharray="5 4" opacity="0.8"/>');
  });
  r.linhas.forEach(function (l) {
    if (l.estacoes.length < 2) return;
    var pontos = l.estacoes.map(function (n) { return pos[n].x + "," + pos[n].y; }).join(" ");
    svg.push('<polyline points="' + pontos + '" fill="none" stroke="' + l.cor + '" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>');
  });
  pacotes.forEach(function (p) {
    var q = pos[p.nome];
    var baldeia = p.dependenciasInternas.length > 0 || p.dependentes.length > 0;
    var ancora = p.coluna === maxCol && maxCol > 0 ? "end" : "start";
    var dx = ancora === "end" ? -16 : 16;
    svg.push('<g class="estacao" data-nome="' + esc(p.nome) + '" tabindex="0" role="button" aria-label="Estação ' + esc(p.nome) + '">');
    if (baldeia) svg.push('<circle cx="' + q.x + '" cy="' + q.y + '" r="12" fill="#fff" stroke="#263238" stroke-width="2.5"/>');
    svg.push('<circle class="anel" cx="' + q.x + '" cy="' + q.y + '" r="7.5" fill="#fff" stroke="' + q.cor + '" stroke-width="4.5"/>');
    svg.push('<text x="' + (q.x + dx) + '" y="' + (q.y + 5) + '" text-anchor="' + ancora + '" font-size="15" font-weight="bold" fill="#102a43">' + esc(curto(p.nome)) + '</text>');
    svg.push("</g>");
  });
  var mapa = document.getElementById("mapa");
  mapa.setAttribute("viewBox", "0 0 " + largura + " " + altura);
  mapa.innerHTML = svg.join("");
  mapa.querySelectorAll(".estacao").forEach(function (el) {
    el.addEventListener("click", function () { mostrarEstacao(el.getAttribute("data-nome")); });
    el.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); mostrarEstacao(el.getAttribute("data-nome")); }
    });
  });

  document.getElementById("legenda").innerHTML = r.linhas.map(function (l) {
    return '<span class="item"><span class="traco" style="background:' + l.cor + '"></span>' +
      esc(l.rotulo) + " (" + l.estacoes.length + " estações)</span>";
  }).join("") + '<span class="nota">tracejado cinza = baldeação (dependência interna) · tracejado vermelho = ciclo · anel duplo = estação de baldeação</span>';

  var avisos = [];
  r.ciclos.forEach(function (c) { avisos.push("Ciclo na linha: " + c.join(" ⇄ ") + " — o trem gira e não sai do lugar; a ordem de build fica bloqueada."); });
  r.orfaos.forEach(function (n) { avisos.push("Estação órfã: " + n + " não depende de ninguém da rede e ninguém depende dela."); });
  r.foraDosWorkspaces.forEach(function (n) { avisos.push("Fora do mapa oficial: " + n + " está fora dos workspaces declarados."); });
  r.divergentes.forEach(function (d) {
    avisos.push("Versões divergentes de " + d.nome + ": " + d.versoes.map(function (v) { return v.versao + " em " + v.pacotes.map(curto).join(", "); }).join(" · ") + ".");
  });
  r.avisos.forEach(function (a) { avisos.push(a); });
  document.getElementById("avisos").innerHTML = avisos.length === 0
    ? '<p class="tudo-certo">Serviço normal em todas as linhas: sem ciclos, órfãos ou divergências.</p>'
    : "<ul>" + avisos.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>";

  var paradas = r.ordemParcial.map(function (n) { return { nome: n, bloqueada: false }; })
    .concat(r.bloqueados.map(function (n) { return { nome: n, bloqueada: true }; }));
  document.getElementById("sequencia").innerHTML = paradas.map(function (parada, i) {
    var trecho = i < paradas.length - 1
      ? '<div class="trecho' + (paradas[i + 1].bloqueada ? " bloqueado" : "") + '"></div>' : "";
    return '<div class="parada' + (parada.bloqueada ? " bloqueada" : "") + '"><div class="ponto"></div>' +
      esc(curto(parada.nome)) + (parada.bloqueada ? "<br>(bloqueada)" : "") + "</div>" + trecho;
  }).join("") || "<p>Nenhum pacote compilável.</p>";

  if (pacotes.length > 0) mostrarEstacao(pacotes[0].nome);
}

function mostrarEstacao(nome) {
  var p = null;
  relatorio.pacotes.forEach(function (q) { if (q.nome === nome) p = q; });
  if (!p) return;
  document.getElementById("detalhe-nome").innerHTML =
    esc(p.nome) + " <small>" + esc(p.versao ? "v" + p.versao : "") + " · " + esc(p.caminho) + "</small>";
  function lista(titulo, itens) {
    return '<p><span class="rotulo">' + titulo + ":</span> " +
      (itens.length ? itens.map(esc).join(", ") : "nenhuma") + "</p>";
  }
  document.getElementById("detalhe-corpo").innerHTML =
    lista("Linha", [p.linha + (p.raiz ? " (terminal raiz)" : "") + (p.dentroDosWorkspaces ? "" : " — fora dos workspaces")]) +
    lista("Baldeações de saída (depende de)", p.dependenciasInternas) +
    lista("Baldeações de chegada (quem depende dela)", p.dependentes) +
    lista("Ligações externas", p.dependenciasExternas.map(function (d) { return d.nome + " " + d.versao; }));
}

function status(texto) { document.getElementById("status").textContent = texto; }
function postar(url, corpo, titulo) {
  status("Traçando o mapa…");
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, dados: d }; }); })
    .then(function (res) {
      if (!res.ok) { status("Não deu para traçar: " + (res.dados.erro || "erro desconhecido")); return; }
      document.getElementById("titulo-mapa").textContent = titulo;
      desenhar(res.dados);
      status("Mapa traçado: " + res.dados.resumo.pacotes + " estações, " +
        res.dados.resumo.baldeacoes + " baldeações, " + res.dados.resumo.ciclos + " ciclo(s).");
    })
    .catch(function (e) { status("Falha ao falar com o servidor local: " + e.message); });
}
document.getElementById("botao-varrer").addEventListener("click", function () {
  var pasta = document.getElementById("campo-pasta").value.trim();
  if (!pasta) { status("Informe a pasta do monorepo."); return; }
  postar("/api/varrer", { pasta: pasta }, pasta);
});
document.getElementById("botao-colado").addEventListener("click", function () {
  var texto = document.getElementById("campo-manifestos").value.trim();
  var manifestos;
  try { manifestos = JSON.parse(texto); } catch (e) { status("JSON inválido: " + e.message); return; }
  postar("/api/analisar", { manifestos: manifestos }, "manifestos colados");
});
document.getElementById("botao-exemplo").addEventListener("click", function () {
  document.getElementById("titulo-mapa").textContent = "monorepo de exemplo";
  desenhar(exemplo);
  status("De volta ao monorepo de exemplo.");
});
desenhar(relatorio);
</script>
</body>
</html>
`;
}

function responderJson(res: ServerResponse, status: number, dados: unknown): void {
  const corpo = JSON.stringify(dados);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(corpo),
  });
  res.end(corpo);
}

function lerCorpo(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = [];
    let total = 0;
    req.on("data", (parte: Buffer) => {
      total += parte.length;
      if (total > LIMITE_CORPO) {
        reject(new Error("corpo grande demais"));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on("end", () => resolve(Buffer.concat(partes).toString("utf-8")));
    req.on("error", reject);
  });
}

function manifestosValidos(valor: unknown): ManifestoBruto[] | null {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > 2000) {
    return null;
  }
  const manifestos: ManifestoBruto[] = [];
  for (const item of valor) {
    if (typeof item !== "object" || item === null) return null;
    const registro = item as Record<string, unknown>;
    if (
      typeof registro.caminho !== "string" ||
      typeof registro.conteudo !== "string" ||
      registro.caminho.trim() === ""
    ) {
      return null;
    }
    manifestos.push({ caminho: registro.caminho, conteudo: registro.conteudo });
  }
  return manifestos;
}

export function criarServidor(): Server {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const rota = url.pathname;
    const metodo = req.method ?? "GET";
    try {
      if (rota === "/") {
        if (metodo !== "GET") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        const html = pagina();
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": Buffer.byteLength(html),
        });
        return res.end(html);
      }
      if (rota === "/api/saude") {
        if (metodo !== "GET") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        return responderJson(res, 200, { ok: true, servico: "ara430-metro" });
      }
      if (rota === "/api/exemplo") {
        if (metodo !== "GET") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        return responderJson(res, 200, { manifestos: manifestosDoExemplo() });
      }
      if (rota === "/api/mapa") {
        if (metodo !== "GET") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        return responderJson(res, 200, analisar(manifestosDoExemplo()));
      }
      if (rota === "/api/estacao") {
        if (metodo !== "GET") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        const nome = url.searchParams.get("nome");
        if (!nome) {
          return responderJson(res, 400, { erro: "informe ?nome=<pacote>" });
        }
        const relatorio: Relatorio = analisar(manifestosDoExemplo());
        const pacote = relatorio.pacotes.find((p) => p.nome === nome);
        if (!pacote) {
          return responderJson(res, 404, {
            erro: `estação não encontrada no exemplo: ${nome}`,
          });
        }
        return responderJson(res, 200, pacote);
      }
      if (rota === "/api/analisar" || rota === "/api/varrer") {
        if (metodo !== "POST") {
          return responderJson(res, 405, { erro: "método não permitido" });
        }
        let corpo: Record<string, unknown>;
        try {
          corpo = JSON.parse(await lerCorpo(req)) as Record<string, unknown>;
        } catch {
          return responderJson(res, 400, { erro: "corpo JSON inválido" });
        }
        if (rota === "/api/analisar") {
          const manifestos = manifestosValidos(corpo.manifestos);
          if (!manifestos) {
            return responderJson(res, 400, {
              erro: 'esperado {"manifestos":[{"caminho":"...","conteudo":"..."}]}',
            });
          }
          try {
            return responderJson(res, 200, analisar(manifestos));
          } catch (erro) {
            return responderJson(res, 400, {
              erro: erro instanceof Error ? erro.message : "manifesto inválido",
            });
          }
        }
        const pasta = corpo.pasta;
        if (typeof pasta !== "string" || pasta.trim() === "") {
          return responderJson(res, 400, { erro: 'esperado {"pasta":"/caminho"}' });
        }
        try {
          const manifestos = coletarManifestos(pasta);
          if (manifestos.length === 0) {
            return responderJson(res, 400, {
              erro: `nenhum manifesto encontrado em ${pasta}`,
            });
          }
          return responderJson(res, 200, analisar(manifestos));
        } catch (erro) {
          return responderJson(res, 400, {
            erro: erro instanceof Error ? erro.message : "pasta ilegível",
          });
        }
      }
      return responderJson(res, 404, { erro: `rota não encontrada: ${rota}` });
    } catch {
      return responderJson(res, 400, { erro: "requisição inválida" });
    }
  });
}

export function servir(porta: number = PORTA_PADRAO): Server {
  const servidor = criarServidor();
  servidor.listen(porta, "127.0.0.1", () => {
    console.log(`ARA 430 Metrô em http://127.0.0.1:${porta} (só nesta máquina)`);
  });
  return servidor;
}
