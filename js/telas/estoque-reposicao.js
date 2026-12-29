// =====================================================================
// DUPLICA · telas/estoque-reposicao.js
// Aba "Reposição" do Estoque das lojas: os produtos que mais vendem em
// cada loja (venda por dia × preço, da coluna MediaV do relatório do
// Avanço) e quantos dias o estoque deles aguenta. Sem contagem: só venda
// e estoque do sistema. Quando a diferença é gritante, pede conferência.
//   Regras (ponto de pedido / estoque alvo):
//     - aguenta menos de MIN dias  → transferir até ficar com ALVO dias;
//     - de onde sai: do CD (o que passar de ALVO dias de venda dele) e,
//       se não der, da loja que tem mais de SOBRA dias de estoque;
//     - negativo ou mais de GRITANTE dias → pedir conferência na loja
//       (negativo não gera transferência: o sistema está errado e não dá
//       para saber quanto falta).
// As sugestões que saem do CD viram transferência no Lócus Fluxo com um toque;
// as entre lojas saem em planilha (Loja;Item;Descricao;Quantidade).
// =====================================================================
import { estado } from '../nucleo/estado.js?v=289b347';
import { registrarAcoes, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=289b347';
import { desenhar } from '../nucleo/desenhar.js?v=289b347';
import { vazio } from '../componentes/comuns.js?v=289b347';
import { esc, plural, dataHoraBR } from '../util/formato.js?v=289b347';

export const REGRAS = { MIN: 3, ALVO: 7, SOBRA: 14, EXCESSO: 60, GRITANTE: 120 };
const qtd = (q) => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const dias = (d) => (d == null ? '—' : d >= 999 ? '999+' : Number(d).toLocaleString('pt-BR', { maximumFractionDigits: d < 10 ? 1 : 0 }));
const cod = (i) => String(i || '').padStart(6, '0');
const numeroLoja = (f) => Number((/loja\s*(\d+)/i.exec(f?.nome || '') || [])[1]) || null;
const filialDa = (n) => estado.filiais.find((f) => numeroLoja(f) === Number(n));
const nomeCurto = (n, cd) => (Number(n) === Number(cd) ? `CD (Loja ${n})` : `Loja ${n}`);
const ehKg = (un) => /^(KG|KGS|G)$/i.test(String(un || '').trim());

async function carregar() {
  const top = estado.rpTop || 50, frescos = !!estado.rpFrescos;
  estado.rp = { carregando: true, top, frescos };
  desenhar();
  try { estado.rp = { top, frescos, d: await estado.api.estoqueReposicao(top, frescos) }; }
  catch (e) { estado.rp = { top, frescos, erro: e.message }; }
  desenhar();
}

/** arredonda a quantidade a mandar: kg com 1 casa, unidade inteira; fecha a caixa se couber no que tem para mandar */
function arredondar(q, un, fator, maximo) {
  if (ehKg(un)) return Math.round(q * 10) / 10;
  let r = Math.ceil(q - 1e-9);
  const f = Number(fator) || 0;
  if (f > 1) { const cx = Math.ceil(r / f) * f; if (cx <= maximo) r = cx; }
  return Math.min(r, Math.floor(maximo));
}

/** Monta as linhas de cada loja e as transferências sugeridas */
export function calcular(d) {
  const { MIN, ALVO, SOBRA, EXCESSO, GRITANTE } = REGRAS;
  const cd = Number(d.cd) || null;
  const porItem = new Map((d.itens || []).map((x) => [x.item, x]));
  // quanto cada loja pode mandar de cada item
  const disp = new Map();
  for (const x of d.itens || []) {
    for (const l of x.lojas || []) {
      const q = Number(l.q), mv = Number(l.mv);
      const guarda = (l.loja === cd ? ALVO : SOBRA) * mv;
      disp.set(`${l.loja}|${x.item}`, q > 0 ? Math.max(0, q - guarda) : 0);
    }
  }
  const lojas = {};
  const pedidos = [];
  for (const [loja, itens] of Object.entries(d.top || {})) {
    lojas[loja] = itens.map((it, pos) => {
      const x = porItem.get(it) || { item: it, lojas: [] };
      const l = (x.lojas || []).find((o) => String(o.loja) === String(loja)) || { q: 0, mv: 0 };
      const q = Number(l.q), mv = Number(l.mv);
      const cob = mv > 0 ? Math.max(q, 0) / mv : null;
      const sit = q < 0 ? 'negativo' : q === 0 ? 'zerado' : cob < MIN ? 'acabando' : cob < ALVO ? 'baixo' : cob > EXCESSO ? 'excesso' : 'ok';
      const conferir = q < 0 ? 'Estoque negativo no sistema' : cob != null && cob > GRITANTE ? `Estoque para ${dias(cob)} dias de venda` : '';
      const linha = { loja: Number(loja), pos: pos + 1, item: it, descricao: x.descricao, unidade: x.unidade, fator: x.fator, q, mv, cob, sit, conferir,
        falta: 0, envios: [], semOrigem: false, faturamento: mv * Number(l.pv || 0) };
      // negativo: o estoque do sistema está errado, então não dá para saber quanto falta.
      // Primeiro confere; a linha mostra onde tem sobra para mandar depois.
      if (sit === 'zerado' || sit === 'acabando') {
        linha.falta = ALVO * mv - Math.max(q, 0);
        pedidos.push(linha);
      }
      return linha;
    });
  }
  // os mais urgentes primeiro (menos dias), depois os que mais faturam
  pedidos.sort((a, b) => (a.cob ?? -1) - (b.cob ?? -1) || b.faturamento - a.faturamento);
  for (const p of pedidos) {
    let resta = p.falta;
    const x = porItem.get(p.item);
    const origens = (x?.lojas || []).filter((o) => o.loja !== p.loja)
      .map((o) => ({ loja: o.loja, tem: disp.get(`${o.loja}|${p.item}`) || 0 }))
      .filter((o) => o.tem > 0)
      .sort((a, b) => (a.loja === cd ? -1 : b.loja === cd ? 1 : b.tem - a.tem));
    for (const o of origens) {
      if (resta <= 0.0001) break;
      const q = arredondar(Math.min(resta, o.tem), p.unidade, p.fator, o.tem);
      if (!(q > 0)) continue;
      p.envios.push({ de: o.loja, q });
      disp.set(`${o.loja}|${p.item}`, o.tem - q);
      resta -= q;
    }
    if (!p.envios.length) p.semOrigem = true;
  }
  // negativos: onde tem sobra (sem reservar, porque ainda vai conferir)
  for (const linhas of Object.values(lojas)) for (const l of linhas) if (l.sit === 'negativo') {
    l.onde = (porItem.get(l.item)?.lojas || []).filter((o) => o.loja !== l.loja && (disp.get(`${o.loja}|${l.item}`) || 0) >= 1)
      .map((o) => ({ loja: o.loja, tem: disp.get(`${o.loja}|${l.item}`) })).sort((a, b) => (a.loja === cd ? -1 : b.loja === cd ? 1 : b.tem - a.tem)).slice(0, 3);
  }
  // agrupa por origem → destino
  const grupos = new Map();
  for (const linhas of Object.values(lojas)) for (const l of linhas) for (const e of l.envios) {
    const k = `${e.de}>${l.loja}`;
    if (!grupos.has(k)) grupos.set(k, { de: e.de, para: l.loja, itens: [] });
    grupos.get(k).itens.push({ item: l.item, descricao: l.descricao, unidade: l.unidade, q: e.q });
  }
  const transf = [...grupos.values()].sort((a, b) => (a.de === cd ? -1 : b.de === cd ? 1 : a.de - b.de) || a.para - b.para);
  return { cd, lojas, transf };
}

const SIT = {
  negativo: ['Negativo', 'p-vencido'], zerado: ['Zerado', 'p-vencido'], acabando: ['Acabando', 'p-breve'],
  baixo: ['Baixo', 'p-esperado'], ok: ['OK', 'p-visto'], excesso: ['Excesso', 'p-enviado'],
};

export function reposicaoHtml() {
  const s = estado.rp;
  const top = estado.rpTop || 50, frescos = !!estado.rpFrescos;
  if (!s || s.top !== top || s.frescos !== frescos) { if (!s?.carregando) setTimeout(carregar, 0); return '<section class="secao"><p class="es-prog">Montando a reposição…</p></section>'; }
  if (s.carregando) return '<section class="secao"><p class="es-prog">Montando a reposição…</p></section>';
  if (s.erro) return `<section class="secao"><p class="es-prog erro">${esc(s.erro)}</p><div class="tr-acoes"><button class="bg" type="button" data-acao="rp-recarregar">Tentar de novo</button></div></section>`;
  const d = s.d;
  if (!d?.com_media) return `<section class="secao">${vazio('Para a reposição, o relatório de estoque precisa ter a coluna MediaV (venda média por dia). Suba de novo o relatório do Avanço no botão "Atualizar estoque".')}</section>`;
  const c = s.calc || (s.calc = calcular(d));
  const { MIN, ALVO, SOBRA, GRITANTE } = REGRAS;
  const nums = Object.keys(c.lojas).map(Number).sort((a, b) => a - b);
  const loja = nums.includes(Number(estado.rpLoja)) ? Number(estado.rpLoja) : 0;
  const filtro = estado.rpFiltro || 'agir';

  const conta = (n, f) => (c.lojas[n] || []).filter(f).length;
  const urg = (l) => ['negativo', 'zerado', 'acabando'].includes(l.sit);
  const tabela = `<div class="ed-rolar"><table class="tr-tabela ed-tab">
    <thead><tr><th>Loja</th><th>Acabando ou zerado</th><th>Recebe transferência</th><th>Pedir conferência</th><th>Excesso</th></tr></thead>
    <tbody>${nums.map((n) => `<tr><td><button type="button" class="rp-lj${loja === n ? ' on' : ''}" data-acao="rp-loja" data-id="${n}">${esc(nomeCurto(n, c.cd))}</button></td>
      <td class="num">${conta(n, urg)}</td><td class="num">${conta(n, (l) => l.envios.length)}</td>
      <td class="num${conta(n, (l) => l.conferir) ? ' ed-alerta' : ''}">${conta(n, (l) => l.conferir)}</td><td class="num">${conta(n, (l) => l.sit === 'excesso')}</td></tr>`).join('')}</tbody></table></div>`;

  let linhas = loja ? (c.lojas[loja] || []) : nums.flatMap((n) => c.lojas[n]);
  if (filtro === 'agir') linhas = linhas.filter((l) => urg(l) || l.conferir);
  else if (filtro === 'conferir') linhas = linhas.filter((l) => l.conferir);
  if (!loja) linhas = [...linhas].sort((a, b) => (a.cob ?? -1) - (b.cob ?? -1) || b.faturamento - a.faturamento);

  const linhaHtml = (l) => {
    const [rot, cls] = SIT[l.sit];
    const envio = l.envios.map((e) => `<span class="pill p-visto">Mandar <b class="num">${qtd(e.q)}</b> ${esc(l.unidade || '')} ${Number(e.de) === c.cd ? 'do CD' : `da Loja ${e.de}`}</span>`).join('');
    const nada = l.semOrigem ? '<span class="pill p-vencido">Nenhuma loja tem sobra: comprar</span>'
      : l.sit === 'negativo' ? `<span class="pill p-esperado">${l.onde?.length ? `Depois de conferir, tem sobra ${l.onde.map((o) => `${Number(o.loja) === c.cd ? 'no CD' : `na Loja ${o.loja}`} (${qtd(Math.floor(o.tem))})`).join(', ')}` : 'Nenhuma loja tem sobra'}</span>` : '';
    return `<div class="es-linha"><div class="es-prod"><b>${esc(l.descricao || 'Sem descrição')}</b>
        <small class="num">${loja ? `${l.pos}º mais vendido` : esc(nomeCurto(l.loja, c.cd))} · cód. ${esc(cod(l.item))} · vende ${qtd(Math.round(l.mv * 10) / 10)} ${esc(l.unidade || '')}/dia · aguenta ${dias(l.cob)} ${l.cob != null && l.cob < 2 && l.cob > 0 ? 'dia' : 'dias'}</small>
        <div class="es-onde"><span class="pill ${cls}">${rot}</span>${envio}${nada}${l.conferir ? `<span class="pill p-breve">Pedir conferência${l.sit === 'negativo' ? '' : `: ${esc(l.conferir)}`}</span>` : ''}</div></div>
      <span class="es-q num${l.q > 0 ? ' rp-pos' : ''}">${qtd(l.q)} <small>${esc(l.unidade || '')}</small></span></div>`;
  };

  const tr = c.transf.filter((g) => !loja || g.para === loja || g.de === loja);
  const blocosTr = tr.length ? tr.map((g) => {
    const k = `${g.de}>${g.para}`;
    const doCd = g.de === c.cd;
    return `<div class="rp-tr"><div><b>${esc(nomeCurto(g.de, c.cd))} → Loja ${g.para}</b><small>${plural(g.itens.length, 'produto', 'produtos')}: ${esc(g.itens.slice(0, 4).map((i) => i.descricao).join(', '))}${g.itens.length > 4 ? '…' : ''}</small></div>
      <div class="rp-tr-b">${doCd ? `<button class="bp" type="button" data-acao="rp-criar" data-id="${k}">Criar transferência</button>` : ''}
        <button class="bg" type="button" data-acao="rp-planilha" data-id="${k}">Baixar planilha</button></div></div>`;
  }).join('') : vazio(loja ? 'Nenhuma transferência para esta loja hoje.' : 'Nenhuma transferência sugerida: os mais vendidos estão com estoque.');

  return `<section class="secao">
    <div class="secao-h"><div><h2>Reposição dos mais vendidos</h2><small style="color:var(--terra)">Estoque de ${esc(dataHoraBR(d.data))}. Suba o relatório do Avanço todo dia de manhã para os números ficarem certos.</small></div>
      <button class="bg" type="button" data-acao="rp-recarregar">Atualizar</button></div>
    <div class="es-filtros">
      <div class="chips" role="group" aria-label="Quantos produtos por loja">${[30, 50, 100].map((n) => `<button type="button" data-acao="rp-top" data-id="${n}" aria-pressed="${top === n}">Top ${n}</button>`).join('')}</div>
      <label class="rp-check"><input type="checkbox" id="rp-frescos"${frescos ? ' checked' : ''}> Incluir açougue, sacolão e padaria</label>
    </div>
    ${tabela}
    <p class="conf-cega">Transfere quando o estoque aguenta menos de ${MIN} dias de venda, até ficar com ${ALVO} dias. Sai primeiro do CD (o que passar de ${ALVO} dias dele) e depois da loja com mais de ${SOBRA} dias. Estoque negativo não gera transferência: primeiro pede conferência na loja (também quando dá para mais de ${GRITANTE} dias).</p>
  </section>
  <section class="secao"><div class="secao-h"><div><h2>Transferências sugeridas</h2><small style="color:var(--terra)">As do CD viram transferência no Lócus Fluxo. As entre lojas saem em planilha.</small></div></div>
    <div class="rp-trs">${blocosTr}</div></section>
  <section class="secao">
    <div class="secao-h"><div><h2>${loja ? esc(nomeCurto(loja, c.cd)) : 'Todas as lojas'}</h2><small style="color:var(--terra)">${loja ? `Os ${top} produtos que mais faturam na loja.` : 'Toque numa loja na tabela para ver só ela.'}</small></div>
      ${loja ? '<button class="bg" type="button" data-acao="rp-loja" data-id="0">Ver todas</button>' : ''}</div>
    <div class="es-filtros"><div class="chips" role="group" aria-label="Mostrar">
      <button type="button" data-acao="rp-filtro" data-id="agir" aria-pressed="${filtro === 'agir'}">Precisa de ação</button>
      <button type="button" data-acao="rp-filtro" data-id="conferir" aria-pressed="${filtro === 'conferir'}">Pedir conferência</button>
      <button type="button" data-acao="rp-filtro" data-id="todos" aria-pressed="${filtro === 'todos'}">Todos</button></div>
      <button class="bg" type="button" data-acao="rp-baixar"${linhas.length ? '' : ' disabled'}>Baixar planilha</button></div>
    ${linhas.length ? `<div class="es-lista">${linhas.map(linhaHtml).join('')}</div>` : vazio('Nada para fazer aqui. Os mais vendidos estão com estoque.')}
  </section>`;
}

function baixarCsv(nome, cab, linhas) {
  const csv = '﻿' + [cab.join(';'), ...linhas.map((l) => l.join(';'))].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const cel = (v) => String(v ?? '').replace(/[;\r\n]/g, ' ');
const n = (v) => (v == null ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
const hoje = () => new Date().toLocaleDateString('sv-SE');
const grupo = (k) => estado.rp?.calc?.transf.find((g) => `${g.de}>${g.para}` === k);

registrarCampo('rp-frescos', (el) => { estado.rpFrescos = el.checked; desenhar(); });
registrarAcoes({
  'rp-recarregar': () => carregar(),
  'rp-top': (el) => { estado.rpTop = Number(el.dataset.id); desenhar(); },
  'rp-loja': (el) => { estado.rpLoja = Number(el.dataset.id); desenhar(); },
  'rp-filtro': (el) => { estado.rpFiltro = el.dataset.id; desenhar(); },
  'rp-planilha': (el) => {
    const g = grupo(el.dataset.id); if (!g) return;
    // mesmo formato da lista do Transfera: Loja (destino);Item;Descricao;Quantidade
    baixarCsv(`reposicao-loja${g.de}-para-loja${g.para}-${hoje()}.csv`, ['Loja', 'Item', 'Descricao', 'Quantidade'],
      g.itens.map((i) => [g.para, i.item, cel(i.descricao), n(i.q)]));
  },
  'rp-baixar': () => {
    const c = estado.rp?.calc; if (!c) return;
    const loja = Number(estado.rpLoja) || 0;
    const ls = loja ? c.lojas[loja] || [] : Object.values(c.lojas).flat();
    baixarCsv(`reposicao-${loja ? `loja${loja}` : 'todas'}-${hoje()}.csv`,
      ['Loja', 'Posicao', 'Item', 'Descricao', 'Un', 'Estoque', 'Venda por dia', 'Dias de estoque', 'Situacao', 'Mandar', 'De onde', 'Conferencia'],
      ls.map((l) => [l.loja, l.pos, l.item, cel(l.descricao), l.unidade || '', n(l.q), n(l.mv), l.cob == null ? '' : n(Math.round(l.cob * 10) / 10), SIT[l.sit][0],
        l.envios.map((e) => n(e.q)).join(' + '), l.envios.map((e) => nomeCurto(e.de, c.cd)).join(' + ') || (l.semOrigem ? 'Comprar' : ''), cel(l.conferir)]));
  },
  'rp-criar': (el) => executar(async () => {
    const g = grupo(el.dataset.id); if (!g) return;
    const f = filialDa(g.para);
    if (!f) throw new Error(`Não achei a Loja ${g.para} no cadastro de lojas.`);
    const id = await estado.api.novaTransferencia(f.id);
    for (const i of g.itens) await estado.api.somarItemTransferencia(id, i.item, i.q);
    avisar(`Transferência para a Loja ${g.para} criada com ${plural(g.itens.length, 'produto', 'produtos')}. Confira e separe.`);
    estado.transf = null; estado.trAberta = id; estado.tela = 'transferir';
    desenhar();
  }),
});

/** depois de subir um estoque novo a reposição é refeita */
export function limparReposicao() { estado.rp = null; }
