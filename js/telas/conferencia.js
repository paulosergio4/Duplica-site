// =====================================================================
// DUPLICA · telas/conferencia.js
// Conferência de produtos no recebimento (dentro da tela Recebimento).
//   - Os produtos vêm do XML (nota_itens, mandados pelo importador).
//   - "Bipar produtos": a câmera fica aberta; cada EAN lido é conferido com
//     o XML e a foto daquele momento fica guardada no produto.
//   - Produto sem código de barras (ou que não lê): "Foto" confere só pela foto.
//   - Validade e lote são obrigatórios: ao conferir cada produto abre a janela
//     "Validade e lote" (pedirValidade). Produto que não tem validade é marcado
//     uma vez e não pergunta mais. A validade vai para Validade e perdas.
//   - CONFERÊNCIA CEGA: durante a contagem ninguém vê a quantidade da nota.
//     Cada produto: bipa, digita quanto contou (na unidade da nota), validade
//     e lote. Se não bater com a nota, pede UMA recontagem (sem mostrar o
//     número); a segunda contagem fica e o produto fica "recontado".
//     Produto que chegou e não está na nota vai para "Fora da nota".
//     "Terminar conferência" mostra o resultado (gerente e fiscal veem nota x
//     contado) e volta para o boleto e o "Terminar nota".
//   - As fotos ficam 3 meses; depois o Fiscal/Admin apaga sozinho (ver
//     limparFotosProduto) e fica só quem conferiu e quando.
// =====================================================================
import { estado, notaDe, filialDe } from '../nucleo/estado.js?v=5178f2f';
import { registrarAcoes, registrarCampo, registrarFormulario, avisar } from '../nucleo/eventos.js?v=5178f2f';
import { desenhar } from '../nucleo/desenhar.js?v=5178f2f';
import { esc, plural, dataHoraBR } from '../util/formato.js?v=5178f2f';
import { abrirCamera, bip } from '../util/camera.js?v=5178f2f';
import { lerData } from './validade.js?v=5178f2f';

const semZeros = (t) => String(t || '').replace(/\D/g, '').replace(/^0+/, '');
const diasAte = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(new Date().toLocaleDateString('sv-SE') + 'T12:00:00')) / 864e5);
const dataCurta = (iso) => iso ? iso.split('-').reverse().map((x, k) => (k === 2 ? x.slice(2) : x)).join('/') : '';
/** Código do produto (mesma regra do banco): o lido, o EAN do XML ou F + código do fornecedor */
const codigoDoItem = (i, lido) => semZeros(lido) || semZeros(i.ean_lido) || semZeros(i.ean) || (i.codigo ? 'F' + String(i.codigo).trim() : '');
/** Dias de validade a partir dos quais o app avisa "validade curta" no recebimento */
const VALIDADE_CURTA = 15;

/** Quantos produtos da nota já foram conferidos ({ total, conferidos } ou null se o XML não trouxe produtos) */
export function resumoDaNota(notaId) {
  return (estado.conferencia || []).find((r) => r.nota_id === notaId) || null;
}

/** Selo "Produtos 3/12" para as listas */
export function seloConferencia(notaId) {
  const r = resumoDaNota(notaId);
  if (!r) return '';
  const ok = r.conferidos >= r.total;
  return `<span class="pill ${ok ? 'p-visto' : r.conferidos ? 'p-breve' : 'p-esperado'}">Produtos <span class="num">${r.conferidos}/${r.total}</span></span>`;
}

