// =====================================================================
// DUPLICA · telas/estoque-diagnostico.js
// Aba "Diagnóstico" do Estoque das lojas. Com o relatório de estoque do
// Avanço já subido, mostra por loja o que mais distorce o estoque e por
// onde começar a acertar:
//   1. Erro de digitação  (quantidade ou custo absurdo)
//   2. Transferência com erro (falta numa loja o tanto que sobra em outra)
//   3. Vende e está zerado (ruptura) e onde tem
//   4. Parado há 60 dias (dinheiro parado ou estoque fantasma)
// Cada vez que abre, guarda os números do dia para ver a evolução.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=fe25589';
import { registrarAcoes, registrarCampo, avisar } from '../nucleo/eventos.js?v=fe25589';
import { desenhar } from '../nucleo/desenhar.js?v=fe25589';
import { vazio } from '../componentes/comuns.js?v=fe25589';
import { esc, brl } from '../util/formato.js?v=fe25589';

const qtd = (q) => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const int = (n) => Number(n || 0).toLocaleString('pt-BR');
const cod = (i) => String(i || '').padStart(6, '0');
const dataCurta = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().map((x, k) => (k === 2 ? x.slice(2) : x)).join('/') : '—');
const brl0 = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const MAX = 150;

/** custo absurdo (13.373 num refresco) ou quantidade absurda (código digitado na quantidade) */
const tipoErro = (x) => (x.erro === 'custo' || (Math.abs(x.q) < 5000 && Number(x.c) > 1000) ? 'custo' : 'quantidade');

const BLOCOS = {
  erros: {
    titulo: 'Erro de digitação',
    total: (l) => l.erros,
    porque: 'Quantidade ou custo impossível, como um código de barras digitado na quantidade. Um item desses sozinho distorce o valor do estoque da loja inteira.',
    fazer: 'Conferir a última entrada, transferência ou produção do item no Avanço e corrigir. Acertar primeiro: são poucos e são os que mais pesam.',
  },
  espelhos: {
    titulo: 'Transferência com erro',
    total: (l) => l.espelhos,
    porque: 'Falta numa loja quase o mesmo tanto que sobra em outra. Quase sempre é nota de transferência para a loja errada, feita duas vezes ou não feita.',
    fazer: 'Procurar a transferência do item entre as duas lojas e fazer a nota que faltou (ou estornar a duplicada).',
  },
  rupturas: {
    titulo: 'Vende e está zerado',
    total: (l) => l.rupturas,
    porque: 'Vendeu nos últimos 15 dias e o sistema diz que não tem. Ou acabou mesmo (cliente sem produto), ou entrou sem nota.',
    fazer: 'Se tem no CD ou em outra loja, transferir. Se tem na prateleira, a entrada ou transferência não foi lançada.',
  },
  parados: {
    titulo: 'Parado há 60 dias',
    total: (l) => l.parados,
    porque: 'Tem estoque no sistema e não vende há 2 meses. Ou é dinheiro parado na prateleira, ou é estoque que só existe no sistema (perda não lançada).',
    fazer: 'Contar. Se não existe, lançar a perda. Se existe, transferir para a loja que vende ou fazer promoção.',
  },
};

async function carregar() {
  estado.esDiag = { carregando: true };
  desenhar();
  try { estado.esDiag = { d: await estado.api.estoqueDiagnostico() }; }
  catch (e) { estado.esDiag = { erro: e.message }; }
  desenhar();
}

export function diagnosticoHtml() {
  const s = estado.esDiag;
  if (!s) { setTimeout(carregar, 0); return '<section class="secao"><p class="es-prog">Montando o diagnóstico…</p></section>'; }
  if (s.carregando) return '<section class="secao"><p class="es-prog">Montando o diagnóstico… (leva alguns segundos)</p></section>';
  if (s.erro) return `<section class="secao"><p class="es-prog erro">${esc(s.erro)}</p><div class="tr-acoes"><button class="bg" type="button" data-acao="ed-recarregar">Tentar de novo</button></div></section>`;
  const d = s.d;
  if (!d || d.vazio) return `<section class="secao">${vazio('Suba o relatório de estoque do Avanço para ver o diagnóstico.')}</section>`;
  return estado.esDiagLista ? listaHtml(d, estado.esDiagLista) : painelHtml(d);
}

