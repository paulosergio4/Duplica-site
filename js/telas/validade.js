// =====================================================================
// DUPLICA · telas/validade.js
// Validade e perdas, pelo celular, no CD e nas lojas.
//   Vencendo: o que vence (vencido, 7, 15, 30 dias), por loja. Cada registro
//     termina como Acabou/vendido, Transferido ou Virou perda.
//   Registrar validade: bipa, digita a validade (lote e quantidade opcionais).
//   Perdas: bipa, quantidade, motivo. Valor estimado pelo último custo do XML.
//     O Fiscal baixa a planilha para lançar a baixa no Avanço e marca "Baixa lançada".
// Quem vê: Recebimento, Fiscal e gerente.
// =====================================================================
import { estado, filialDe } from '../nucleo/estado.js?v=2d2589f';
import { registrarAcoes, registrarFormulario, avisar, executar } from '../nucleo/eventos.js?v=2d2589f';
import { desenhar } from '../nucleo/desenhar.js?v=2d2589f';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=2d2589f';
import { esc, brl, plural, dataBR, dataHoraBR, hojeISO } from '../util/formato.js?v=2d2589f';
import { abrirCamera, bip } from '../util/camera.js?v=2d2589f';

const ehFiscal = (p) => p.papel === 'gerente' || p.setor === 'Fiscal';
const numeroLoja = (f) => Number((/loja\s*(\d+)/i.exec(f?.nome || '') || [])[1]) || null;
const lojas = () => estado.filiais.filter((f) => numeroLoja(f)).sort((a, b) => numeroLoja(a) - numeroLoja(b));
const qtdBR = (q) => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const numero = (t) => Number(String(t || '').trim().replace(/\./g, '').replace(',', '.'));
const diasPara = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5);

export const MOTIVOS = {
  vencido: 'Vencido', avaria: 'Avaria / quebra', deterioracao: 'Estragou', consumo: 'Consumo interno', lanchonete: 'Lanchonete',
  producao: 'Padaria / produção', troca: 'Troca com fornecedor', furto: 'Furto', quati: 'Perdas Quati',
};

function lojaAtual() {
  if (!estado.vpLoja || !filialDe(estado.vpLoja)) estado.vpLoja = (lojas().find((f) => numeroLoja(f) === 3) || lojas()[0])?.id || null;
  return estado.vpLoja;
}

// ------------------------------ listas (lotes) de perdas ------------------------------
// Cada vez que alguém registra perdas, os registros vão para a mesma lista; cada lista
// vira uma nota de baixa. Lista nova: ao trocar de loja ou de motivo, depois de 30 min
// sem registrar ou em "Nova lista". Fica guardada no aparelho.
const LOTE_MIN = 30;
function loteAtual(motivo) {
  let l = estado.vpLote;
  if (!l) { try { l = JSON.parse(localStorage.getItem('duplica-perda-lote') || 'null'); } catch { l = null; } }
  const velho = !l || l.loja !== lojaAtual() || l.motivo !== motivo || Date.now() - l.ultimo > LOTE_MIN * 60e3;
  if (velho) l = { id: `L${Date.now().toString(36).toUpperCase()}`, loja: lojaAtual(), motivo, inicio: Date.now(), n: 0 };
  l.ultimo = Date.now(); l.n += 1;
  estado.vpLote = l;
  try { localStorage.setItem('duplica-perda-lote', JSON.stringify(l)); } catch { /* sem storage: vale enquanto a tela estiver aberta */ }
  return l.id;
}
async function guardarNoLote(r, motivo) {
  if (!r?.id) return;
  try { await estado.api.perdaLote(r.id, loteAtual(motivo)); } catch (e) { console.warn('Lista da perda:', e.message); }
}
function novaLista() {
  estado.vpLote = null;
  try { localStorage.removeItem('duplica-perda-lote'); } catch { /* sem storage */ }
}

async function carregar() {
  estado.vpCarregando = true;
  // nunca fica preso em "Carregando…": 25 s sem resposta vira erro com botão para tentar de novo
  const limite = new Promise((_, nao) => setTimeout(() => nao(new Error('O servidor não respondeu. Toque em "Tentar de novo" ou recarregue a página (F5).')), 25000));
  try { [estado.vpValidades, estado.vpPerdas] = await Promise.race([Promise.all([estado.api.validades(), estado.api.perdas()]), limite]); }
  catch (e) { avisar(e.message, true); estado.vpFalhou = !estado.vpValidades; }
  if (estado.vpValidades) estado.vpFalhou = false;
  estado.vpCarregando = false;
  desenhar();
}