/** Abre a conferência de uma nota (carrega os produtos) */
export async function abrirConferencia(notaId) {
  estado.conferindo = { notaId, itens: null, erro: '' };
  desenhar();
  try {
    const [itens, sem, extras] = await Promise.all([estado.api.itensDaNota(notaId), estado.semValidade ? null : estado.api.produtosSemValidade().catch(() => []),
      estado.api.extrasDaNota(notaId).catch(() => [])]);
    if (sem) estado.semValidade = new Set(sem);
    estado.conferindo.itens = itens;
    estado.conferindo.extras = extras;
  } catch (e) {
    estado.conferindo.erro = e.message;
  }
  desenhar();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/** Seção da conferência (no lugar da lista de notas) */
export function conferenciaHtml() {
  const c = estado.conferindo, n = notaDe(c.notaId);
  const titulo = n ? `${esc(n.fornecedor)} · NF ${esc(n.numero)} · ${esc(filialDe(n.filial_id)?.nome || '')}` : 'Nota';
  const fechar = '<button class="bg" type="button" data-acao="conf-fechar">Voltar</button>';
  if (c.erro) return `<section class="secao conf"><div class="secao-h"><h2>Conferência de produtos</h2>${fechar}</div><p class="erro" style="padding:16px 20px;margin:0">${esc(c.erro)}</p></section>`;
  if (!c.itens) return `<section class="secao conf"><div class="secao-h"><h2>Conferência de produtos</h2>${fechar}</div><p style="padding:16px 20px;margin:0">Carregando os produtos…</p></section>`;
  if (!c.itens.length) {
    return `<section class="secao conf"><div class="secao-h"><h2>Conferência de produtos</h2>${fechar}</div>
      <p style="padding:16px 20px;margin:0">${titulo}<br><br>Os produtos desta nota ainda não chegaram no sistema. Eles vêm do XML pelo importador; se a nota entrou antes da atualização, aparecem na próxima varredura.</p></section>`;
  }
  if (c.resultado) return resultadoConferenciaHtml(c, titulo);
  const feitos = c.itens.filter((i) => i.conferido_em).length, total = c.itens.length;
  const pct = Math.round((feitos / total) * 100);
  const ordenados = [...c.itens].sort((a, b) => (Boolean(a.conferido_em) - Boolean(b.conferido_em)) || a.n_item - b.n_item);
  // dispensar a conferência: a nota fica como "recebida sem conferência"
  const rec = (estado.recebimentos || []).find((r) => r.nota_id === c.notaId && r.situacao === 'casada');
  const sem = rec && feitos < total ? `<button class="bg" type="button" data-acao="rec-sem-conf" data-id="${rec.id}">Receber sem conferência</button>` : '';
  return `<section class="secao conf">
    <div class="secao-h"><div><h2>Conferência de produtos</h2><small style="color:var(--terra)">${titulo}</small></div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">${sem}${fechar}</div></div>
    <div class="conf-topo">
      <div class="conf-progresso" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${feitos}"><span style="width:${pct}%"></span></div>
      <b class="num">${feitos} de ${plural(total, 'produto', 'produtos')} conferidos</b>
      ${feitos < total ? '<button class="bp receber-bipar" type="button" data-acao="conf-camera"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14"/></svg>Bipar produtos com a câmera</button>'
        : '<p class="conf-pronto">Todos os produtos contados.</p>'}
      ${podeVerNota() ? `<div class="conf-modo" role="group" aria-label="Modo da conferência">
        <button type="button" class="${modoAberto() ? 'bp' : 'bg'}" data-acao="conf-modo" data-modo="aberta" aria-pressed="${modoAberto()}">Com a quantidade da nota</button>
        <button type="button" class="${modoAberto() ? 'bg' : 'bp'}" data-acao="conf-modo" data-modo="cega" aria-pressed="${!modoAberto()}">Cega</button></div>` : ''}
      <p class="conf-cega">${modoAberto() ? 'Conte o que chegou e digite a quantidade. A quantidade da nota aparece em cada produto; se não bater, fica marcado como diferença.'
        : 'Conferência cega: conte o que chegou e digite a quantidade. O número da nota fica escondido; no fim, o gerente e o fiscal veem nota x contado.'}</p>
      ${feitos ? `<button class="${feitos >= total ? 'bp' : 'bg'}" type="button" data-acao="conf-terminar" style="height:48px">Terminar conferência</button>` : ''}
      <input type="file" id="conf-foto" accept="image/*" capture="environment" hidden>
    </div>
    <div class="rolagem">${ordenados.map(linhaItem).join('')}</div>
    ${extrasHtml(c, true)}
  </section>`;
}

/**
 * Modo da conferência. O Recebimento confere sempre às cegas.
 * Gerente e Fiscal (quando eles mesmos recebem) escolhem: com a quantidade da nota (padrão) ou cega.
 * A escolha fica guardada neste aparelho.
 */
const podeVerNota = () => estado.perfil?.papel === 'gerente' || estado.perfil?.setor === 'Fiscal';
function modoAberto() {
  if (!podeVerNota()) return false;
  try { return (localStorage.getItem('duplica-conf-modo') ?? estado.confModo) !== 'cega'; } catch { return estado.confModo !== 'cega'; }
}

const numBR = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** Quantidade em destaque: "40 PC" ou "50 CX" + "com 12 · 600 UN" (unidade de caixa do XML) */
function quantidadeHtml(i) {
  if (i.quantidade == null) return '';
  const q = Number(i.quantidade), u = (i.unidade || '').toUpperCase();
  const qt = Number(i.quantidade_trib), ut = (i.unidade_trib || '').toUpperCase();
  let detalhe = '';
  if (qt > 0 && ut && (ut !== u || qt !== q)) {
    const por = qt / q;
    detalhe = `<small>${Number.isInteger(por) || por > 1 ? `com ${numBR(por)} · ` : ''}${numBR(qt)} ${esc(ut)}</small>`;
  }
  return `<div class="conf-qtd"><b class="num">${numBR(q)} <span>${esc(u)}</span></b>${detalhe}</div>`;
}

function linhaItem(i) {
  const ok = Boolean(i.conferido_em);
  const codigo = i.ean ? `EAN <span class="num">${esc(i.ean)}</span>` : 'Sem código de barras';
  const como = !ok ? '' : i.manual ? 'Marcado' : i.sem_codigo ? 'Conferido pela foto' : 'Conferido pelo código';
  const acoes = [
    i.foto ? `<button class="bg" type="button" data-acao="conf-ver-foto" data-id="${i.id}">Ver foto</button>` : (i.foto_apagada ? '<small class="conf-quem">Foto apagada (mais de 3 meses)</small>' : ''),
    !ok && !i.ean ? `<button class="bp" type="button" data-acao="conf-ler-item" data-id="${i.id}">Bipar o código deste produto</button>` : '',
    !ok ? `<button class="bg" type="button" data-acao="conf-foto-item" data-id="${i.id}">${i.ean ? 'Não lê? Foto' : 'Sem código? Foto do produto'}</button>` : '',
  ].join('');
  return `<div class="conf-item${ok ? ' ok' : ''}">
    <button class="conf-check" type="button" role="checkbox" aria-checked="${ok}" aria-label="${ok ? 'Desmarcar' : 'Marcar como conferido'}: ${esc(i.descricao)}" data-acao="conf-check" data-id="${i.id}">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
    <div class="conf-meio"><b>${esc(i.descricao)}</b><small>${codigo}</small>
      ${ok ? `<small class="conf-quem">${como} · ${esc(i.conferido_por || '')} · <span class="num">${dataHoraBR(i.conferido_em)}</span></small>` : ''}
      ${ok ? validadeDoItemHtml(i) : ''}
      ${ok && i.qtd_contada != null ? `<small class="conf-contado">Contado: <b class="num">${numBR(i.qtd_contada)} ${esc((i.unidade || '').toUpperCase())}</b>${i.recontado ? ' · recontado' : ''}</small>` : ''}
      ${ok && i.ean_divergente && i.ean_lido ? `<small class="conf-divergente">${i.ean ? 'Código do produto diferente da nota' : 'Código lido'}: <span class="num">${esc(i.ean_lido)}</span></small>` : ''}
      ${acoes ? `<div class="acoes">${acoes}</div>` : ''}</div>
    ${modoAberto() ? quantidadeHtml(i) : ''}
  </div>`;
}

function validadeDoItemHtml(i) {
  if (i.sem_validade) return '<small class="conf-val">Sem validade</small>';
  if (!i.validade) return `<small class="conf-val falta">Falta a validade · <button class="link" type="button" data-acao="conf-validade" data-id="${i.id}">colocar agora</button></small>`;
  const d = diasAte(i.validade);
  return `<small class="conf-val${d <= VALIDADE_CURTA ? ' curta' : ''}">Validade <span class="num">${dataCurta(i.validade)}</span> · lote <span class="num">${esc(i.lote || '')}</span>${d < 0 ? ' · VENCIDO' : d <= VALIDADE_CURTA ? ` · vence em ${d} ${d === 1 ? 'dia' : 'dias'}` : ''}</small>`;
}

/**
 * Antes de conferir: pede a validade e o lote (obrigatórios).
 * pendente = o que conferir() vai receber; depois = 'camera' volta a bipar.
 * Produto já marcado como "sem validade": confere direto.
 */
async function pedirValidade(item, pendente, depois = null) {
  const cod = codigoDoItem(item, pendente.eanLido);
  const semConhecido = Boolean(cod && estado.semValidade?.has(cod));
  ['cv-data', 'cv-lote', 'cv-qtd'].forEach((k) => delete estado.rascunho[k]);
  if (item.conferido_em && item.qtd_contada != null) estado.rascunho['cv-qtd'] = numBR(item.qtd_contada);
  estado.modal = { tipo: 'conf-validade', itemId: item.id, pendente, depois, erro: '', aviso: '', semConhecido, jaContado: Boolean(item.conferido_em && item.qtd_contada != null) };
  desenhar();
  setTimeout(() => document.getElementById('cv-qtd')?.focus(), 60);
  return { direto: false };
}

/** "com 12 UN" quando a unidade da nota é caixa/fardo (não mostra a quantidade da nota) */
/** Quantas unidades vêm em cada embalagem da nota (CX, FD...): pelo XML ou pelo "C/8" da descrição. 0 = não sabe. */
function fatorEmbalagem(i) {
  const u = (i.unidade || '').toUpperCase();
  if (!u || ['UN', 'UND', 'KG', 'G', 'L', 'LT', 'ML', 'M'].includes(u)) return 0;
  const q = Number(i.quantidade), qt = Number(i.quantidade_trib), ut = (i.unidade_trib || '').toUpperCase();
  if (q > 0 && qt > 0 && ut && ut !== u) { const por = qt / q; if (Number.isInteger(por) && por > 1) return por; }
  const d = String(i.descricao || '').toUpperCase();
  const m = d.match(/\bC\s*\/\s*(\d{1,3})\b/) || d.match(/\b(?:CX|FD|FDO|PCT|PC|DP|DZ)\s*(?:C\/?)?\s*(\d{1,3})\s*(?:UN|UND)?\b/) || d.match(/\b(\d{1,3})\s*X\s*\d/);
  const n = m ? Number(m[1]) : 0;
  return n > 1 && n <= 500 ? n : 0;
}
/** contando em unidade? (a escolha fica para os próximos produtos) */
const contaUn = (item) => Boolean(estado.confContaUn) && fatorEmbalagem(item) > 1;

function embalagemTexto(i) {
  const f = fatorEmbalagem(i);
  if (f > 1 && !(Number(i.quantidade_trib) > 0 && (i.unidade_trib || '').toUpperCase() !== (i.unidade || '').toUpperCase())) return `Cada ${(i.unidade || '').toUpperCase()} tem ${numBR(f)} UN.`;
  const q = Number(i.quantidade), qt = Number(i.quantidade_trib);
  const u = (i.unidade || '').toUpperCase(), ut = (i.unidade_trib || '').toUpperCase();
  if (!(q > 0 && qt > 0) || !ut || (ut === u && qt === q)) return '';
  const por = qt / q;
  return Number.isInteger(por) && por > 1 ? `Cada ${u} tem ${numBR(por)} ${ut}.` : '';
}

/** Janela: validade e lote do produto */
export function modalValidadeHtml() {
  const m = estado.modal, item = estado.conferindo?.itens?.find((x) => x.id === m.itemId);
  if (!item) return '';
  const semLote = Boolean(m.semLote);
  return `<div class="modal-fundo"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-t">
    <h2 id="m-t">${m.recontar ? 'Reconte este produto' : m.semConhecido ? 'Quantidade contada' : 'Quantidade, validade e lote'}</h2>
    <p style="margin:0"><b>${esc(item.descricao)}</b>${embalagemTexto(item) ? `<br><small>${esc(embalagemTexto(item))}</small>` : ''}</p>
    ${modoAberto() ? `<p class="cv-nota">Na nota: <b class="num">${numBR(item.quantidade)} ${esc((item.unidade || '').toUpperCase())}</b>
      <button class="bg" type="button" data-acao="cv-igual" style="height:36px">Bateu com a nota</button></p>` : ''}
    ${m.recontar ? '<p class="cv-aviso" role="alert">A contagem não bateu com a nota. Conte de novo com calma e digite a quantidade. Esta é a última contagem.</p>' : ''}
    <form id="form-conf-validade" class="cv-form" novalidate>
      ${fatorEmbalagem(item) > 1 ? `<div class="cv-unidade" role="group" aria-label="Contei em">
        <button type="button" class="${contaUn(item) ? 'bg' : 'bp'}" data-acao="cv-conta-un" data-un="0" aria-pressed="${!contaUn(item)}">Contei em ${esc((item.unidade || '').toUpperCase())}</button>
        <button type="button" class="${contaUn(item) ? 'bp' : 'bg'}" data-acao="cv-conta-un" data-un="1" aria-pressed="${contaUn(item)}">Contei em UN (${numBR(fatorEmbalagem(item))} por ${esc((item.unidade || '').toUpperCase())})</button></div>` : ''}
      <div class="field"><label for="cv-qtd">Quantidade contada (${contaUn(item) ? 'UN' : esc((item.unidade || 'UN').toUpperCase())})</label>
        <input class="inp num tr-qtd" id="cv-qtd" inputmode="decimal" autocomplete="off" data-rascunho="1" value="${esc(estado.rascunho['cv-qtd'] ?? '')}"></div>
      ${m.semConhecido ? '' : `<div class="field"><label for="cv-data">Validade (dia/mês/ano)</label>
        <input class="inp num tr-qtd" id="cv-data" inputmode="numeric" autocomplete="off" placeholder="dd/mm/aa" maxlength="10" data-rascunho="1" value="${esc(estado.rascunho['cv-data'] ?? '')}"></div>
      <div class="field"><label for="cv-lote">Lote</label>
        <input class="inp" id="cv-lote" autocomplete="off" autocapitalize="characters" data-rascunho="1" ${semLote ? 'disabled placeholder="Embalagem sem lote"' : 'placeholder="Como está na embalagem"'} value="${semLote ? '' : esc(estado.rascunho['cv-lote'] ?? '')}"></div>
      <label class="cv-check"><input type="checkbox" data-acao="cv-sem-lote" ${semLote ? 'checked' : ''}> A embalagem não tem lote</label>`}
      ${m.erro ? `<p class="erro" role="alert" style="margin:0">${esc(m.erro)}</p>` : ''}
      ${m.aviso ? `<p class="cv-aviso" role="alert">${esc(m.aviso)}</p>` : ''}
      <button class="bp" type="submit" style="height:52px">${m.aviso ? 'Receber mesmo assim' : m.recontar ? 'Confirmar recontagem' : 'Confirmar e conferir'}</button>
    </form>
    <div class="botoes">
      ${m.semConhecido ? '' : '<button class="bg" type="button" data-acao="cv-sem-validade" style="flex:1;height:46px">Este produto não tem validade</button>'}
      <button class="bg" type="button" data-acao="cv-cancelar" style="flex:1;height:46px">Cancelar</button>
    </div>
  </div></div>`;
}

function quantidadeTexto(i) {
  const q = Number(i.quantidade), qt = Number(i.quantidade_trib);
  const u = (i.unidade || '').toUpperCase(), ut = (i.unidade_trib || '').toUpperCase();
  return `${numBR(q)} ${esc(u)}${qt > 0 && (ut !== u || qt !== q) ? ` · ${numBR(qt)} ${esc(ut)}` : ''}`;
}

/** Depois de conferir pela janela: avisa e volta para a câmera, se veio dela */
function depoisDeConferir(item, r, depois) {
  bip(true);
  desenhar();
  if (r && r.conferidos >= r.total) { avisar('Todos os produtos da nota foram conferidos.'); return; }
  if (depois === 'camera') bipar();
  else if (r) avisar(`Conferido: ${item.descricao} (${r.conferidos} de ${r.total})`);
}

async function salvarValidade(semValidade) {
  const m = estado.modal, item = estado.conferindo?.itens?.find((x) => x.id === m?.itemId);
  if (!item || m.salvando) return;
  if (m.semConhecido) semValidade = true;
  // quantidade contada (obrigatória) e a recontagem única
  const qtxt = (document.getElementById('cv-qtd')?.value || '').trim();
  const digitado = qtxt === '' ? NaN : Number(qtxt.replace(/\./g, '').replace(',', '.'));
  // contou em unidade: converte para a unidade da nota (8 UN numa CX de 8 = 1 CX)
  const qtd = contaUn(item) ? Math.round((digitado / fatorEmbalagem(item)) * 10000) / 10000 : digitado;
  if (!(qtd >= 0)) { m.erro = 'Digite a quantidade que você contou.'; m.aviso = ''; desenhar(); document.getElementById('cv-qtd')?.focus(); return; }
  if (!modoAberto() && !m.recontar && !m.jaContado && Math.abs(qtd - Number(item.quantidade)) > 0.0005) {
    m.recontar = true; m.erro = ''; m.aviso = '';
    delete estado.rascunho['cv-qtd'];
    bip(false); desenhar();
    setTimeout(() => { const c = document.getElementById('cv-qtd'); if (c) { c.value = ''; c.focus(); } }, 60);
    return;
  }
  const recontado = Boolean(m.recontar) || Boolean(m.jaContado && item.recontado);
  let data = null, lote = null;
  if (!semValidade) {
    data = lerData(document.getElementById('cv-data')?.value);
    lote = m.semLote ? 'SEM LOTE' : (document.getElementById('cv-lote')?.value || '').trim().toUpperCase();
    m.erro = !data ? 'Data inválida. Digite assim: 28/02/27 ou 280227.' : !lote ? 'Digite o lote ou marque que a embalagem não tem lote.' : '';
    if (m.erro) { m.aviso = ''; desenhar(); document.getElementById(!data ? 'cv-data' : 'cv-lote')?.focus(); return; }
    const d = diasAte(data);
    if (!m.aviso && d <= VALIDADE_CURTA) {
      m.aviso = d < 0 ? `Produto VENCIDO (${dataCurta(data)}). Não deveria ser recebido: separe e avise o comprador.`
        : `Validade curta: vence em ${d} ${d === 1 ? 'dia' : 'dias'}. Confira com o comprador se pode receber.`;
      bip(false); desenhar(); return;
    }
  }
  m.salvando = true;
  try {
    const p = m.pendente;
    let r = null;
    if (!item.conferido_em) r = await conferir(item, p.eanLido, p.blob, p.manual, p.divergente);
    await estado.api.conferirValidade(item.id, data, lote, semValidade);
    await estado.api.contarItem(item.id, qtd, recontado);
    Object.assign(item, { validade: data, lote, sem_validade: semValidade, qtd_contada: qtd, recontado });
    if (semValidade) { const c = codigoDoItem(item); if (c) (estado.semValidade = estado.semValidade || new Set()).add(c); }
    else estado.semValidade?.delete(codigoDoItem(item));
    ['cv-data', 'cv-lote', 'cv-qtd'].forEach((k) => delete estado.rascunho[k]);
    estado.modal = null;
    depoisDeConferir(item, r, m.depois);
  } catch (e) {
    m.salvando = false; m.erro = e.message; bip(false); desenhar();
  }
}

/** Guarda a foto e confere o produto (manual = marcou a caixinha); atualiza a lista e o resumo */
async function conferir(item, eanLido, blob, manual = false, divergente = false) {
  const foto = blob ? await estado.api.enviarFotoProduto(item.id, blob) : null;
  const r = await estado.api.conferirItem(item.id, eanLido, foto, manual, divergente);
  const lido = String(eanLido || '').replace(/\D/g, '') || null;
  Object.assign(item, { conferido_em: new Date().toISOString(), conferido_por: estado.perfil.nome, ean_lido: lido, sem_codigo: !lido, foto: foto || item.foto, manual: !lido && !foto,
    ean_divergente: Boolean(lido && (!item.ean || semZeros(item.ean) !== semZeros(lido))) });
  atualizarResumo(r);
  return r;
}

function atualizarResumo(r) {
  const resumo = (estado.conferencia = estado.conferencia || []).find((x) => x.nota_id === estado.conferindo.notaId);
  if (resumo) Object.assign(resumo, r); else estado.conferencia.push({ nota_id: estado.conferindo.notaId, ...r });
}

/** Diminui a foto escolhida (lado maior até 1280 px, JPEG) */
async function reduzir(arquivo) {
  const img = await createImageBitmap(arquivo);
  const k = Math.min(1, 1280 / Math.max(img.width, img.height)), t = document.createElement('canvas');
  t.width = Math.round(img.width * k); t.height = Math.round(img.height * k);
  t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
  return new Promise((ok, erro) => t.toBlob((b) => (b ? ok(b) : erro(new Error('Não consegui preparar a foto.'))), 'image/jpeg', 0.8));
}

/** Apaga as fotos de produto com mais de 3 meses — Fiscal/Admin, no máximo uma vez por dia */
export async function limparFotosProduto() {
  const p = estado.perfil;
  if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) return;
  const hoje = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem('duplica-limpeza') === hoje) return; } catch { /* sem storage */ }
  try {
    await estado.api.limparFotosAntigas();
    try { localStorage.setItem('duplica-limpeza', hoje); } catch { /* sem storage */ }
  } catch { /* tenta de novo outro dia */ }
}