function painelHtml(d) {
  const ls = d.lojas || [];
  const soma = (k) => ls.reduce((a, l) => a + Number(l[k] || 0), 0);
  const tabela = `<div class="ed-rolar"><table class="tr-tabela ed-tab">
    <thead><tr><th>Loja</th><th>Negativos</th><th>Vende e zerado</th><th>Parado 60 dias</th><th>Erro de digitação</th><th>Transf. com erro</th></tr></thead>
    <tbody>${ls.map((l) => `<tr><td><b>Loja ${l.loja}</b></td>
      <td class="num">${int(l.negativos)}<small>${brl0(l.valor_neg)}</small></td>
      <td class="num">${int(l.rupturas)}</td>
      <td class="num">${int(l.parados)}<small>${brl0(l.valor_parado)}</small></td>
      <td class="num${l.erros ? ' ed-alerta' : ''}">${int(l.erros)}</td>
      <td class="num${l.espelhos ? ' ed-alerta' : ''}">${int(l.espelhos)}</td></tr>`).join('')}
    <tr class="ed-total"><td><b>Total</b></td><td class="num">${int(soma('negativos'))}<small>${brl0(soma('valor_neg'))}</small></td><td class="num">${int(soma('rupturas'))}</td>
      <td class="num">${int(soma('parados'))}<small>${brl0(soma('valor_parado'))}</small></td><td class="num">${int(soma('erros'))}</td><td class="num">${int(soma('espelhos'))}</td></tr>
    </tbody></table></div>`;

  const h = d.historico || [];
  const evolucao = h.length > 1 ? `<div class="ed-evol"><h3>Evolução</h3><div class="ed-rolar"><table class="tr-tabela ed-tab">
      <thead><tr><th>Dia</th><th>Negativos</th><th>Vende e zerado</th><th>Parados</th><th>Erros</th><th>Transf. erro</th></tr></thead>
      <tbody>${h.map((x, k) => { const a = h[k - 1];
        const c = (key) => { const v = Number(x[key]); if (!a) return int(v); const dif = v - Number(a[key]); return `${int(v)}${dif ? `<small class="${dif < 0 ? 'ed-melhor' : 'ed-pior'}">${dif > 0 ? '+' : '−'}${int(Math.abs(dif))}</small>` : ''}`; };
        return `<tr><td>${dataCurta(x.data)}</td><td class="num">${c('negativos')}</td><td class="num">${c('rupturas')}</td><td class="num">${c('parados')}</td><td class="num">${c('erros')}</td><td class="num">${c('espelhos')}</td></tr>`; }).join('')}</tbody></table></div></div>`
    : '<p class="conf-cega">Suba o estoque do Avanço toda segunda-feira. A cada semana aparece aqui a evolução, para ver se os números estão caindo.</p>';

  const cards = Object.entries(BLOCOS).map(([k, b], n) => {
    const total = soma(k);
    return `<div class="ed-card"><div class="ed-card-t"><span class="ed-n">${n + 1}</span><div><h3>${b.titulo}</h3><b class="num">${int(total)}</b> ${total === 1 ? 'produto' : 'produtos'}</div></div>
      <p>${b.porque}</p><p class="ed-fazer"><b>O que fazer:</b> ${b.fazer}</p>
      <button class="${n < 2 && total ? 'bp' : 'bg'}" type="button" data-acao="ed-abrir" data-id="${k}"${total ? '' : ' disabled'}>Ver a lista</button></div>`;
  }).join('');

  return `<section class="secao ed">
    <div class="secao-h"><div><h2>Foto do estoque de ${dataCurta(d.data)}</h2><small style="color:var(--terra)">Valores a custo, sem contar os erros de digitação.</small></div>
      <button class="bg" type="button" data-acao="ed-recarregar">Atualizar</button></div>
    ${tabela}
    ${evolucao}
  </section>
  <section class="secao ed"><div class="secao-h"><div><h2>Por onde começar</h2><small style="color:var(--terra)">Nesta ordem: os primeiros corrigem mais com menos trabalho.</small></div></div>
    <div class="ed-cards">${cards}</div></section>`;
}