export const telaValidade = {
  id: 'validade',
  rotulo: () => 'Validade e perdas',
  visivel: (p) => ehFiscal(p) || p.setor === 'Recebimento',
  contador: () => (estado.vpValidades || []).filter((v) => v.situacao === 'ativo' && diasPara(v.validade) <= 7).length || 0,

  render() {
    if (!estado.vpValidades && !estado.vpCarregando && !estado.vpFalhou) setTimeout(carregar, 0);
    const aba = estado.vpAba || 'vencendo';
    const loja = lojaAtual();
    const abas = [['vencendo', 'Vencendo'], ['validade', 'Registrar validade'], ['perdas', 'Perdas'], ['relatorio', 'Relatório de perdas']]
      .map(([id, t]) => `<button type="button" class="vp-aba" data-acao="vp-aba" data-id="${id}"${aba === id ? ' aria-current="page"' : ''}>${t}</button>`).join('');
    const seletor = `<label class="vp-loja"><span>Loja</span><select class="inp" id="vp-loja">${lojas().map((f) => `<option value="${f.id}"${f.id === loja ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}${aba === 'vencendo' || aba === 'relatorio' ? `<option value="todas"${estado.vpLojaVer === 'todas' ? ' selected' : ''}>Todas as lojas</option>` : ''}</select></label>`;
    const corpo = estado.vpFalhou ? '<section class="secao"><p style="padding:20px;margin:0">Não consegui carregar as validades e perdas. <button class="bg" type="button" data-acao="vp-recarregar">Tentar de novo</button></p></section>'
      : !estado.vpValidades ? '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>'
      : aba === 'vencendo' ? vencendo() : aba === 'validade' ? registrar('validade') : aba === 'relatorio' ? relatorio() : perdas();
    return cabecalho('CD e lojas', 'Validade e perdas') + toastHtml()
      + `<div class="tr-col"><div class="vp-topo"><nav class="vp-abas" aria-label="Partes">${abas}</nav>${seletor}</div>${corpo}</div>`;
  },
};

// ------------------------------ vencendo ------------------------------
function vencendo() {
  const ver = estado.vpLojaVer === 'todas' ? null : lojaAtual();
  const ativos = estado.vpValidades.filter((v) => v.situacao === 'ativo' && (!ver || v.filial_id === ver));
  const faixas = [
    ['Vencido', (d) => d < 0, 'p-vencido', 'Tire da prateleira e registre a perda.'],
    ['Vence em até 7 dias', (d) => d >= 0 && d <= 7, 'p-vencido', 'Oferta, etiqueta de desconto ou troca com o fornecedor.'],
    ['8 a 15 dias', (d) => d > 7 && d <= 15, 'p-breve', 'Ponta de gôndola ou oferta.'],
    ['16 a 30 dias', (d) => d > 15 && d <= 30, 'p-esperado', 'Se não está vendendo, transfira para outra loja.'],
    ['Mais de 30 dias', (d) => d > 30, 'p-visto', ''],
  ];
  if (!ativos.length) return `<section class="secao">${vazio('Nenhuma validade registrada para acompanhar. Use "Registrar validade": bipe o produto e digite a data. Os produtos registrados aparecem aqui conforme o vencimento se aproxima.')}</section>`;
  return faixas.map(([titulo, f, cls, dica]) => {
    const lista = ativos.filter((v) => f(diasPara(v.validade)));
    if (!lista.length) return '';
    return `<section class="secao"><div class="secao-h"><div><h2>${titulo} <span class="pill ${cls}">${lista.length}</span></h2>${dica ? `<small style="color:var(--terra)">${dica}</small>` : ''}</div></div>
      ${lista.map((v) => { const d = diasPara(v.validade); return `<div class="tr-item">
        <div><b>${esc(v.descricao || 'Produto sem cadastro')}</b>
          <small class="num">${esc(filialDe(v.filial_id)?.nome || '')} · vence ${dataBR(v.validade)} (${d < 0 ? `venceu há ${-d} ${-d === 1 ? 'dia' : 'dias'}` : d === 0 ? 'hoje' : `em ${d} ${d === 1 ? 'dia' : 'dias'}`})${v.lote ? ` · lote ${esc(v.lote)}` : ''}${v.quantidade ? ` · ${qtdBR(v.quantidade)} un` : ''} · ${esc(v.codigo)}</small></div>
        <div class="vp-acoes"><button class="bg" type="button" data-acao="vp-baixa" data-id="${v.id}" data-sit="vendido">Acabou</button>
          <button class="bg" type="button" data-acao="vp-baixa" data-id="${v.id}" data-sit="transferido">Transferido</button>
          <button class="bg vp-perda" type="button" data-acao="vp-virou-perda" data-id="${v.id}">Virou perda</button></div>
      </div>`; }).join('')}</section>`;
  }).join('');
}

// --------------------- registrar (validade / perda) ---------------------
function registrar(tipo) {
  const b = estado.vpBipado;
  const loja = filialDe(lojaAtual())?.nome || '';
  if (!b) {
    return `<section class="secao"><div class="secao-h"><div><h2>${tipo === 'validade' ? 'Registrar validade' : 'Registrar perda'}</h2><small style="color:var(--terra)">${esc(loja)}</small></div></div>
      <div class="tr-passo">
        <button class="bp tr-camera" type="button" data-acao="vp-camera">Bipar com a câmera</button>
        ${tipo === 'perda' ? `<button class="bg tr-camera" type="button" data-acao="vp-etiquetas">Bipar várias etiquetas da balança</button>
        <p class="vp-nota">Açougue, verduras e frutas: bipe uma etiqueta atrás da outra. O app acha o produto e o peso pela etiqueta e registra como <b>${MOTIVOS[estado.vpMotivoEtq || 'deterioracao']}</b>${''}.
          <span class="vp-motivos-mini">${['deterioracao', 'vencido', 'avaria', 'lanchonete'].map((m) => `<button type="button" class="vp-motivo" data-acao="vp-motivo-etq" data-id="${m}" aria-pressed="${(estado.vpMotivoEtq || 'deterioracao') === m}">${MOTIVOS[m]}</button>`).join('')}</span></p>` : ''}
        ${tipo === 'perda' ? loteAtualHtml() : ''}
        <form id="form-vp-codigo" novalidate class="tr-codigo">
          <label for="vp-cod" class="sr">Código de barras ou código interno</label>
          <input class="inp num" id="vp-cod" inputmode="numeric" autocomplete="off" placeholder="ou digite / use o leitor e Enter">
          <button class="bg" type="submit" style="height:48px">OK</button>
        </form>
        ${estado.erroForm.vpCod ? `<p class="erro" role="alert">${esc(estado.erroForm.vpCod)}</p>` : ''}
      </div></section>`;
  }
  const e = b.etiqueta;
  const prod = `<div class="tr-prod"><b>${esc(b.produto?.descricao || (e ? `Balança ${e.plu} (sem cadastro)` : 'Produto sem cadastro'))}</b>
      <small class="num">${esc(b.codigo)}${b.produto?.item ? ` · cód. ${esc(String(b.produto.item).padStart(6, '0'))}` : ''} · ${esc(loja)}</small>
      ${e ? `<small class="num">Etiqueta da balança: ${brl(e.valor)}${e.pr_venda ? ` · ${brl(Number(e.pr_venda))}/kg` : ' · preço/kg não encontrado: digite o peso da etiqueta'}</small>` : ''}
      ${e?.ja ? `<p class="erro" role="alert" style="margin:6px 0 0">Uma etiqueta igual (mesmo produto e mesmo valor) já foi registrada por ${esc(e.ja.por)} em ${dataHoraBR(e.ja.quando)}. Se for outra etiqueta, toque em "Registrar mesmo assim".</p>` : ''}</div>`;
  const erro = estado.erroForm.vp ? `<p class="erro" role="alert">${esc(estado.erroForm.vp)}</p>` : '';
  const botoes = `<div class="tr-linha-botoes"><button class="bp" type="submit">${tipo === 'validade' ? 'Salvar validade' : b.etiqueta?.ja ? 'Registrar mesmo assim' : 'Registrar perda'}</button><button class="bg" type="button" data-acao="vp-desistir" style="height:46px">Outro produto</button></div>`;
  if (tipo === 'validade') {
    return `<section class="secao"><form class="tr-passo" id="form-vp-validade" novalidate>${prod}
      <div class="field"><label for="vp-data">Validade (dia/mês/ano)</label><input class="inp num tr-qtd" id="vp-data" inputmode="numeric" autocomplete="off" placeholder="dd/mm/aa" maxlength="10" data-rascunho="1" value="${esc(estado.rascunho["vp-data"] ?? '')}"></div>
      <div class="vp-dois">
        <div class="field"><label for="vp-lote">Lote (opcional)</label><input class="inp" id="vp-lote" autocomplete="off" data-rascunho="1" value="${esc(estado.rascunho["vp-lote"] ?? '')}"></div>
        <div class="field"><label for="vp-qtd">Quantidade (opcional)</label><input class="inp num" id="vp-qtd" inputmode="decimal" autocomplete="off" data-rascunho="1" value="${esc(estado.rascunho["vp-qtd"] ?? '')}"></div>
      </div>${erro}${botoes}</form></section>`;
  }
  const v = b.validadeId ? estado.vpValidades.find((x) => x.id === b.validadeId) : null;
  const motivo = estado.vpMotivo || (v ? 'vencido' : e ? (estado.vpMotivoEtq || 'deterioracao') : '');
  if (e && !estado.vpMotivo) estado.vpMotivo = motivo;
  return `<section class="secao"><form class="tr-passo" id="form-vp-perda" novalidate>${prod}
      ${v ? `<p class="vp-nota">Da validade de ${dataBR(v.validade)}${v.lote ? `, lote ${esc(v.lote)}` : ''}.</p>` : ''}
      <div class="field"><label for="vp-qtd">${e ? 'Peso perdido (kg)' : 'Quantidade perdida'}</label><input class="inp num tr-qtd" id="vp-qtd" inputmode="decimal" autocomplete="off" data-rascunho="1" value="${esc(estado.rascunho['vp-qtd'] ?? (v?.quantidade ? qtdBR(v.quantidade) : ''))}"></div>
      <fieldset class="vp-motivos"><legend>Motivo</legend>${Object.entries(MOTIVOS).map(([id, t]) =>
        `<button type="button" class="vp-motivo" data-acao="vp-motivo" data-id="${id}" aria-pressed="${motivo === id}">${t}</button>`).join('')}</fieldset>
      <div class="field"><label for="vp-obs">Observação (opcional)</label><input class="inp" id="vp-obs" autocomplete="off" placeholder="ex.: caiu da pilha na descarga" data-rascunho="1" value="${esc(estado.rascunho["vp-obs"] ?? '')}"></div>
      ${erro}${botoes}</form></section>`;
}

// ------------------------------- perdas -------------------------------
function perdas() {
  const p = estado.perfil, fiscal = ehFiscal(p), loja = lojaAtual();
  const geral = estado.vpPerdas || [];
  const todas = geral.filter((r) => r.filial_id === loja);       // tudo abaixo é só da loja escolhida
  const valor = (r) => (r.custo_unit ? Number(r.custo_unit) * Number(r.quantidade) : null);
  const semana = new Date(); semana.setDate(semana.getDate() - 7);
  const ult7 = todas.filter((r) => new Date(r.criado_em) >= semana);
  const porMotivo = Object.keys(MOTIVOS).map((m) => { const l = ult7.filter((r) => r.motivo === m); return [m, l.length, l.reduce((s, r) => s + (valor(r) || 0), 0)]; }).filter((x) => x[1]);
  const pendentes = todas.filter((r) => !r.baixa_em);
  // resumo de todas as lojas (toque numa linha para ver a loja)
  const porLoja = lojas().map((f) => {
    const l = geral.filter((r) => r.filial_id === f.id), pend = l.filter((r) => !r.baixa_em), sem7 = l.filter((r) => new Date(r.criado_em) >= semana);
    return { f, pend: pend.length, vPend: pend.reduce((s, r) => s + (valor(r) || 0), 0), n7: sem7.length, v7: sem7.reduce((s, r) => s + (valor(r) || 0), 0) };
  }).filter((x) => x.pend || x.n7 || x.f.id === loja);
  const quadro = `<section class="secao"><div class="secao-h"><h2>Perdas por loja</h2></div>
    <table class="tr-tabela vp-porloja"><thead><tr><th>Loja</th><th>Para dar baixa</th><th>Últimos 7 dias</th></tr></thead><tbody>
    ${porLoja.map((x) => `<tr class="${x.f.id === loja ? 'on' : ''}" data-acao="vp-ver-loja" data-id="${x.f.id}" tabindex="0" role="button" aria-label="Ver perdas da ${esc(x.f.nome)}">
      <td>${esc(x.f.nome)}</td><td class="num">${x.pend}${x.vPend ? ` · ${brl(x.vPend)}` : ''}</td><td class="num">${x.n7}${x.v7 ? ` · ${brl(x.v7)}` : ''}</td></tr>`).join('')}
    </tbody></table></section>`;
  const sel = (estado.vpSel || []).filter((id) => pendentes.some((r) => r.id === id));
  const linha = (r) => `<div class="tr-item">
      <div><b>${esc(r.descricao || 'Produto sem cadastro')}</b>
        <small class="num">${esc(filialDe(r.filial_id)?.nome || '')} · ${MOTIVOS[r.motivo]} · ${esc(r.criado_por || '')} · ${dataHoraBR(r.criado_em)}${r.obs ? ` · ${esc(r.obs)}` : ''}${r.baixa_em ? ' · baixa lançada' : ''}</small></div>
      <span class="num tr-q">${qtdBR(r.quantidade)}</span>
      <span class="num vp-valor">${valor(r) != null ? brl(valor(r)) : '—'}</span>
      ${!r.baixa_em && (fiscal || r.criado_perfil === p.id) ? `<button class="bg" type="button" data-acao="vp-apagar" data-id="${r.id}">Apagar</button>` : ''}
    </div>`;
  const total7 = porMotivo.reduce((s, x) => s + x[2], 0);
  // categoria escolhida: mostra os produtos dela (somados por produto) e filtra a lista de baixo
  const mv = porMotivo.some(([m]) => m === estado.vpMotivoVer) ? estado.vpMotivoVer : null;
  const doMotivo = mv ? ult7.filter((r) => r.motivo === mv) : [];
  const grupos = Object.values(doMotivo.reduce((g, r) => {
    const k = r.item || r.codigo || r.descricao;
    const x = g[k] || (g[k] = { descricao: r.descricao, item: r.item, q: 0, v: 0, n: 0, temCusto: false });
    x.q += Number(r.quantidade) || 0; x.n += 1; if (valor(r) != null) { x.v += valor(r); x.temCusto = true; }
    return g;
  }, {})).sort((a, b) => b.v - a.v || b.q - a.q);
  const produtosMotivo = mv ? `<div class="vp-motivo-lista"><div class="vp-motivo-cab"><b>${MOTIVOS[mv]}: ${plural(grupos.length, 'produto', 'produtos')}</b>
      <button class="bg" type="button" data-acao="vp-motivo-ver" data-id="${mv}">Fechar</button></div>
      ${grupos.map((x) => `<div class="tr-item"><div><b>${esc(x.descricao || 'Produto sem cadastro')}</b><small class="num">${x.item ? `cód. ${esc(String(x.item).padStart(6, '0'))} · ` : ''}${plural(x.n, 'registro', 'registros')}</small></div>
        <span class="num tr-q">${qtdBR(x.q)}</span><span class="num vp-valor">${x.temCusto ? brl(x.v) : '—'}</span></div>`).join('')}</div>` : '';
  const filtraMotivo = (l) => (mv ? l.filter((r) => r.motivo === mv) : l);
  const nomeLoja = esc(filialDe(loja)?.nome || '');
  return `${registrar('perda')}
    ${quadro}
    <section class="secao"><div class="secao-h"><div><h2>${nomeLoja}: últimos 7 dias</h2><small style="color:var(--terra)">${plural(ult7.length, 'perda', 'perdas')}${ult7.some((r) => r.custo_unit) ? ` · cerca de ${brl(total7)} pelo último custo das notas` : ''}</small></div></div>
      ${porMotivo.length ? `<div class="vp-resumo">${porMotivo.map(([m, n, v]) => `<button type="button" class="vp-cat${mv === m ? ' on' : ''}" data-acao="vp-motivo-ver" data-id="${m}" aria-pressed="${mv === m}"><b>${MOTIVOS[m]}</b><span class="num">${plural(n, 'registro', 'registros')}${v ? ` · ${brl(v)}` : ''}</span></button>`).join('')}</div>${produtosMotivo}` : vazio('Nenhuma perda registrada nos últimos 7 dias.')}</section>
    ${fiscal ? baixasHtml(filtraMotivo(pendentes), nomeLoja, linha, mv) : `<section class="secao"><div class="secao-h"><div><h2>${nomeLoja}: perdas registradas</h2></div></div>
      ${mv ? `<p class="vp-filtro">Mostrando só <b>${MOTIVOS[mv]}</b>. <button class="bg" type="button" data-acao="vp-motivo-ver" data-id="${mv}">Mostrar todas</button></p>` : ''}
      ${filtraMotivo(todas.slice(0, 40)).map(linha).join('') || vazio(mv ? `Nenhuma perda de ${MOTIVOS[mv]} aqui.` : 'Nenhuma perda nesta loja.')}</section>`}`;
}

function loteAtualHtml() {
  const l = estado.vpLote;
  const ativo = l && l.loja === lojaAtual() && Date.now() - l.ultimo <= LOTE_MIN * 60e3;
  const doLote = ativo ? (estado.vpPerdas || []).filter((r) => r.lote === l.id).length : 0;
  return `<p class="vp-lote"><span>${ativo && doLote ? `Lista atual: <b>${MOTIVOS[l.motivo] || ''}</b>, ${plural(doLote, 'produto registrado', 'produtos registrados')}. Cada lista vira uma nota de baixa.`
      : 'Os produtos que você registrar agora ficam numa lista nova (uma nota de baixa).'}</span>
    ${ativo && doLote ? '<button class="bg" type="button" data-acao="vp-nova-lista">Nova lista</button>' : ''}</p>`;
}

/**
 * Perdas para lançar baixa: uma lista para cada vez que alguém registrou perdas
 * (cada lista = uma nota de baixa no Avanço). "Juntar" faz uma planilha e uma
 * nota só com as listas marcadas (ou com todas).
 */
function listasPendentes(pendentes) {
  const g = new Map();
  for (const r of pendentes) {
    // registros antigos, de antes das listas: um grupo por motivo e dia
    const k = r.lote || `D${String(r.criado_em).slice(0, 10)}-${r.motivo}`;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  return [...g.entries()].map(([id, l]) => ({ id, l: l.sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1)) }))
    .sort((a, b) => (a.l[0].criado_em < b.l[0].criado_em ? -1 : 1));
}

function baixasHtml(pendentes, nomeLoja, linha, mv) {
  const valor = (r) => (r.custo_unit ? Number(r.custo_unit) * Number(r.quantidade) : 0);
  const listas = listasPendentes(pendentes);
  const aberto = estado.vpGrupoAberto || {};
  const marcadas = (estado.vpListasSel || []).filter((id) => listas.some((x) => x.id === id));
  const bloco = ({ id, l }, n) => {
    const motivos = [...new Set(l.map((r) => MOTIVOS[r.motivo]))].join(' + ');
    const produtos = new Set(l.map((r) => r.item || r.codigo)).size;
    const tot = l.reduce((s, r) => s + valor(r), 0);
    const pessoas = [...new Set(l.map((r) => r.criado_por).filter(Boolean))].join(', ');
    const quando = dataHoraBR(l[0].criado_em);
    return `<div class="vp-grupo">
      <div class="vp-grupo-cab">
        ${listas.length > 1 ? `<input type="checkbox" class="tr-check" data-acao="vp-lista-sel" data-id="${esc(id)}" aria-label="Marcar a lista ${n} para juntar"${marcadas.includes(id) ? ' checked' : ''}>` : ''}
        <div class="vp-grupo-tit"><b>Lista ${n} · ${motivos}</b><small class="num">${quando}${pessoas ? ` · ${esc(pessoas)}` : ''} · ${plural(produtos, 'produto', 'produtos')}${tot ? ` · ${brl(tot)}` : ''}</small></div>
        <div class="vp-grupo-botoes"><button class="bp" type="button" data-acao="vp-baixar-lista" data-id="${esc(id)}">Baixar planilha</button>
          <button class="bg" type="button" data-acao="vp-baixada-lista" data-id="${esc(id)}">Baixa lançada</button>
          <button class="bg" type="button" data-acao="vp-grupo-abrir" data-id="${esc(id)}" aria-expanded="${Boolean(aberto[id])}">${aberto[id] ? 'Esconder' : 'Ver produtos'}</button></div></div>
      ${aberto[id] ? l.map(linha).join('') : ''}</div>`;
  };
  const varias = listas.length > 1;
  const alvo = marcadas.length ? marcadas.length : listas.length;
  return `<section class="secao"><div class="secao-h"><div><h2>${nomeLoja}: ${plural(listas.length, 'lista para lançar baixa', 'listas para lançar baixa')}</h2>
      <small style="color:var(--terra)">Cada lista é uma nota de baixa no Avanço: baixe a planilha dela, lance e marque "Baixa lançada".${varias ? ' Para uma nota só, marque as listas (ou nenhuma, para todas) e use "Juntar".' : ''}</small></div></div>
    ${mv ? `<p class="vp-filtro">Mostrando só <b>${MOTIVOS[mv]}</b>. <button class="bg" type="button" data-acao="vp-motivo-ver" data-id="${mv}">Mostrar todas</button></p>` : ''}
    ${varias ? `<div class="tr-acoes vp-juntar"><b>Juntar ${marcadas.length ? `as ${alvo} listas marcadas` : `todas as ${alvo} listas`} numa nota só:</b>
      <button class="bg" type="button" data-acao="vp-baixar-lista" data-id="">Baixar planilha única</button>
      <button class="bg" type="button" data-acao="vp-baixada-lista" data-id="">Baixa lançada</button>
      ${marcadas.length ? '<button class="bg" type="button" data-acao="vp-lista-limpar">Desmarcar</button>' : ''}</div>` : ''}
    ${listas.map((x, i) => bloco(x, i + 1)).join('') || vazio(mv ? `Nenhuma perda de ${MOTIVOS[mv]} para lançar.` : 'Nenhuma perda para lançar baixa nesta loja.')}</section>`;
}

/** pendentes da loja escolhida, de uma categoria ('' = todas) */
const pendentesLoja = () => {
  const mv = estado.vpMotivoVer;
  return (estado.vpPerdas || []).filter((r) => !r.baixa_em && r.filial_id === lojaAtual() && (!mv || r.motivo === mv));
};
/** registros de uma lista; '' = as listas marcadas (ou todas, se nenhuma marcada) */
function registrosDaLista(id) {
  const listas = listasPendentes(pendentesLoja());
  if (id) return listas.find((x) => x.id === id)?.l || [];
  const marc = (estado.vpListasSel || []).filter((x) => listas.some((y) => y.id === x));
  return listas.filter((x) => !marc.length || marc.includes(x.id)).flatMap((x) => x.l);
}

// ------------------------------ relatório ------------------------------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesAtual = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);
const somarMes = (m, k) => { const [a, n] = m.split('-').map(Number); const d = new Date(a, n - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const nomeMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} de ${a}`; };
const custoDe = (r) => (r.custo_unit ? Number(r.custo_unit) * Number(r.quantidade) : 0);

async function carregarRelatorio(mes) {
  estado.vpRel = { mes, lista: null };
  desenhar();
  try { const lista = await estado.api.perdasDoMes(mes); if (estado.vpRel?.mes === mes) { estado.vpRel.lista = lista; desenhar(); } }
  catch (e) { avisar(e.message, true); }
}

function relatorioDados() {
  const todasLojas = estado.vpLojaVer === 'todas';
  const loja = lojaAtual();
  return (estado.vpRel?.lista || []).filter((r) => todasLojas || r.filial_id === loja);
}

function relatorio() {
  const mes = estado.vpMes || (estado.vpMes = mesAtual());
  if (estado.vpRel?.mes !== mes) setTimeout(() => carregarRelatorio(mes), 0);
  const nav = `<div class="tr-mes-nav">
      <button class="bg" type="button" data-acao="vp-mes" data-n="-1" aria-label="Mês anterior">‹</button>
      <b>${esc(nomeMes(mes))}</b>
      <button class="bg" type="button" data-acao="vp-mes" data-n="1" aria-label="Próximo mês"${mes >= mesAtual() ? ' disabled' : ''}>›</button></div>`;
  if (estado.vpRel?.mes !== mes || !estado.vpRel.lista) return `<section class="secao">${nav}<p style="padding:20px;margin:0">Carregando o mês…</p></section>`;
  const l = relatorioDados(), todasLojas = estado.vpLojaVer === 'todas';
  const onde = todasLojas ? 'Todas as lojas' : (filialDe(lojaAtual())?.nome || '');
  const total = l.reduce((s, r) => s + custoDe(r), 0), venda = l.reduce((s, r) => s + (Number(r.valor_etiqueta) || 0), 0);
  const grupo = (chave) => { const m = new Map(); for (const r of l) { const k = chave(r); const x = m.get(k) || { n: 0, q: 0, v: 0 }; x.n++; x.q += Number(r.quantidade); x.v += custoDe(r); m.set(k, x); } return [...m.entries()].sort((a, b) => b[1].v - a[1].v); };
  const tabela = (titulo, col, linhas) => `<section class="secao"><div class="secao-h"><h2>${titulo}</h2></div>
    <table class="tr-tabela"><thead><tr><th>${col}</th><th>Registros</th><th>Quantidade</th><th>Custo</th><th>%</th></tr></thead><tbody>
    ${linhas.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${x.n}</td><td class="num">${qtdBR(Math.round(x.q * 1000) / 1000)}</td><td class="num">${brl(x.v)}</td><td class="num">${total ? Math.round((x.v / total) * 100) : 0}%</td></tr>`).join('')}
    </tbody></table></section>`;
  const porLoja = grupo((r) => filialDe(r.filial_id)?.nome || 'Loja');
  const porMotivo = grupo((r) => MOTIVOS[r.motivo] || r.motivo);
  const porProduto = grupo((r) => `${r.descricao || 'Sem cadastro'}${r.item ? ` (${String(r.item).padStart(6, '0')})` : ''}`).slice(0, 10);
  const pend = l.filter((r) => !r.baixa_em).length;
  return `<section class="secao">${nav}
      <p class="es-resumo" style="padding:12px 20px 0">${esc(onde)}</p>
      ${l.length ? `<div class="tr-resumo">
        <div><b class="num">${brl(total)}</b><span>perdido a custo</span></div>
        <div><b class="num">${l.length}</b><span>registros${pend ? ` · ${pend} sem baixa` : ''}</span></div>
        <div><b class="num">${venda ? brl(venda) : '—'}</b><span>no preço de venda (etiquetas)</span></div>
      </div>
      <div class="tr-acoes"><button class="bp" type="button" data-acao="vp-rel-baixar">Baixar relatório (planilha)</button></div>` : vazio('Nenhuma perda neste mês.')}
    </section>
    ${l.length && todasLojas ? tabela('Por loja', 'Loja', porLoja) : ''}
    ${l.length ? tabela('Por motivo', 'Motivo', porMotivo) : ''}
    ${l.length ? tabela('Os 10 produtos com mais perda', 'Produto', porProduto) : ''}`;
}

function baixarRelatorio() {
  const l = relatorioDados();
  if (!l.length) { avisar('Nada para baixar neste mês.', true); return; }
  const cel = (v) => String(v ?? '').replace(/[;\r\n]/g, ' ');
  const n = (v) => (v == null || v === '' ? '' : String(Math.round(Number(v) * 100) / 100).replace('.', ','));
  const linhas = l.slice().reverse().map((r) => [dataHoraBR(r.criado_em), numeroLoja(filialDe(r.filial_id)) || '', cel(filialDe(r.filial_id)?.nome), r.item ? String(r.item).padStart(6, '0') : cel(r.codigo),
    cel(r.descricao), String(r.quantidade).replace('.', ','), MOTIVOS[r.motivo] || r.motivo, n(r.custo_unit), n(custoDe(r)), n(r.valor_etiqueta),
    cel(r.criado_por), r.baixa_em ? 'sim' : 'não', cel(r.obs)].join(';'));
  const csv = '\ufeff' + ['Data;Loja;Nome da loja;Item;Descricao;Quantidade;Motivo;Custo unitario;Custo total;Valor etiqueta;Registrado por;Baixa lancada;Observacao', ...linhas].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `relatorio-perdas-${estado.vpLojaVer === 'todas' ? 'todas-lojas' : 'loja' + (numeroLoja(filialDe(lojaAtual())) || '')}-${estado.vpMes}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  avisar(`Relatório baixado: ${plural(l.length, 'perda', 'perdas')}.`);
}