/** Dígito verificador de código de produto (EAN-8, UPC-A, EAN-13, DUN-14) */
function eanValido(texto) {
  const c = String(texto || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(c.length)) return false;
  const corpo = c.slice(0, -1).split('').reverse();
  const soma = corpo.reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === Number(c.slice(-1));
}

/** Produto sem código na nota: abre a câmera para bipar o código dele (fica a foto e o código lido) */
async function lerCodigoDoItem(item) {
  try {
    await abrirCamera({
      titulo: `Bipe o código de barras de: ${item.descricao}`,
      dica: 'A nota não traz o código deste produto. Bipe o código de barras na embalagem; a foto fica guardada.',
      aoLer: async (texto, { foto }) => {
        if (!eanValido(texto)) return 'Esse não é um código de barras de produto. Aponte para o código da embalagem.';
        try {
          const { r, direto } = await pedirValidade(item, { eanLido: texto, blob: await foto(), manual: false, divergente: true });
          if (direto) depoisDeConferir(item, r, null);
          return true;
        } catch (e) { bip(false); return e.message; }
      },
    });
  } catch (e) { avisar(e.message, true); }
}

/** Câmera aberta bipando um produto atrás do outro */
async function bipar() {
  const c = estado.conferindo;
  if (!c?.itens) return;
  try {
    await abrirCamera({
      titulo: 'Bipe o código de barras de cada produto',
      dica: 'Um produto de cada vez. A câmera fica aberta: bipe o próximo assim que ouvir o bip.',
      aoLer: async (texto, { foto }) => {
        const lido = semZeros(texto);
        if (String(texto).replace(/\D/g, '').length === 44) return 'Esse é o código da nota. Bipe o código de barras dos produtos.';
        const iguais = c.itens.filter((i) => (i.ean && semZeros(i.ean) === lido) || (i.ean_lido && semZeros(i.ean_lido) === lido));
        if (!iguais.length) {
          if (!eanValido(texto)) return 'Esse não é um código de barras de produto.';
          // código que não está na nota: guarda a foto e pergunta qual produto é
          bip(false);
          estado.modal = { tipo: 'qual-produto', codigo: String(texto).replace(/\D/g, ''), foto: await foto() };
          desenhar();
          return true;
        }
        const item = iguais.find((i) => !i.conferido_em);
        if (!item) return `Já conferido: ${iguais[0].descricao}`;
        try {
          bip(true);
          const blob = await foto();
          setTimeout(() => pedirValidade(item, { eanLido: texto, blob }, 'camera'), 0);   // fecha a câmera e pede quantidade e validade
          return true;
        } catch (e) { bip(false); return e.message; }
      },
    });
  } catch (e) { avisar(e.message, true); }
}