function linhasDe(d, tipo) {
  const loja = Number(estado.esDiagLoja) || 0;
  const termo = (estado.esDiagFiltro || '').trim().toUpperCase();
  let l = d[tipo] || [];
  if (loja) l = l.filter((x) => Number(tipo === 'espelhos' ? x.loja_neg : x.loja) === loja || (tipo === 'espelhos' && Number(x.loja_pos) === loja));
  if (termo) l = l.filter((x) => (x.descricao || '').toUpperCase().includes(termo) || x.item === termo.replace(/^0+/, ''));
  return l;
}

function linhaHtml(tipo, x) {
  const prod = `<b>${esc(x.descricao || 'Sem descrição')}</b><small class="num">cód. ${esc(cod(x.item))} · ${esc(x.unidade || '')}`;
  if (tipo === 'erros') {
    const t = tipoErro(x);
    return `<div class="es-linha"><div class="es-prod">${prod} · Loja ${x.loja} · última compra ${dataCurta(x.ult_compra)}</small>
        <div class="es-onde"><span class="pill ${t === 'custo' ? 'p-breve' : 'p-vencido'}">${t === 'custo' ? 'Custo errado?' : 'Quantidade errada?'}</span>
        <span class="pill p-esperado">custo ${brl(x.c)}${x.c_med && Math.abs(x.c_med - x.c) > 0.01 ? ` (nas outras lojas ${brl(x.c_med)})` : ''}</span></div></div>
      <span class="es-q num">${qtd(x.q)}<small>${brl0(x.valor)}</small></span></div>`;
  }
  if (tipo === 'espelhos') {
    return `<div class="es-linha"><div class="es-prod">${prod}</small>
        <div class="es-onde"><span class="pill p-vencido">Loja ${x.loja_neg}: <b class="num">${qtd(x.q_neg)}</b></span><span class="pill p-visto">Loja ${x.loja_pos}: <b class="num">+${qtd(x.q_pos)}</b></span></div></div>
      <span class="es-q num">${brl0(Math.abs(x.q_neg * x.c))}</span></div>`;
  }
  if (tipo === 'rupturas') {
    const outras = x.outras || [];
    return `<div class="es-linha"><div class="es-prod">${prod} · Loja ${x.loja} · vendeu em ${dataCurta(x.ult_venda)}</small>
        <div class="es-onde">${outras.length ? outras.map((o) => `<span class="pill ${o.loja === Number(estado.empresa?.loja_cd) ? 'p-visto' : 'p-esperado'}">${o.loja === Number(estado.empresa?.loja_cd) ? 'CD' : `Loja ${o.loja}`}: <b class="num">${qtd(o.q)}</b></span>`).join('') : '<span class="pill p-vencido">Não tem em nenhuma loja: comprar</span>'}</div></div>
      <span class="es-q num">${qtd(x.q)}</span></div>`;
  }
  return `<div class="es-linha"><div class="es-prod">${prod} · Loja ${x.loja} · última venda ${dataCurta(x.ult_venda)} · última compra ${dataCurta(x.ult_compra)}</small></div>
    <span class="es-q num">${qtd(x.q)}<small>${brl0(x.valor)}</small></span></div>`;
}

function listaHtml(d, tipo) {
  const b = BLOCOS[tipo];
  const l = linhasDe(d, tipo);
  const total = (d[tipo] || []).length;
  const lojas = [...new Set((d.lojas || []).map((x) => x.loja))];
  return `<section class="secao ed">
    <div class="secao-h"><div><h2>${b.titulo}</h2><small style="color:var(--terra)">${b.fazer}</small></div>
      <button class="bg" type="button" data-acao="ed-voltar">Voltar</button></div>
    <div class="es-filtros">
      <select class="inp" id="ed-loja" aria-label="Loja"><option value="0">Todas as lojas</option>${lojas.map((n) => `<option value="${n}"${Number(estado.esDiagLoja) === n ? ' selected' : ''}>Loja ${n}</option>`).join('')}</select>
      <input class="inp es-busca" id="ed-filtro" placeholder="Filtrar por nome ou código" value="${esc(estado.esDiagFiltro || '')}" autocomplete="off">
      <button class="bg" type="button" data-acao="ed-baixar"${l.length ? '' : ' disabled'}>Baixar planilha</button>
    </div>
    <p class="es-resumo">${int(l.length)} ${l.length === 1 ? 'produto' : 'produtos'}${tipo === 'parados' || tipo === 'rupturas' ? ' (os mais importantes primeiro)' : ''}.${total >= 400 ? ' A lista mostra os primeiros; acertando estes, os próximos aparecem.' : ''}</p>
    ${l.length ? `<div class="es-lista">${l.slice(0, estado.esDiagMais ? 5000 : MAX).map((x) => linhaHtml(tipo, x)).join('')}</div>` : vazio('Nada com esse filtro.')}
    ${l.length > MAX && !estado.esDiagMais ? `<div class="tr-acoes"><button class="bg" type="button" data-acao="ed-mais">Mostrar todos (${l.length})</button></div>` : ''}
  </section>`;
}

