// =====================================================================
// DUPLICA · telas/estoque.js
// Estoque das lojas: com o relatório de estoque do Avanço (estoque.csvpl,
// uma linha por produto em cada loja) mostra
//   - Negativos: os produtos com estoque negativo numa loja e em quais outras
//     lojas eles têm estoque (para achar a mercadoria e acertar);
//   - Procurar: um produto (código, código de barras ou nome) em todas as lojas;
//   - Reposição: os mais vendidos de cada loja e as transferências para não faltar.
// O relatório é subido aqui (botão "Atualizar estoque"), de preferência
// depois de cada balanço ou uma vez por semana.
// Quem vê: CD (Recebimento), Fiscal e gerente.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=5178f2f';
import { registrarAcoes, registrarCampo, registrarFormulario, avisar, executar } from '../nucleo/eventos.js?v=5178f2f';
import { desenhar } from '../nucleo/desenhar.js?v=5178f2f';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=5178f2f';
import { esc, brl, plural, dataHoraBR } from '../util/formato.js?v=5178f2f';
import { diagnosticoHtml, limparDiagnostico } from './estoque-diagnostico.js?v=5178f2f';
import { reposicaoHtml, limparReposicao } from './estoque-reposicao.js?v=5178f2f';

const ehFiscal = (p) => p.papel === 'gerente' || p.setor === 'Fiscal';
const numeroLoja = (f) => Number((/loja\s*(\d+)/i.exec(f?.nome || '') || [])[1]) || null;
const lojas = () => estado.filiais.map((f) => ({ n: numeroLoja(f), nome: f.nome })).filter((x) => x.n).sort((a, b) => a.n - b.n);
const nomeLoja = (n) => lojas().find((l) => l.n === Number(n))?.nome || `Loja ${n}`;
const curta = (n) => `Loja ${n}`;
const qtd = (q) => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const dataCurta = (iso) => (iso ? iso.split('-').reverse().map((x, k) => (k === 2 ? x.slice(2) : x)).join('/') : '—');
const MAX = 200;
const cod = (i) => String(i || '').padStart(6, '0');   // como aparece no Avanço

async function carregarResumo() {
  estado.esCarregando = true;
  try { estado.esResumo = await estado.api.estoqueResumo(); } catch (e) { avisar(e.message, true); estado.esResumo = { linhas: 0 }; }
  estado.esCarregando = false;
  desenhar();
}

async function carregarNegativos() {
  const loja = estado.esLoja || 3;
  estado.esNeg = { loja, lista: null };
  desenhar();
  try {
    const lista = await estado.api.estoqueNegativos(loja);
    if (estado.esNeg?.loja === loja) { estado.esNeg.lista = lista; desenhar(); }
  } catch (e) { avisar(e.message, true); }
}

export const telaEstoque = {
  id: 'estoque',
  rotulo: () => 'Estoque das lojas',
  visivel: (p) => ehFiscal(p) || p.setor === 'Recebimento',
  contador: () => 0,

  render() {
    if (!estado.esResumo && !estado.esCarregando) setTimeout(carregarResumo, 0);
    const r = estado.esResumo;
    const atual = r?.atualizado ? `${plural(r.linhas, 'linha', 'linhas')} · atualizado em ${dataHoraBR(r.atualizado)}` : 'Ainda sem relatório de estoque';
    const botao = `<label class="bp es-subir">Atualizar estoque<input type="file" id="es-arquivo" accept=".csvpl,.csv,.txt,text/csv,text/plain" hidden></label>`;
    const topo = cabecalho(atual, 'Estoque das lojas', botao);
    if (estado.esImportando) return topo + toastHtml() + `<section class="secao"><p class="es-prog">${esc(estado.esImportando)}</p></section>`;
    if (!r) return topo + `<section class="secao"><p class="es-prog">Carregando…</p></section>`;
    if (!r.linhas) return topo + toastHtml() + `<section class="secao">${vazio('Suba o relatório de estoque do Avanço (o arquivo estoque.csvpl, com todas as lojas) no botão "Atualizar estoque". Pode subir de novo sempre que quiser: os números são trocados pelos novos.')}</section>`;
    const aba = ['procurar', 'negativos', 'reposicao'].includes(estado.esAba) ? estado.esAba : 'diagnostico';
    return topo + toastHtml() + `<div class="tr-abas" role="tablist">
        <button type="button" role="tab" aria-selected="${aba === 'diagnostico'}" class="${aba === 'diagnostico' ? 'on' : ''}" data-acao="es-aba" data-id="diagnostico">Diagnóstico</button>
        <button type="button" role="tab" aria-selected="${aba === 'reposicao'}" class="${aba === 'reposicao' ? 'on' : ''}" data-acao="es-aba" data-id="reposicao">Reposição</button>
        <button type="button" role="tab" aria-selected="${aba === 'negativos'}" class="${aba === 'negativos' ? 'on' : ''}" data-acao="es-aba" data-id="negativos">Negativos</button>
        <button type="button" role="tab" aria-selected="${aba === 'procurar'}" class="${aba === 'procurar' ? 'on' : ''}" data-acao="es-aba" data-id="procurar">Procurar produto</button>
      </div>` + (aba === 'procurar' ? procurar() : aba === 'negativos' ? negativos(r) : aba === 'reposicao' ? reposicaoHtml() : diagnosticoHtml());
  },
};