// ------------------------------- ações -------------------------------
const limparRascunho = () => ['vp-data', 'vp-lote', 'vp-qtd', 'vp-obs'].forEach((k) => delete estado.rascunho[k]);

function focar(id) { setTimeout(() => document.getElementById(id)?.focus(), 30); }

/** Etiqueta de balança: 13 dígitos começando com 2 (2 PPPPPP VVVVV D) */
const ehEtiqueta = (c) => /^2\d{12}$/.test(c);

async function escolherCodigo(codigo, extra = {}) {
  const c = String(codigo || '').replace(/\D/g, '');
  if (!c) { estado.erroForm.vpCod = 'Bipe ou digite o código do produto.'; desenhar(); return; }
  if (c.length === 44) { estado.erroForm.vpCod = 'Esse é o código de uma nota. Bipe o código do produto.'; desenhar(); return; }
  estado.erroForm.vpCod = ''; estado.erroForm.vp = '';
  let produto = null, etiqueta = null;
  if (ehEtiqueta(c) && (estado.vpAba || 'vencendo') === 'perdas') {
    etiqueta = await estado.api.etiquetaBalanca(c, lojaAtual());
    if (etiqueta) produto = etiqueta.item ? { item: etiqueta.item, descricao: etiqueta.descricao, unidade: etiqueta.unidade } : null;
  }
  if (!etiqueta) { try { produto = await estado.api.buscarProduto(c); } catch { /* sem cadastro */ } }
  limparRascunho();
  if (etiqueta?.kg) estado.rascunho['vp-qtd'] = String(etiqueta.kg).replace('.', ',');
  estado.vpBipado = { codigo: c, produto, etiqueta, ...extra };
  desenhar();
  focar((estado.vpAba || 'vencendo') === 'validade' ? 'vp-data' : 'vp-qtd');
}