/** Janela: o código bipado não está na nota — qual produto é? */
export function modalQualProdutoHtml() {
  const m = estado.modal, c = estado.conferindo;
  const pendentes = (c?.itens || []).filter((i) => !i.conferido_em);
  return `<div class="modal-fundo"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-t">
    <h2 id="m-t">Código fora da nota</h2>
    <p style="margin:0">O código <b class="num">${esc(m.codigo)}</b> não está nesta nota. A foto do código já foi tirada. Qual produto é esse?</p>
    <div class="qual-lista">${pendentes.map((i) => `<button class="bg qual-item" type="button" data-acao="conf-qual" data-id="${i.id}">
        <b>${esc(i.descricao)}</b><small>${i.ean ? `Na nota: EAN <span class="num">${esc(i.ean)}</span>` : 'Sem código na nota'}</small></button>`).join('')
      || '<p style="margin:0">Todos os produtos já foram conferidos.</p>'}</div>
    <div class="botoes"><button class="bp" type="button" data-acao="conf-extra" style="flex:1;height:46px">Não está na nota: registrar</button>
      <button class="bg" type="button" data-acao="conf-qual-nenhum" style="flex:1;height:46px">Bipei errado · voltar a bipar</button></div>
  </div></div>`;
}

registrarAcoes({
  'conf-ler-item': (el) => {
    const item = estado.conferindo?.itens?.find((x) => String(x.id) === el.dataset.id);
    if (item) lerCodigoDoItem(item);
  },
  'conf-qual': async (el) => {
    const m = estado.modal, item = estado.conferindo?.itens?.find((x) => String(x.id) === el.dataset.id);
    if (!item || !m?.foto) return;
    estado.modal = null;
    try {
      const { r, direto } = await pedirValidade(item, { eanLido: m.codigo, blob: m.foto, manual: false, divergente: true }, 'camera');
      if (direto) depoisDeConferir(item, r, 'camera');
    } catch (e) { avisar(`Não conferiu: ${e.message}`, true); desenhar(); }
  },
  'conf-qual-nenhum': () => { estado.modal = null; desenhar(); bipar(); },
  'conf-abrir': (el) => { estado.modal = null; abrirConferencia(el.dataset.id); },
  'conf-fechar': () => { estado.conferindo = null; desenhar(); },

  // caixinha: marca o produto como conferido na mão (ou desmarca)
  'conf-check': async (el) => {
    const item = estado.conferindo?.itens?.find((x) => String(x.id) === el.dataset.id);
    if (!item || el.dataset.ocupado) return;
    el.dataset.ocupado = '1';
    try {
      if (item.conferido_em) {
        const r = await estado.api.desconferirItem(item.id);
        Object.assign(item, { conferido_em: null, conferido_por: null, ean_lido: null, sem_codigo: false, manual: false, foto: null, validade: null, lote: null, sem_validade: false });
        atualizarResumo(r);
      } else if (!item.ean) {
        delete el.dataset.ocupado;
        await lerCodigoDoItem(item);       // sem código na nota: pede o código (e a foto) do produto
        return;
      } else {
        delete el.dataset.ocupado;
        const { r, direto } = await pedirValidade(item, { eanLido: null, blob: null, manual: true });
        if (direto) depoisDeConferir(item, r, null);
        return;
      }
      desenhar();
    } catch (e) { avisar(e.message, true); delete el.dataset.ocupado; }
  },

  'conf-camera': () => bipar(),

  // janela Validade e lote
  'cv-sem-lote': (el) => { if (estado.modal) { estado.modal.semLote = el.checked; estado.modal.erro = ''; desenhar(); } },
  'cv-sem-validade': () => salvarValidade(true),
  'cv-conta-un': (el) => {
    const c = document.getElementById('cv-qtd'); if (c) estado.rascunho['cv-qtd'] = c.value;
    estado.confContaUn = el.dataset.un === '1'; desenhar();
    setTimeout(() => document.getElementById('cv-qtd')?.focus(), 30);
  },
  'cv-igual': () => {
    const item = estado.conferindo?.itens?.find((x) => x.id === estado.modal?.itemId), c = document.getElementById('cv-qtd');
    if (item && c) { c.value = numBR(contaUn(item) ? Number(item.quantidade) * fatorEmbalagem(item) : item.quantidade); estado.rascunho['cv-qtd'] = c.value; (document.getElementById('cv-data') || c).focus(); }
  },
  'conf-modo': (el) => {
    try { localStorage.setItem('duplica-conf-modo', el.dataset.modo === 'cega' ? 'cega' : 'aberta'); } catch { /* sem storage: vale só agora */ }
    estado.confModo = el.dataset.modo; desenhar();
  },
  'cv-cancelar': () => { const volta = estado.modal?.depois === 'camera'; estado.modal = null; desenhar(); if (volta) bipar(); },
  // produto conferido antes da regra, sem validade: coloca agora
  'conf-validade': (el) => {
    const item = estado.conferindo?.itens?.find((x) => String(x.id) === el.dataset.id);
    if (item) pedirValidade(item, {});
  },

  // foto de um produto (sem código, ou que a câmera não lê)
  'conf-foto-item': (el) => {
    estado.confItemFoto = el.dataset.id;
    document.getElementById('conf-foto')?.click();
  },

  'conf-ver-foto': async (el) => {
    const i = estado.conferindo?.itens?.find((x) => String(x.id) === el.dataset.id);
    if (!i?.foto) return;
    estado.modal = { tipo: 'fotos-boleto', cabecalho: 'Foto do produto', titulo: `${i.descricao} · conferido por ${i.conferido_por} em ${dataHoraBR(i.conferido_em)}`, urls: null };
    desenhar();
    try {
      const url = await estado.api.urlFotoProduto(i.foto);
      if (estado.modal?.tipo === 'fotos-boleto') { estado.modal.urls = [url]; desenhar(); }
    } catch (e) { estado.modal = null; avisar(e.message, true); }
  },
});