// ----------------------------- negativos -----------------------------
function negativos(r) {
  const loja = estado.esLoja || 3;
  if (estado.esNeg?.loja !== loja) setTimeout(carregarNegativos, 0);
  const contas = r.negativos || {};
  const sel = `<label for="es-loja" class="eyebrow">Loja</label><select class="inp" id="es-loja">${lojas().map((l) =>
    `<option value="${l.n}"${l.n === loja ? ' selected' : ''}>${esc(l.nome)} (${contas[l.n] || 0} negativos)</option>`).join('')}</select>`;
  const lista = estado.esNeg?.loja === loja ? estado.esNeg.lista : null;
  if (!lista) return `<section class="secao"><div class="es-filtros">${sel}</div><p class="es-prog">Carregando os negativos…</p></section>`;

  const so = estado.esSoOutras !== false;
  const termo = (estado.esFiltro || '').trim().toUpperCase();
  const comOutra = lista.filter((x) => x.outras.length);
  let ver = so ? comOutra : lista;
  if (termo) ver = ver.filter((x) => (x.descricao || '').toUpperCase().includes(termo) || x.item === termo.replace(/^0+/, '') || x.ean === termo.replace(/^0+/, ''));
  const valor = lista.reduce((s, x) => s + (x.custo ? -Number(x.quantidade) * Number(x.custo) : 0), 0);

  const linhas = ver.slice(0, estado.esMais ? 5000 : MAX).map((x) => `<div class="es-linha">
      <div class="es-prod"><b>${esc(x.descricao || 'Sem descrição')}</b>
        <small class="num">cód. ${esc(cod(x.item))}${x.ean ? ` · ${esc(x.ean)}` : ''} · última compra ${dataCurta(x.ult_compra)} · última venda ${dataCurta(x.ult_venda)}</small>
        <div class="es-onde">${x.outras.length ? x.outras.map((o) => `<span class="pill p-visto">${curta(o.loja)}: <b class="num">${qtd(o.quantidade)}</b></span>`).join('') : '<span class="pill p-esperado">Não tem em nenhuma loja</span>'}</div></div>
      <span class="es-q num">${qtd(x.quantidade)} <small>${esc(x.unidade || '')}</small></span>
    </div>`).join('');

  return `<section class="secao">
    <div class="es-filtros">${sel}
      <div class="chips" role="group" aria-label="Mostrar">
        <button type="button" data-acao="es-so" data-id="1" aria-pressed="${so}">Tem em outra loja · ${comOutra.length}</button>
        <button type="button" data-acao="es-so" data-id="0" aria-pressed="${!so}">Todos · ${lista.length}</button>
      </div>
      <input class="inp es-busca" id="es-filtro" placeholder="Filtrar por nome ou código" value="${esc(estado.esFiltro || '')}" autocomplete="off">
      <button class="bg" type="button" data-acao="es-baixar"${ver.length ? '' : ' disabled'}>Baixar planilha</button>
    </div>
    <p class="es-resumo">${esc(nomeLoja(loja))}: ${plural(lista.length, 'produto negativo', 'produtos negativos')}${valor ? `, cerca de ${brl(valor)} a custo` : ''}. ${plural(comOutra.length, 'tem', 'têm')} estoque em outra loja.</p>
    ${ver.length ? `<div class="es-lista">${linhas}</div>` : vazio(termo ? 'Nada com esse filtro.' : 'Nenhum produto negativo aqui.')}
    ${ver.length > MAX && !estado.esMais ? `<div class="tr-acoes"><button class="bg" type="button" data-acao="es-mais">Mostrar todos (${ver.length})</button></div>` : ''}
  </section>`;
}