/** "28/02/27", "280227", "28/2/2027" → "2027-02-28" (ou null) */
export function lerData(t) {
  const s = String(t || '').trim();
  let d, m, a;
  const sep = s.match(/^(\d{1,2})\D(\d{1,2})\D(\d{2}|\d{4})$/);
  if (sep) [, d, m, a] = sep;
  else if (/^\d{6}$|^\d{8}$/.test(s)) { d = s.slice(0, 2); m = s.slice(2, 4); a = s.slice(4); }
  else return null;
  a = a.length === 2 ? '20' + a : a;
  const iso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(iso + 'T12:00:00');
  return !isNaN(dt) && dt.getUTCDate() === Number(d) && dt.getUTCMonth() + 1 === Number(m) ? iso : null;
}

function baixarPlanilha(ids, motivo = null, sufixo = null) {
  const sel = estado.vpPerdas.filter((r) => ids.includes(r.id));
  // uma linha por produto (a nota de baixa leva a quantidade somada); o motivo fica junto quando é a planilha única
  const g = {};
  for (const r of sel) {
    const k = `${r.filial_id}|${r.item || r.codigo}`;
    const x = g[k] || (g[k] = { r, q: 0, custo: 0, n: 0, motivos: new Set() });
    x.q += Number(r.quantidade) || 0; x.n += 1; x.motivos.add(MOTIVOS[r.motivo]);
    if (r.custo_unit) x.custo += Number(r.custo_unit) * Number(r.quantidade);
  }
  const n2 = (v) => String(Math.round(v * 1000) / 1000).replace('.', ',');
  const linhas = Object.values(g).sort((a, b) => String(a.r.descricao).localeCompare(String(b.r.descricao))).map(({ r, q, custo, n, motivos }) => [
    numeroLoja(filialDe(r.filial_id)) || '', r.item ? String(r.item).padStart(6, '0') : r.codigo, String(r.descricao || '').replace(/[;\r\n]/g, ' '),
    // custo unitário (o que se digita no Avanço); com registros somados, é a média ponderada
    n2(q), custo && q ? String(Math.round((custo / q) * 10000) / 10000).replace('.', ',') : '', [...motivos].join(' + '), n].join(';'));
  const csv = '﻿' + ['Loja;Item;Descricao;Quantidade;Custo unitario;Motivo;Registros', ...linhas].join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const nums = [...new Set(sel.map((r) => numeroLoja(filialDe(r.filial_id))))].filter(Boolean).join('-');
  const nomeMot = sufixo || (motivo ? MOTIVOS[motivo].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'lista');
  a.download = `perdas-loja${nums}-${nomeMot}-${hojeISO()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const sem = sel.filter((r) => !r.item).length;
  avisar(`Planilha baixada com ${plural(sel.length, 'perda', 'perdas')}.${sem ? ` ${plural(sem, 'produto está', 'produtos estão')} sem código interno (vai o código de barras).` : ''}`);
}

registrarAcoes({
  'vp-recarregar': () => { estado.vpFalhou = false; desenhar(); },
  'vp-aba': (el) => { estado.vpAba = el.dataset.id; estado.vpBipado = null; estado.erroForm.vp = ''; estado.erroForm.vpCod = ''; desenhar(); if (el.dataset.id !== 'vencendo') focar('vp-cod'); },
  'vp-camera': () => executar(async () => {
    await abrirCamera({
      titulo: 'Bipe o código de barras do produto',
      dica: (estado.vpAba === 'validade') ? 'Depois do bip, digite a validade.' : 'Depois do bip, digite a quantidade e o motivo.',
      aoLer: async (texto) => {
        const c = String(texto).replace(/\D/g, '');
        if (c.length === 44) return 'Esse é o código de uma nota. Bipe o código do produto.';
        if (c.length < 7) return 'Não parece código de barras de produto. Tente de novo.';
        bip(true); estado.vpCameraSeguida = true;
        await escolherCodigo(c);
        return true;
      },
    });
  }),
  'vp-desistir': () => { limparRascunho(); estado.vpBipado = null; estado.vpCameraSeguida = false; estado.erroForm.vp = ''; estado.vpMotivo = ''; desenhar(); focar('vp-cod'); },
  'vp-motivo': (el) => { estado.vpMotivo = el.dataset.id; desenhar(); },
  'vp-motivo-ver': (el) => { estado.vpMotivoVer = estado.vpMotivoVer === el.dataset.id ? null : el.dataset.id; desenhar(); },
  'vp-motivo-etq': (el) => { estado.vpMotivoEtq = el.dataset.id; desenhar(); },
  'vp-etiquetas': () => executar(async () => {
    let n = 0, total = 0, iguais = 0;
    await abrirCamera({
      titulo: 'Bipe as etiquetas da balança',
      dica: `Uma atrás da outra. Cada etiqueta vira uma perda (${MOTIVOS[estado.vpMotivoEtq || 'deterioracao']}).`,
      aoLer: async (texto) => {
        const c = String(texto).replace(/\D/g, '');
        if (!ehEtiqueta(c)) return 'Isso não é etiqueta de balança. Para outro produto, feche e use "Bipar com a câmera".';
        const e = await estado.api.etiquetaBalanca(c, lojaAtual()).catch((x) => ({ erro: x.message }));
        if (!e || e.erro) { bip(false); return e?.erro || 'Não consegui ler essa etiqueta.'; }
        if (e.ja) { bip(false); iguais++; return `Igual a uma já registrada (${e.descricao || 'balança ' + e.plu}, ${brl(e.valor)}). Pulei. Se for outra etiqueta, registre depois em "Bipar com a câmera".`; }
        if (!e.kg) {                          // sem preço/kg: abre o formulário para digitar o peso
          bip(true); setTimeout(() => escolherCodigo(c), 0); return true;
        }
        try {
          const r = await estado.api.registrarPerdaEtiqueta(lojaAtual(), c, e.kg, estado.vpMotivoEtq || 'deterioracao', '');
          await guardarNoLote(r, estado.vpMotivoEtq || 'deterioracao');
        } catch (x) { bip(false); return x.message; }
        bip(true); n++; total += Number(e.valor) || 0;
        carregar();
        return `✓ ${e.descricao || 'Balança ' + e.plu} · ${qtdBR(e.kg)} kg · ${brl(e.valor)}  —  ${n} ${n === 1 ? 'etiqueta' : 'etiquetas'}, ${brl(total)}`;
      },
    });
    if (n || iguais) avisar(`${n} ${n === 1 ? 'perda registrada' : 'perdas registradas'} pelas etiquetas (${brl(total)} no preço de venda).${iguais ? ` ${iguais} ${iguais === 1 ? 'etiqueta igual a outra foi pulada' : 'etiquetas iguais a outras foram puladas'}: se eram etiquetas diferentes com o mesmo valor, registre uma a uma em "Bipar com a câmera".` : ''}`, Boolean(iguais), 12000);
  }),
  'vp-baixa': (el) => executar(async () => {
    await estado.api.baixarValidade(Number(el.dataset.id), el.dataset.sit);
    await carregar();
    avisar(el.dataset.sit === 'vendido' ? 'Marcado como acabou.' : 'Marcado como transferido.');
  }),
  'vp-virou-perda': (el) => executar(async () => {
    const v = estado.vpValidades.find((x) => x.id === Number(el.dataset.id));
    estado.vpAba = 'perdas'; estado.vpLoja = v.filial_id; estado.vpMotivo = 'vencido'; estado.vpCameraSeguida = false;
    await escolherCodigo(v.codigo, { validadeId: v.id });
  }),
  'vp-sel': (el) => {
    const id = Number(el.dataset.id); const s = new Set(estado.vpSel || []);
    if (s.has(id)) s.delete(id); else s.add(id);
    estado.vpSel = [...s]; desenhar();
  },
  'vp-todas': () => { estado.vpSel = estado.vpPerdas.filter((r) => !r.baixa_em && r.filial_id === lojaAtual()).map((r) => r.id); desenhar(); },
  'vp-mes': (el) => { estado.vpMes = somarMes(estado.vpMes || mesAtual(), Number(el.dataset.n)); desenhar(); },
  'vp-rel-baixar': () => baixarRelatorio(),
  'vp-ver-loja': (el) => { estado.vpLoja = el.dataset.id; estado.vpLojaVer = null; estado.vpSel = []; desenhar(); },
  'vp-baixar': () => baixarPlanilha(estado.vpSel || []),
  'vp-baixar-lista': (el) => {
    const l = registrosDaLista(el.dataset.id); if (!l.length) return;
    const motivos = [...new Set(l.map((r) => r.motivo))];
    baixarPlanilha(l.map((r) => r.id), motivos.length === 1 ? motivos[0] : null, el.dataset.id ? null : 'juntas');
  },
  'vp-baixada-lista': (el) => {
    const l = registrosDaLista(el.dataset.id); if (!l.length) return;
    const qual = el.dataset.id ? 'desta lista' : (estado.vpListasSel || []).length ? 'das listas marcadas' : 'de todas as listas';
    if (!window.confirm(`Marcar ${plural(l.length, 'perda', 'perdas')} ${qual} como "Baixa lançada" no Avanço?`)) return;
    executar(async () => {
      const n = await estado.api.marcarPerdasBaixadas(l.map((r) => r.id), true);
      estado.vpListasSel = [];
      await carregar();
      avisar(`${plural(n, 'perda marcada', 'perdas marcadas')} como "Baixa lançada".`);
    });
  },
  'vp-lista-sel': (el) => { const s = new Set(estado.vpListasSel || []); if (s.has(el.dataset.id)) s.delete(el.dataset.id); else s.add(el.dataset.id); estado.vpListasSel = [...s]; desenhar(); },
  'vp-lista-limpar': () => { estado.vpListasSel = []; desenhar(); },
  'vp-nova-lista': () => { novaLista(); desenhar(); avisar('Próximos registros vão para uma lista nova.'); },
  'vp-grupo-abrir': (el) => { const a = { ...(estado.vpGrupoAberto || {}) }; a[el.dataset.id] = !a[el.dataset.id]; estado.vpGrupoAberto = a; desenhar(); },
  'vp-baixadas': () => executar(async () => {
    const n = await estado.api.marcarPerdasBaixadas(estado.vpSel || [], true);
    estado.vpSel = []; await carregar();
    avisar(`${plural(n, 'perda marcada', 'perdas marcadas')} como "Baixa lançada".`);
  }),
  'vp-apagar': (el) => executar(async () => { await estado.api.apagarPerda(Number(el.dataset.id)); await carregar(); avisar('Perda apagada.'); }),
});

// a loja escolhida no seletor (o eventos.js liga "input"; select dispara change e input)
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'vp-loja') return;
  if (ev.target.value === 'todas') estado.vpLojaVer = 'todas';
  else { estado.vpLojaVer = null; estado.vpLoja = ev.target.value; estado.vpSel = []; }
  desenhar();
});

registrarFormulario('form-vp-codigo', () => executar(() => escolherCodigo(document.getElementById('vp-cod').value)));

function depoisDeSalvar() {
  limparRascunho();
  estado.vpBipado = null; estado.erroForm.vp = ''; estado.vpMotivo = '';
  if (estado.vpCameraSeguida) setTimeout(() => document.querySelector('[data-acao="vp-camera"]')?.click(), 250);
  else focar('vp-cod');
}

registrarFormulario('form-vp-validade', () => executar(async () => {
  const data = lerData(document.getElementById('vp-data').value);
  if (!data) { estado.erroForm.vp = 'Data inválida. Digite assim: 28/02/27 ou 280227.'; desenhar(); focar('vp-data'); return; }
  const qTxt = document.getElementById('vp-qtd').value.trim();
  const q = qTxt ? numero(qTxt) : null;
  if (qTxt && !(q > 0)) { estado.erroForm.vp = 'Quantidade inválida (ou deixe em branco).'; desenhar(); return; }
  const b = estado.vpBipado;
  await estado.api.registrarValidade(lojaAtual(), b.codigo, data, document.getElementById('vp-lote').value.trim(), q);
  const d = diasPara(data);
  avisar(`Validade salva: ${b.produto?.descricao || b.codigo} · ${dataBR(data)}${d <= 7 ? ` · ATENÇÃO: ${d < 0 ? 'já venceu' : `vence em ${d} ${d === 1 ? 'dia' : 'dias'}`}` : ''}`, d <= 7);
  depoisDeSalvar();
  await carregar();
}));

registrarFormulario('form-vp-perda', () => executar(async () => {
  const q = numero(document.getElementById('vp-qtd').value);
  if (!(q > 0)) { estado.erroForm.vp = 'Digite a quantidade perdida.'; desenhar(); focar('vp-qtd'); return; }
  if (!estado.vpMotivo) { estado.erroForm.vp = 'Escolha o motivo da perda.'; desenhar(); return; }
  const b = estado.vpBipado;
  const r = b.etiqueta
    ? await estado.api.registrarPerdaEtiqueta(lojaAtual(), b.codigo, q, estado.vpMotivo, document.getElementById('vp-obs').value.trim(), Boolean(b.etiqueta.ja))
    : await estado.api.registrarPerda(lojaAtual(), b.codigo, q, estado.vpMotivo, document.getElementById('vp-obs').value.trim(), b.validadeId || null);
  await guardarNoLote(r, estado.vpMotivo);
  avisar(`Perda registrada: ${qtdBR(q)} · ${b.produto?.descricao || b.codigo}${r?.custo_unit ? ` · cerca de ${brl(Number(r.custo_unit) * q)}` : ''}`);
  depoisDeSalvar();
  await carregar();
}));