registrarFormulario('form-conf-validade', () => salvarValidade(false));

registrarCampo('conf-foto', async (el) => {
  const arquivo = el.files?.[0], c = estado.conferindo;
  const item = c?.itens?.find((x) => String(x.id) === String(estado.confItemFoto));
  el.value = '';
  if (!arquivo || !item) return;
  try {
    const { r, direto } = await pedirValidade(item, { eanLido: null, blob: await reduzir(arquivo), manual: false });
    if (direto) depoisDeConferir(item, r, null);
  } catch (e) {
    bip(false);
    avisar(`Não conferiu: ${e.message}`, true);
  }
});

// ------------------------- fora da nota e resultado -------------------------
const unidadesExtra = ['UN', 'CX', 'FD', 'KG', 'PC', 'PCT', 'DP'];

function extrasHtml(c, podeApagar) {
  const l = c.extras || [];
  if (!l.length) return '';
  return `<div class="conf-extras"><h3>Fora da nota <span class="pill p-breve">${l.length}</span></h3>
    ${l.map((x) => `<div class="conf-extra"><div><b>${esc(x.descricao || 'Produto sem descrição')}</b>
      <small>${x.codigo ? `Código <span class="num">${esc(x.codigo)}</span> · ` : ''}<span class="num">${numBR(x.quantidade)}</span> ${esc(x.unidade || '')} · ${esc(x.criado_por || '')}</small></div>
      ${podeApagar ? `<button class="bg" type="button" data-acao="conf-extra-apagar" data-id="${x.id}">Apagar</button>` : ''}</div>`).join('')}</div>`;
}