function baixarNegativos() {
  const loja = estado.esLoja || 3;
  const lista = (estado.esNeg?.lista || []).filter((x) => estado.esSoOutras === false || x.outras.length);
  const cel = (v) => String(v ?? '').replace(/[;\r\n]/g, ' ');
  const nums = lojas().map((l) => l.n).filter((n) => n !== loja);
  const linhas = lista.map((x) => [cod(x.item), cel(x.descricao), x.ean || '', x.unidade || '', String(x.quantidade).replace('.', ','),
    ...nums.map((n) => String(x.outras.find((o) => o.loja === n)?.quantidade ?? '').replace('.', ',')), dataCurta(x.ult_compra), dataCurta(x.ult_venda)].join(';'));
  const csv = '﻿' + [['Item', 'Descricao', 'Ean', 'Un', `Loja ${loja}`, ...nums.map((n) => `Loja ${n}`), 'Ultima compra', 'Ultima venda'].join(';'), ...linhas].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `negativos-loja${loja}-${new Date().toLocaleDateString('sv-SE')}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ------------------------------ procurar ------------------------------
function procurar() {
  const res = estado.esBusca;
  const ls = lojas();
  const cartoes = (res?.lista || []).map((x) => {
    const por = new Map(x.lojas.map((o) => [o.loja, o]));
    return `<div class="es-prodbox"><div class="es-prod"><b>${esc(x.descricao || '')}</b><small class="num">cód. ${esc(cod(x.item))}${x.ean ? ` · ${esc(x.ean)}` : ''} · ${esc(x.unidade || '')}</small></div>
      <div class="es-grade">${ls.map((l) => { const o = por.get(l.n); const q = o ? Number(o.quantidade) : null;
        return `<div class="${q == null ? '' : q < 0 ? 'neg' : q > 0 ? 'pos' : ''}"><span>${curta(l.n)}</span><b class="num">${q == null ? '—' : qtd(q)}</b></div>`; }).join('')}</div></div>`;
  }).join('');
  return `<section class="secao">
    <form id="form-es-procurar" class="es-filtros" novalidate>
      <label for="es-q" class="sr">Produto</label>
      <input class="inp es-busca" id="es-q" placeholder="Código, código de barras ou nome (ex.: arroz codil 5)" value="${esc(res?.q || '')}" autocomplete="off">
      <button class="bp" type="submit">Procurar</button>
    </form>
    ${!res ? vazio('Digite ou bipe o produto para ver o estoque dele em todas as lojas.') : res.lista === null ? '<p class="es-prog">Procurando…</p>'
      : res.lista.length ? `<div class="es-lista">${cartoes}</div>` : vazio('Nenhum produto encontrado.')}
  </section>`;
}

// ------------------------------ importar ------------------------------
const dataIso = (t) => { const m = /^(\d{2})\/(\d{2})\/(\d{2,4})$/.exec(String(t || '').trim()); if (!m || m[1] === '00') return ''; const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${m[2]}-${m[1]}`; };
const numero = (t) => { const v = Number(String(t || '').trim().replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };

/** Custo da linha: o Pmz (custo médio) quando vem no relatório; senão a coluna Preco/Custo.
 *  No relatório do Avanço, Preco = PrCus = preço de venda, então só o Pmz é custo de verdade. */
function custoDaLinha(x, c) {
  const pmz = c.pz >= 0 ? numero(x[c.pz]) : 0;
  if (pmz > 0) return pmz;
  return c.p >= 0 ? numero(x[c.p]) : null;
}

/** Lê o relatório de estoque do Avanço (separado por ;) e devolve as linhas que interessam */
export function lerEstoque(texto) {
  const linhas = texto.replace(/^\ufeff/, '').split(/\r?\n/);
  // acha a linha do cabeçalho (pode ter linhas em branco ou título antes) e o separador (; , ou tab)
  const limpo = (t) => t.trim().replace(/^"|"$/g, '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let topo = -1, sep = ';', cab = [];
  for (let k = 0; k < Math.min(linhas.length, 40) && topo < 0; k++) {
    for (const s of [';', '\t', ',']) {
      const cs = linhas[k].split(s).map(limpo);
      if (cs.includes('item') && (cs.includes('lj') || cs.includes('loja')) && (cs.includes('quant') || cs.includes('quantidade') || cs.includes('estoque'))) { topo = k; sep = s; cab = cs; break; }
    }
  }
  if (topo < 0) {
    const visto = (linhas.find((l) => l.trim()) || '').slice(0, 80);
    throw new Error(`Esse arquivo não parece o relatório de estoque do Avanço (faltam as colunas Lj, Item e Quant). O começo dele é: "${visto}"`);
  }
  const col = (...nomes) => { for (const n of nomes) { const i = cab.indexOf(n); if (i >= 0) return i; } return -1; };
  const c = { l: col('lj', 'loja'), i: col('item'), d: col('descricao'), e: col('ean'), u: col('un', 'unidade'), q: col('quant', 'quantidade', 'estoque'),
    p: col('preco', 'custo'), pz: col('pmz'), pv: col('prven', 'precovenda'), mv: col('mediav'), v: col('ultven'), ub: col('ultcomp') };
  const out = [];
  for (let k = topo + 1; k < linhas.length; k++) {
    const x = linhas[k].split(sep).map((v) => v.replace(/^"|"$/g, ''));
    if (x.length < 6) continue;
    const loja = Number(x[c.l]);
    if (!loja || loja === 10) continue;                        // loja 10 = base de preço
    out.push({ l: loja, i: x[c.i].trim(), d: (x[c.d] || '').trim(), e: (x[c.e] || '').trim(), u: (x[c.u] || '').trim(),
      q: numero(x[c.q]), c: custoDaLinha(x, c), pv: c.pv >= 0 ? numero(x[c.pv]) : null, mv: c.mv >= 0 ? numero(x[c.mv]) : null, v: dataIso(x[c.v]), p: dataIso(x[c.ub]) });
  }
  return out;
}

registrarCampo('es-arquivo', (el) => executar(async () => {
  const f = el.files?.[0]; el.value = '';
  if (!f) return;
  estado.esImportando = `Lendo ${f.name}…`; desenhar();
  try {
    const texto = new TextDecoder('latin1').decode(await f.arrayBuffer());
    const linhas = lerEstoque(texto);
    if (!linhas.length) throw new Error('O arquivo não tem nenhuma linha de estoque.');
    const n = await estado.api.importarEstoque(linhas, (feito) => { estado.esImportando = `Subindo o estoque: ${Math.round(feito * 100)}%`; desenhar(); });
    estado.esImportando = ''; estado.esResumo = null; estado.esNeg = null; estado.esBusca = null; limparDiagnostico(); limparReposicao();
    avisar(`Estoque atualizado: ${plural(n, 'linha', 'linhas')} de ${plural(new Set(linhas.map((x) => x.l)).size, 'loja', 'lojas')}.`);
  } catch (e) { estado.esImportando = ''; throw e; }
}));

registrarCampo('es-loja', (el) => { estado.esLoja = Number(el.value); estado.esMais = false; desenhar(); });
registrarCampo('es-filtro', (el) => {
  estado.esFiltro = el.value; const pos = el.selectionStart;
  clearTimeout(estado.esTimer);
  estado.esTimer = setTimeout(() => { desenhar(); const i = document.getElementById('es-filtro'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 250);
});
registrarFormulario('form-es-procurar', () => executar(async () => {
  const q = document.getElementById('es-q').value.trim();
  if (!q) return;
  estado.esBusca = { q, lista: null }; desenhar();
  const lista = await estado.api.estoqueProduto(q);
  if (estado.esBusca?.q === q) { estado.esBusca.lista = lista; desenhar(); }
}));
registrarAcoes({
  'es-aba': (el) => { estado.esAba = el.dataset.id; desenhar(); if (el.dataset.id === 'procurar') setTimeout(() => document.getElementById('es-q')?.focus(), 30); },
  'es-so': (el) => { estado.esSoOutras = el.dataset.id === '1'; estado.esMais = false; desenhar(); },
  'es-mais': () => { estado.esMais = true; desenhar(); },
  'es-baixar': () => baixarNegativos(),
});