function baixar() {
  const tipo = estado.esDiagLista, l = linhasDe(estado.esDiag.d, tipo);
  const cel = (v) => String(v ?? '').replace(/[;\r\n]/g, ' ');
  const n = (v) => (v == null ? '' : String(v).replace('.', ','));
  const cab = {
    erros: ['Loja', 'Item', 'Descricao', 'Un', 'Quantidade', 'Custo', 'Custo outras lojas', 'Valor', 'Suspeita', 'Ultima compra'],
    espelhos: ['Item', 'Descricao', 'Un', 'Loja falta', 'Qtd falta', 'Loja sobra', 'Qtd sobra', 'Custo'],
    rupturas: ['Loja', 'Item', 'Descricao', 'Un', 'Quantidade', 'Ultima venda', 'Onde tem'],
    parados: ['Loja', 'Item', 'Descricao', 'Un', 'Quantidade', 'Custo', 'Valor', 'Ultima venda', 'Ultima compra'],
  }[tipo];
  const lin = l.map((x) => ({
    erros: () => [x.loja, cod(x.item), cel(x.descricao), x.unidade, n(x.q), n(x.c), n(x.c_med), n(x.valor), tipoErro(x) === 'custo' ? 'Custo' : 'Quantidade', dataCurta(x.ult_compra)],
    espelhos: () => [cod(x.item), cel(x.descricao), x.unidade, x.loja_neg, n(x.q_neg), x.loja_pos, n(x.q_pos), n(x.c)],
    rupturas: () => [x.loja, cod(x.item), cel(x.descricao), x.unidade, n(x.q), dataCurta(x.ult_venda), (x.outras || []).map((o) => `Loja ${o.loja}: ${n(o.q)}`).join(' / ')],
    parados: () => [x.loja, cod(x.item), cel(x.descricao), x.unidade, n(x.q), n(x.c), n(x.valor), dataCurta(x.ult_venda), dataCurta(x.ult_compra)],
  }[tipo])().join(';'));
  const csv = '﻿' + [cab.join(';'), ...lin].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `diagnostico-${tipo}${Number(estado.esDiagLoja) ? `-loja${estado.esDiagLoja}` : ''}-${new Date().toLocaleDateString('sv-SE')}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

registrarCampo('ed-loja', (el) => { estado.esDiagLoja = Number(el.value); estado.esDiagMais = false; desenhar(); });
registrarCampo('ed-filtro', (el) => {
  estado.esDiagFiltro = el.value; const pos = el.selectionStart;
  clearTimeout(estado.esDiagTimer);
  estado.esDiagTimer = setTimeout(() => { desenhar(); const i = document.getElementById('ed-filtro'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 250);
});
registrarAcoes({
  'ed-abrir': (el) => { estado.esDiagLista = el.dataset.id; estado.esDiagMais = false; estado.esDiagFiltro = ''; desenhar(); window.scrollTo({ top: 0 }); },
  'ed-voltar': () => { estado.esDiagLista = null; desenhar(); },
  'ed-mais': () => { estado.esDiagMais = true; desenhar(); },
  'ed-recarregar': () => carregar(),
  'ed-baixar': () => { try { baixar(); } catch (e) { avisar(e.message, true); } },
});

/** depois de subir um estoque novo o diagnóstico é refeito */
export function limparDiagnostico() { estado.esDiag = null; estado.esDiagLista = null; }