/** Janela: produto que chegou e não está na nota */
export function modalExtraHtml() {
  const m = estado.modal;
  return `<div class="modal-fundo"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-t">
    <h2 id="m-t">Produto fora da nota</h2>
    <p style="margin:0">Código <b class="num">${esc(m.codigo || 'sem código')}</b>. A foto já foi tirada. Fica registrado para o fiscal.</p>
    <form id="form-conf-extra" class="cv-form" novalidate>
      <div class="field"><label for="cx-desc">Que produto é (opcional)</label><input class="inp" id="cx-desc" autocomplete="off" placeholder="ex.: refrigerante laranja 2L" value="${esc(m.desc || '')}"></div>
      <div class="field"><label for="cx-qtd">Quantidade que chegou</label><input class="inp num tr-qtd" id="cx-qtd" inputmode="decimal" autocomplete="off" value="${esc(m.qtd || '')}"></div>
      <div class="field"><label for="cx-un">Unidade</label><select class="inp" id="cx-un">${unidadesExtra.map((u) => `<option${(m.un || 'UN') === u ? ' selected' : ''}>${u}</option>`).join('')}</select></div>
      ${m.erro ? `<p class="erro" role="alert" style="margin:0">${esc(m.erro)}</p>` : ''}
      <button class="bp" type="submit" style="height:52px">Registrar fora da nota</button>
    </form>
    <div class="botoes"><button class="bg" type="button" data-acao="conf-qual-nenhum" style="flex:1;height:46px">Cancelar · voltar a bipar</button></div>
  </div></div>`;
}

/** Resultado da conferência cega. Gerente e fiscal veem nota x contado; o conferente vê só a situação. */
function resultadoConferenciaHtml(c, titulo) {
  const p = estado.perfil, verNumeros = p.papel === 'gerente' || p.setor === 'Fiscal';
  const un = (i) => esc((i.unidade || '').toUpperCase());
  const dif = (i) => (i.qtd_contada == null ? null : Number(i.qtd_contada) - Number(i.quantidade));
  const situ = (i) => (!i.conferido_em ? 'nao' : i.qtd_contada == null ? 'semqtd' : Math.abs(dif(i)) <= 0.0005 ? 'ok' : dif(i) < 0 ? 'falta' : 'sobra');
  const nomes = { ok: 'Confere', falta: 'Faltou', sobra: 'Sobrou', nao: 'Não contado', semqtd: 'Conferido sem quantidade' };
  const pills = { ok: 'p-visto', falta: 'p-vencido', sobra: 'p-breve', nao: 'p-esperado', semqtd: 'p-esperado' };
  const conta = (k) => c.itens.filter((i) => situ(i) === k).length;
  const ordem = { falta: 0, sobra: 1, nao: 2, semqtd: 3, ok: 4 };
  const lista = [...c.itens].sort((a, b) => ordem[situ(a)] - ordem[situ(b)] || a.n_item - b.n_item);
  const linhas = verNumeros
    ? `<table class="tr-tabela conf-res"><thead><tr><th>Produto</th><th>Nota</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>
      ${lista.map((i) => { const k = situ(i), d = dif(i); return `<tr><td>${esc(i.descricao)}<br><span class="pill ${pills[k]}">${nomes[k]}${i.recontado ? ' · recontado' : ''}</span></td>
        <td class="num">${numBR(i.quantidade)} ${un(i)}</td><td class="num">${i.qtd_contada == null ? '—' : `${numBR(i.qtd_contada)} ${un(i)}`}</td>
        <td class="num">${d == null ? (k === 'nao' ? `−${numBR(i.quantidade)}` : '—') : Math.abs(d) <= 0.0005 ? '0' : `${d > 0 ? '+' : '−'}${numBR(Math.abs(d))}`}</td></tr>`; }).join('')}
      </tbody></table>`
    : `<div class="rolagem">${lista.map((i) => { const k = situ(i); const nome = k === 'ok' ? 'Contado' : k === 'falta' || k === 'sobra' ? 'Contado · recontado' : nomes[k];
        return `<div class="conf-item${k === 'nao' ? '' : ' ok'}"><div class="conf-meio"><b>${esc(i.descricao)}</b>
          <small>${nome}${i.qtd_contada != null ? ` · <span class="num">${numBR(i.qtd_contada)}</span> ${un(i)}` : ''}</small></div></div>`; }).join('')}</div>`;
  return `<section class="secao conf">
    <div class="secao-h"><div><h2>Resultado da conferência</h2><small style="color:var(--terra)">${titulo}</small></div></div>
    <div class="tr-resumo">
      ${verNumeros ? `<div><b class="num">${conta('ok')}</b><span>conferem</span></div>
      <div><b class="num">${conta('falta') + conta('sobra')}</b><span>com diferença</span></div>` : `<div><b class="num">${c.itens.filter((i) => i.conferido_em).length}</b><span>contados</span></div>`}
      <div><b class="num">${conta('nao')}</b><span>não contados</span></div>
      <div><b class="num">${(c.extras || []).length}</b><span>fora da nota</span></div>
    </div>
    ${conta('nao') ? '<p class="conf-cega">Os produtos não contados ficam como não conferidos para o fiscal.</p>' : ''}
    ${linhas}
    ${extrasHtml(c, false)}
    <div class="tr-acoes"><button class="bp" type="button" data-acao="conf-concluir">Concluir</button>
      <button class="bg" type="button" data-acao="conf-voltar">Voltar a conferir</button></div>
  </section>`;
}

registrarFormulario('form-conf-extra', async () => {
  const m = estado.modal, c = estado.conferindo;
  if (!m || !c || m.salvando) return;
  m.desc = document.getElementById('cx-desc').value.trim();
  m.qtd = document.getElementById('cx-qtd').value.trim();
  m.un = document.getElementById('cx-un').value;
  const q = Number(m.qtd.replace(/\./g, '').replace(',', '.'));
  if (!(q > 0)) { m.erro = 'Digite a quantidade que chegou.'; desenhar(); return; }
  m.salvando = true;
  try {
    const foto = m.foto ? await estado.api.enviarFotoProduto('extra', m.foto) : null;
    const x = await estado.api.registrarExtra(c.notaId, m.codigo, m.desc, q, m.un, foto);
    (c.extras = c.extras || []).push(x);
    estado.modal = null; bip(true); desenhar();
    avisar('Registrado como fora da nota.');
    bipar();
  } catch (e) { m.salvando = false; m.erro = e.message; desenhar(); }
});

registrarAcoes({
  'conf-extra': () => { const m = estado.modal; if (!m) return; estado.modal = { tipo: 'conf-extra', codigo: m.codigo, foto: m.foto }; desenhar(); setTimeout(() => document.getElementById('cx-desc')?.focus(), 60); },
  'conf-extra-apagar': async (el) => {
    const c = estado.conferindo; if (!c) return;
    try { await estado.api.apagarExtra(isNaN(Number(el.dataset.id)) ? el.dataset.id : Number(el.dataset.id)); c.extras = (c.extras || []).filter((x) => String(x.id) !== el.dataset.id); desenhar(); }
    catch (e) { avisar(e.message, true); }
  },
  'conf-terminar': () => { if (estado.conferindo) { estado.conferindo.resultado = true; desenhar(); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
  'conf-voltar': () => { if (estado.conferindo) { estado.conferindo.resultado = false; desenhar(); } },
  // fecha a conferência e volta para a nota (boleto e "Terminar nota")
  'conf-concluir': () => {
    const notaId = estado.conferindo?.notaId;
    estado.conferindo = null;
    desenhar();
    setTimeout(() => document.getElementById('rec-banner')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  },
});
