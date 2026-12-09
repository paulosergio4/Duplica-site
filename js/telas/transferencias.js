// =====================================================================
// DUPLICA · telas/transferencias.js
// Transferências do CD (Matriz, loja 3) para as lojas, sem caderno.
//   O CD faz tudo: "Nova transferência" → escolhe a loja → bipa (câmera,
//   leitor de mão ou digitando) e digita a quantidade → "Terminar e salvar"
//   (fica salva no app; o arquivo Lista exata Loja;Item;Descricao;Quantidade,
//   para o Transfera, é baixado só quando a pessoa toca em "Baixar arquivo",
//   lançar no ERP) → depois de fazer a nota, "Nota feita" com o número.
//   Aba "Mês": todas as transferências do mês, resumo por loja e planilha.
//   O Transfera precisa do código interno do Avanço: ele vem do cadastro de
//   produtos (CSV do Avanço, subido aqui pelo Fiscal toda semana).
// Quem vê: Recebimento, Fiscal e gerente.
// =====================================================================
import { estado, filialDe } from '../nucleo/estado.js?v=5178f2f';
import { registrarAcoes, registrarFormulario, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=5178f2f';
import { desenhar } from '../nucleo/desenhar.js?v=5178f2f';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=5178f2f';
import { esc, plural, dataHoraBR } from '../util/formato.js?v=5178f2f';
import { abrirCamera, bip } from '../util/camera.js?v=5178f2f';

/** Loja de onde saem as transferências (o CD): escolhida em Empresa e filiais; sem escolha, a de menor número */
const origemLoja = () => Number(estado.empresa?.loja_cd) || Math.min(...estado.filiais.map(numeroLoja).filter(Boolean), 99);
const ehFiscal = (p) => p.papel === 'gerente' || p.setor === 'Fiscal';
const numeroLoja = (f) => Number((/loja\s*(\d+)/i.exec(f?.nome || '') || [])[1]) || null;
const lojasDestino = () => estado.filiais.filter((f) => numeroLoja(f) && numeroLoja(f) !== origemLoja())
  .sort((a, b) => numeroLoja(a) - numeroLoja(b));
const qtdBR = (q) => Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const numero = (t) => Number(String(t || '').trim().replace(/\./g, '').replace(',', '.'));
const tr = () => (estado.transf || []).find((t) => t.id === estado.trAberta);

const SITUACAO = {
  separando: ['Separando', 'p-breve'],
  enviada: ['Falta a nota', 'p-esperado'],
  gerada: ['Nota feita', 'p-visto'],
  cancelada: ['Cancelada', 'p-vencido'],
};

async function carregar() {
  estado.trCarregando = true;
  try {
    const [lista, cad] = await Promise.all([estado.api.transferencias(), estado.api.contarProdutos().catch(() => null)]);
    estado.transf = lista;
    if (cad) estado.trCadastro = cad;
  } catch (e) { avisar(e.message, true); estado.transf = estado.transf || []; }
  estado.trCarregando = false;
  desenhar();
}

export const telaTransferencias = {
  id: 'transferir',
  rotulo: () => 'Transferências',
  visivel: (p) => ehFiscal(p) || p.setor === 'Recebimento',

  render() {
    if (!estado.transf && !estado.trCarregando) setTimeout(carregar, 0);
    const corpo = estado.trEscolhendo ? escolherLoja()
      : estado.trAberta && tr() ? editor(tr())
      : abas() + (estado.trAba === 'mes' ? mes() : lista());
    return cabecalho('CD Matriz → lojas', 'Transferências') + toastHtml() + corpo;
  },
};

// ------------------------------- lista -------------------------------
function cartao(t, comSelecao) {
  const [rot, cls] = SITUACAO[t.situacao];
  const loja = filialDe(t.destino_id);
  const itens = t.itens || [];
  const semCod = itens.filter((i) => !i.item).length;
  const sel = (estado.trSel || []).includes(t.id);
  return `<div class="tr-cartao">
    ${comSelecao ? `<input type="checkbox" class="tr-check" data-acao="tr-sel" data-id="${t.id}" aria-label="Escolher transferência ${t.id}"${sel ? ' checked' : ''}>` : ''}
    <button type="button" class="tr-abrir" data-acao="tr-abrir" data-id="${t.id}">
      <b>${esc(loja?.nome || 'Loja')}</b>
      <small>${plural(itens.length, 'produto', 'produtos')} · separado por ${esc(t.criado_por || '')} · ${dataHoraBR(t.enviado_em || t.criado_em)}${t.nota_numero ? ` · NF ${esc(t.nota_numero)}` : ''}</small>
    </button>
    <span class="pill ${cls}">${rot}</span>
    ${t.situacao === 'enviada' ? `<button class="bg" type="button" data-acao="tr-baixar-id" data-id="${t.id}">Baixar arquivo</button>` : ''}
    ${t.situacao === 'separando' || t.situacao === 'enviada' ? `<button class="bg tr-excluir" type="button" data-acao="tr-excluir" data-id="${t.id}" aria-label="Excluir a transferência para ${esc(loja?.nome || 'loja')}">Excluir</button>` : ''}
    ${semCod && t.situacao !== 'gerada' && t.situacao !== 'cancelada' ? `<span class="pill p-vencido" title="Produtos sem código interno no cadastro">${semCod} sem código</span>` : ''}
  </div>`;
}

function lista() {
  const p = estado.perfil, fiscal = ehFiscal(p);
  if (!estado.transf) return `<section class="secao"><p style="padding:20px;margin:0">Carregando as transferências…</p></section>`;
  const todas = estado.transf;
  const abertas = todas.filter((t) => t.situacao === 'separando' && (fiscal || t.criado_perfil === p.id));
  const enviadas = todas.filter((t) => t.situacao === 'enviada');
  const geradas = todas.filter((t) => t.situacao === 'gerada').slice(0, 30);
  const selecionadas = (estado.trSel || []).filter((id) => enviadas.some((t) => t.id === id) || geradas.some((t) => t.id === id));

  const novo = `<button class="bp tr-nova" type="button" data-acao="tr-nova">+ Nova transferência</button>`;
  const secAbertas = `<section class="secao"><div class="secao-h"><h2>Separando agora</h2><button class="bg" type="button" data-acao="tr-atualizar">Atualizar</button></div>
    ${abertas.length ? abertas.map((t) => cartao(t, false)).join('') : vazio('Nenhuma transferência sendo separada. Toque em "Nova transferência" para começar.')}</section>`;

  const cad = estado.trCadastro;
  const acoes = `<div class="tr-acoes">
      <button class="bp" type="button" data-acao="tr-baixar"${selecionadas.length ? '' : ' disabled'}>Baixar arquivo (${selecionadas.length})</button>
      <button class="bg" type="button" data-acao="tr-gerada"${selecionadas.length ? '' : ' disabled'}>Nota feita</button>
      <button class="bg" type="button" data-acao="tr-todas">Escolher todas</button>
    </div>`;
  return `<div class="tr-col">${novo}
    ${secAbertas}
    <section class="secao"><div class="secao-h"><div><h2>${plural(enviadas.length, 'transferência falta a nota', 'transferências faltam a nota')}</h2>
      <small style="color:var(--terra)">Ficam salvas aqui. No PC do Transfera, toque em "Baixar arquivo", abra em "Lista exata" e, depois da nota, toque em "Nota feita".</small></div></div>
      ${enviadas.length ? acoes + enviadas.map((t) => cartao(t, true)).join('') : vazio('Nenhuma transferência esperando nota.')}</section>
    <section class="secao"><div class="secao-h"><h2>Notas feitas (30 dias)</h2></div>
      ${geradas.length ? geradas.map((t) => cartao(t, true)).join('') : vazio('As transferências com a nota feita ficam aqui. O mês inteiro fica na aba "Mês".')}</section>
    ${true ? `<section class="secao"><div class="secao-h"><div><h2>Cadastro de produtos</h2>
      <small style="color:var(--terra)">${cad ? `${cad.total.toLocaleString('pt-BR')} produtos${cad.atualizado ? ` · atualizado em ${dataHoraBR(cad.atualizado)}` : ''}` : '…'}</small></div>
      <label class="bg tr-arquivo">Atualizar (CSV do Avanço)<input type="file" id="tr-cadastro" accept=".csv,.txt,text/csv,text/plain" hidden multiple></label></div>
      <p style="margin:0;padding:14px 20px;font-size:13px;line-height:1.5;color:var(--terra)">É o cadastro que diz o código interno de cada código de barras, e o Transfera precisa dele. Suba toda semana o cadastro de produtos do Avanço (o CSV com Código, Descrição, Ean, Un.Compra e Ft.Conversao). Com a embalagem, a transferência ganha os botões +1 CX, +1 FD. Produto novo que ainda não está no cadastro aparece como "sem código" na transferência.</p>
      ${estado.trImportando ? `<p style="margin:0;padding:0 20px 16px;font-weight:700">${esc(estado.trImportando)}</p>` : ''}</section>` : ''}
  </div>`;
}

// ------------------------------- abas --------------------------------
function abas() {
  const a = estado.trAba === 'mes' ? 'mes' : 'hoje';
  return `<div class="tr-abas" role="tablist">
    <button type="button" role="tab" aria-selected="${a === 'hoje'}" class="${a === 'hoje' ? 'on' : ''}" data-acao="tr-aba" data-id="hoje">Transferências</button>
    <button type="button" role="tab" aria-selected="${a === 'mes'}" class="${a === 'mes' ? 'on' : ''}" data-acao="tr-aba" data-id="mes">Mês</button>
  </div>`;
}

// -------------------------------- mês --------------------------------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesAtual = () => new Date().toLocaleDateString('sv-SE').slice(0, 7);
const nomeMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} de ${a}`; };
const somarMes = (m, k) => { const [a, n] = m.split('-').map(Number); const d = new Date(a, n - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

async function carregarMes() {
  const m = estado.trMes || (estado.trMes = mesAtual());
  estado.trHist = { mes: m, lista: null };
  desenhar();
  try {
    const lista = await estado.api.transferenciasDoMes(m);
    if (estado.trHist?.mes === m) { estado.trHist.lista = lista; desenhar(); }
  } catch (e) { avisar(e.message, true); }
}

function mes() {
  const m = estado.trMes || mesAtual();
  if (estado.trHist?.mes !== m) { setTimeout(carregarMes, 0); }
  const lista = estado.trHist?.mes === m ? estado.trHist.lista : null;
  const nav = `<div class="tr-mes-nav">
      <button class="bg" type="button" data-acao="tr-mes" data-n="-1" aria-label="Mês anterior">‹</button>
      <b>${esc(nomeMes(m))}</b>
      <button class="bg" type="button" data-acao="tr-mes" data-n="1" aria-label="Próximo mês"${m >= mesAtual() ? ' disabled' : ''}>›</button>
    </div>`;
  if (!lista) return `<div class="tr-col"><section class="secao">${nav}<p style="padding:20px;margin:0">Carregando o mês…</p></section></div>`;
  const validas = lista.filter((t) => t.situacao !== 'cancelada' && t.situacao !== 'separando');
  const porLoja = new Map();
  for (const t of validas) {
    const r = porLoja.get(t.destino_id) || { n: 0, itens: 0, qtd: 0, sem: 0 };
    r.n++; r.itens += (t.itens || []).length; r.qtd += (t.itens || []).reduce((s, i) => s + Number(i.quantidade), 0);
    if (t.situacao !== 'gerada') r.sem++;
    porLoja.set(t.destino_id, r);
  }
  const lojas = [...porLoja.entries()].sort((a, b) => (numeroLoja(filialDe(a[0])) || 99) - (numeroLoja(filialDe(b[0])) || 99));
  const faltam = validas.filter((t) => t.situacao !== 'gerada').length;
  const resumo = validas.length ? `<div class="tr-resumo">
      <div><b class="num">${validas.length}</b><span>transferências</span></div>
      <div><b class="num">${validas.reduce((s, t) => s + (t.itens || []).length, 0)}</b><span>itens</span></div>
      <div><b class="num">${faltam}</b><span>sem nota</span></div>
    </div>
    <table class="tr-tabela"><thead><tr><th>Loja</th><th>Transf.</th><th>Itens</th><th>Quantidade</th></tr></thead><tbody>
      ${lojas.map(([id, r]) => `<tr><td>${esc(filialDe(id)?.nome || 'Loja')}</td><td class="num">${r.n}</td><td class="num">${r.itens}</td><td class="num">${qtdBR(r.qtd)}</td></tr>`).join('')}
    </tbody></table>` : '';
  return `<div class="tr-col">
    <section class="secao">${nav}
      ${resumo || vazio('Nenhuma transferência neste mês.')}
      ${validas.length ? `<div class="tr-acoes"><button class="bp" type="button" data-acao="tr-baixar-mes">Baixar planilha do mês</button></div>` : ''}
    </section>
    ${lista.length ? `<section class="secao"><div class="secao-h"><h2>Todas do mês</h2></div>${lista.map((t) => cartao(t, false)).join('')}</section>` : ''}
  </div>`;
}

function baixarMes() {
  const lista = estado.trHist?.lista || [];
  const cel = (v) => String(v ?? '').replace(/[;\r\n]/g, ' ');
  const linhas = [];
  for (const t of lista) {
    if (t.situacao === 'cancelada' || t.situacao === 'separando') continue;
    const loja = filialDe(t.destino_id);
    const data = new Date(t.enviado_em || t.criado_em).toLocaleDateString('pt-BR');
    for (const i of t.itens || []) {
      linhas.push([data, t.id, numeroLoja(loja) || '', cel(loja?.nome), cel(t.nota_numero), SITUACAO[t.situacao][0], cel(i.item), cel(i.codigo), cel(i.descricao), String(i.quantidade).replace('.', ','), cel(t.criado_por)].join(';'));
    }
  }
  if (!linhas.length) { avisar('Nada para baixar neste mês.', true); return; }
  salvarCsv(['Data;Transferencia;Loja;Nome da loja;NF;Situacao;Item;Codigo de barras;Descricao;Quantidade;Separado por', ...linhas], `transferencias-${estado.trMes}.csv`);
  avisar(`Planilha do mês baixada: ${plural(linhas.length, 'linha', 'linhas')}.`);
}

function salvarCsv(linhas, nome) {
  const csv = '\ufeff' + linhas.join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// --------------------------- escolher loja ---------------------------
function escolherLoja() {
  const lojas = lojasDestino();
  return `<section class="secao"><div class="secao-h"><h2>Para qual loja vai?</h2><button class="bg" type="button" data-acao="tr-voltar">Voltar</button></div>
    <div class="tr-lojas">${lojas.map((f) => `<button type="button" class="tr-loja" data-acao="tr-criar" data-id="${f.id}"><span class="num">${numeroLoja(f)}</span>${esc(f.nome.replace(/^loja\s*\d+\s*[-·]\s*/i, ''))}</button>`).join('')
      || '<p style="margin:0">Nenhuma loja cadastrada com o nome "Loja N". Ajuste em Filiais.</p>'}</div></section>`;
}

// ------------------------------ editor -------------------------------
function editor(t) {
  const loja = filialDe(t.destino_id);
  const pode = t.situacao === 'separando' || t.situacao === 'enviada';
  const itens = [...(t.itens || [])].sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
  const total = itens.reduce((s, i) => s + Number(i.quantidade), 0);
  const b = estado.trBipado;
  const [rot, cls] = SITUACAO[t.situacao];

  const passo = !pode ? '' : b ? `<form class="tr-passo bipado" id="form-tr-qtd" novalidate>
        <div class="tr-prod"><b>${esc(b.produto?.descricao || 'Produto sem cadastro')}</b>
          <small class="num">${esc(b.codigo)}${b.produto?.item ? ` · cód. ${esc(b.produto.item)}` : ' · sem código interno'}${b.produto?.unidade ? ` · ${esc(b.produto.unidade)}` : ''}${Number(b.produto?.fator) > 1 ? ` · 1 ${esc(b.produto.un_compra || 'CX')} = ${qtdBR(Number(b.produto.fator))} ${esc(b.produto.unidade || 'UN')}` : ''}</small></div>
        <div class="field"><label for="tr-qtd">Quantidade que vai</label>
          <div class="tr-stepper"><button type="button" data-acao="tr-somar" data-n="-1" aria-label="Menos um">−</button>
            <input class="inp num tr-qtd" id="tr-qtd" inputmode="decimal" autocomplete="off" placeholder="0">
            <button type="button" data-acao="tr-somar" data-n="1" aria-label="Mais um">+</button></div></div>
        <div class="tr-atalhos">${Number(b.produto?.fator) > 1 ? [1, 2, 3].map((k) => `<button type="button" class="tr-cx" data-acao="tr-somar" data-n="${k * Number(b.produto.fator)}">+${k} ${esc(b.produto.un_compra || 'CX')} <small>(${qtdBR(k * Number(b.produto.fator))})</small></button>`).join('') : ''}<button type="button" data-acao="tr-somar" data-n="6">+6</button><button type="button" data-acao="tr-somar" data-n="12">+12</button><button type="button" data-acao="tr-somar" data-n="24">+24</button></div>
        ${estado.erroForm.trQtd ? `<p class="erro" role="alert">${esc(estado.erroForm.trQtd)}</p>` : ''}
        <div class="tr-linha-botoes"><button class="bp" type="submit">Adicionar</button><button class="bg" type="button" data-acao="tr-desistir" style="height:46px">Outro produto</button></div>
      </form>`
    : `<div class="tr-passo">
        <button class="bp tr-camera" type="button" data-acao="tr-camera">Bipar com a câmera</button>
        <form id="form-tr-codigo" novalidate class="tr-codigo">
          <label for="tr-cod" class="sr">Código de barras ou código interno</label>
          <input class="inp num" id="tr-cod" inputmode="numeric" autocomplete="off" placeholder="ou digite / use o leitor e Enter">
          <button class="bg" type="submit" style="height:48px">OK</button>
        </form>
        ${estado.erroForm.trCod ? `<p class="erro" role="alert">${esc(estado.erroForm.trCod)}</p>` : ''}
      </div>`;

  const linhas = itens.map((i) => `<div class="tr-item${i.item ? '' : ' sem'}">
      <div><b>${esc(i.descricao || 'Produto sem cadastro')}</b><small class="num">${esc(i.codigo)}${i.item ? ` · cód. ${esc(i.item)}` : ' · sem código interno'}</small></div>
      <span class="num tr-q">${qtdBR(i.quantidade)}</span>
      ${pode ? `<button class="bg" type="button" data-acao="tr-mudar" data-id="${i.id}" aria-label="Mudar quantidade">Mudar</button>
        <button class="bg" type="button" data-acao="tr-tirar" data-id="${i.id}" aria-label="Tirar da transferência">Tirar</button>` : ''}
    </div>`).join('');

  const rodape = t.situacao === 'separando'
    ? `<div class="tr-rodape"><button class="bp" type="button" data-acao="tr-enviar"${itens.length ? '' : ' disabled'}>Terminar e salvar</button>
        <button class="bg tr-excluir" type="button" data-acao="tr-excluir" data-id="${t.id}">Excluir transferência</button></div>`
    : t.situacao === 'enviada'
      ? `<div class="tr-rodape"><button class="bp" type="button" data-acao="tr-gerada-uma">Nota feita</button><button class="bg" type="button" data-acao="tr-baixar-uma">Baixar arquivo</button>
          <button class="bg tr-excluir" type="button" data-acao="tr-excluir" data-id="${t.id}">Excluir</button></div>`
      : t.situacao === 'gerada'
        ? `<div class="tr-rodape"><button class="bp" type="button" data-acao="tr-wpp-uma">Mensagem WhatsApp</button><button class="bg" type="button" data-acao="tr-etq-uma">Imprimir etiquetas</button><button class="bg" type="button" data-acao="tr-baixar-uma">Baixar o arquivo</button></div>` : '';

  return `<section class="secao tr-editor"><div class="secao-h"><div><h2>Para ${esc(loja?.nome || 'loja')}</h2>
      <small style="color:var(--terra)">Nº ${t.id} · ${esc(t.criado_por || '')} · ${plural(itens.length, 'produto', 'produtos')} · ${qtdBR(total)} no total</small></div>
      <div style="display:flex;gap:8px;align-items:center"><span class="pill ${cls}">${rot}</span><button class="bg" type="button" data-acao="tr-voltar">Voltar</button></div></div>
    ${passo}
    ${itens.length ? `<div class="tr-itens">${linhas}</div>` : vazio('Nenhum produto ainda. Bipe o primeiro.')}
    ${rodape}
  </section>`;
}

// ------------------------------ ações --------------------------------
function focar(id) { setTimeout(() => document.getElementById(id)?.focus(), 30); }

async function escolherCodigo(codigo) {
  const c = String(codigo || '').replace(/\D/g, '');
  if (!c) { estado.erroForm.trCod = 'Bipe ou digite o código do produto.'; desenhar(); return; }
  if (c.length === 44) { estado.erroForm.trCod = 'Esse é o código de uma nota. Bipe o código de barras do produto.'; desenhar(); return; }
  estado.erroForm.trCod = ''; estado.erroForm.trQtd = '';
  let produto = null;
  try { produto = await estado.api.buscarProduto(c); } catch { /* sem cadastro: segue sem nome */ }
  estado.trBipado = { codigo: c, produto };
  desenhar();
  focar('tr-qtd');
}

async function recarregarAberta() {
  estado.transf = await estado.api.transferencias();
  desenhar();
}

function baixar(ids) {
  const sel = estado.transf.filter((t) => ids.includes(t.id));
  const linhas = [], semCodigo = [];
  for (const t of sel) {
    const loja = numeroLoja(filialDe(t.destino_id));
    for (const i of t.itens || []) {
      if (!i.item) { semCodigo.push(`${i.descricao || 'sem cadastro'} (${i.codigo})`); continue; }
      linhas.push([loja, i.item, String(i.descricao || '').replace(/[;\r\n]/g, ' '), String(i.quantidade).replace('.', ',')].join(';'));
    }
  }
  if (!linhas.length) { avisar('Nenhum produto com código interno: atualize o cadastro de produtos antes.', true); return 0; }
  const d = new Date();
  const lojas = [...new Set(sel.map((t) => numeroLoja(filialDe(t.destino_id))))].join('-');
  salvarCsv(['Loja;Item;Descricao;Quantidade', ...linhas],
    `transferencia-loja${lojas}-${d.toLocaleDateString('sv-SE')}-${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}.csv`);
  avisar(semCodigo.length
    ? `Planilha baixada com ${plural(linhas.length, 'produto', 'produtos')}. Ficaram de fora ${plural(semCodigo.length, 'produto sem código interno', 'produtos sem código interno')}: ${semCodigo.slice(0, 4).join(', ')}${semCodigo.length > 4 ? '…' : ''}`
    : `Arquivo gerado: ${plural(linhas.length, 'produto', 'produtos')}. Abra no Transfera em "Lista exata".`, Boolean(semCodigo.length), 9000);
  return linhas.length;
}

async function marcarGeradas(ids) {
  const nota = ids.length === 1 ? (estado.trNota || '') : '';
  const n = await estado.api.marcarTransferenciasGeradas(ids, nota || null, true);
  estado.trSel = []; estado.trAberta = null;
  await recarregarAberta();
  estado.trHist = null;
  avisar(`${plural(n, 'transferência marcada', 'transferências marcadas')} com a nota feita.`);
  abrirMensagem(ids);
}

// ------------------------- mensagem de WhatsApp -------------------------
const nomeCurto = (f) => (f?.nome || 'Loja').replace(/\s*[-·]\s*/, ' · ');
function mensagemWpp(lista) {
  const origem = nomeCurto(estado.filiais.find((f) => numeroLoja(f) === origemLoja()) || { nome: `Loja ${origemLoja()}` });
  const quando = (t) => new Date(t.gerado_em || t.enviado_em || t.criado_em);
  const dia = (d) => d.toLocaleDateString('pt-BR');
  const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (lista.length === 1) {
    const t = lista[0], d = quando(t);
    return `*Transferência* ✅\n*NF ${t.nota_numero || '—'}* · ${dia(d)} às ${hora(d)}\n${origem} ➜ ${nomeCurto(filialDe(t.destino_id))}`;
  }
  const dias = [...new Set(lista.map((t) => dia(quando(t))))];
  return `*Transferências ${dias.join(', ')}* ✅\n\n` + lista.map((t) => { const d = quando(t);
    return `*NF ${t.nota_numero || '—'}* · ${dias.length > 1 ? `${dia(d)} ` : ''}${hora(d)} · ${origem} ➜ ${nomeCurto(filialDe(t.destino_id))}`; }).join('\n');
}
function abrirMensagem(ids) {
  const lista = (estado.transf || []).filter((t) => ids.includes(t.id)).sort((a, b) => (Number(a.nota_numero) || 0) - (Number(b.nota_numero) || 0));
  if (!lista.length) return;
  estado.modal = { tipo: 'tr-wpp', texto: mensagemWpp(lista), ids: lista.map((t) => t.id) };
  desenhar();
}

// ------------------------- etiquetas (folha A4) -------------------------
// Uma folha A4 com 8 etiquetas (2 x 4) por transferência: de qual loja para qual loja,
// NF, setor, conferente (quem separou), data e hora da nota. Imprime pelo navegador.
const SETORES = ['Açougue', 'Sacolão', 'Mercearia', 'Frios e laticínios', 'Padaria', 'Bebidas', 'Limpeza', 'Higiene', 'Bazar', 'Vários'];
function setorSugerido(t) {
  const d = (t.itens || []).map((i) => String(i.descricao || '').trim().toUpperCase());
  if (!d.length) return 'Vários';
  const ac = d.filter((x) => x.startsWith('AC ')).length, sc = d.filter((x) => x.startsWith('SC ')).length;
  if (ac / d.length >= 0.6) return 'Açougue';
  if (sc / d.length >= 0.6) return 'Sacolão';
  return 'Vários';
}
// onde imprimir: folha A4 (impressora comum) ou rolo de etiqueta (Zebra), com o tamanho do rolo em mm
function prefEtq() {
  try { const v = JSON.parse(localStorage.getItem('duplica-etq') || 'null'); if (v && v.modo) return v; } catch { /* sem storage */ }
  return estado.prefEtq || { modo: 'a4', larg: 100, alt: 50, copias: 2 };
}
function salvarPrefEtq(v) { estado.prefEtq = v; try { localStorage.setItem('duplica-etq', JSON.stringify(v)); } catch { /* sem storage */ } }

function abrirEtiquetas(ids) {
  const lista = (estado.transf || []).filter((t) => ids.includes(t.id));
  if (!lista.length) return;
  estado.modal = { tipo: 'tr-etq', ids: lista.map((t) => t.id), setores: Object.fromEntries(lista.map((t) => [t.id, setorSugerido(t)])) };
  desenhar();
}
function htmlEtiquetas(lista, setores, conferente, porFolha, rolo) {
  const origem = nomeCurto(estado.filiais.find((f) => numeroLoja(f) === origemLoja()) || { nome: `Loja ${origemLoja()}` });
  const folhas = lista.map((t) => {
    const d = new Date(t.gerado_em || t.enviado_em || t.criado_em);
    const destino = filialDe(t.destino_id);
    const um = `<div class="etq">
        <div class="etq-tit">TRANSFERÊNCIA</div>
        <div class="etq-de">De: ${esc(origem)}</div>
        <div class="etq-para">PARA ${esc(numeroLoja(destino) ? `LOJA ${numeroLoja(destino)}` : (destino?.nome || 'LOJA'))}</div>
        <div class="etq-nome">${esc(destino?.nome || '')}</div>
        <div class="etq-linha"><span>NF <b>${esc(t.nota_numero || '—')}</b></span><span>Setor: <b>${esc(setores[t.id] || '')}</b></span></div>
        <div class="etq-linha"><span>Conferente: <b>${esc(conferente || t.criado_por || '')}</b></span></div>
        <div class="etq-linha"><span>${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></div>
      </div>`;
    return rolo ? um.repeat(rolo.copias) : `<div class="etq-folha">${um.repeat(porFolha)}</div>`;
  }).join('');
  if (rolo) {
    // uma etiqueta por página, do tamanho do rolo; as letras acompanham a altura da etiqueta
    const W = rolo.larg, H = rolo.alt, pq = H < 38;
    return `<style>
    @page{size:${W}mm ${H}mm;margin:0}
    #area-impressao{display:none}
    @media print{
      html,body{margin:0!important;padding:0!important;background:#fff!important}
      body>*:not(#area-impressao){display:none!important}
      #area-impressao{display:block!important;color:#000;font-family:Arial,Helvetica,sans-serif}
      .etq{box-sizing:border-box;width:${W}mm;height:${H}mm;padding:${(H * 0.05).toFixed(1)}mm ${(W * 0.04).toFixed(1)}mm;display:flex;flex-direction:column;justify-content:space-between;
        overflow:hidden;page-break-after:always;break-after:page}
      .etq:last-child{page-break-after:auto;break-after:auto}
      .etq-tit{font-size:${(H * 0.075).toFixed(1)}mm;font-weight:700;letter-spacing:.4px}
      .etq-de{font-size:${(H * 0.075).toFixed(1)}mm}
      .etq-para{font-size:${Math.min(H * 0.22, W * 0.12).toFixed(1)}mm;font-weight:800;line-height:1}
      .etq-nome{font-size:${(H * 0.07).toFixed(1)}mm}
      .etq-linha{font-size:${(H * 0.08).toFixed(1)}mm;display:flex;justify-content:space-between;gap:2mm;white-space:nowrap;overflow:hidden}
      ${pq ? '.etq-tit,.etq-nome,.etq-de{display:none}' : ''}
    }</style>${folhas}`;
  }
  return `<style>
    @page{size:A4;margin:8mm}
    #area-impressao{display:none}
    @media print{
      body>*:not(#area-impressao){display:none!important}
      #area-impressao{display:block!important;color:#000;font-family:Arial,Helvetica,sans-serif}
      .etq-folha{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:66mm;gap:4mm;page-break-after:always;break-after:page}
      .etq-folha:last-child{page-break-after:auto;break-after:auto}
      .etq{background:#fff;border:1.5px dashed #000;border-radius:3mm;padding:4mm 5mm;display:flex;flex-direction:column;gap:1.2mm;overflow:hidden}
      .etq-tit{font-size:11pt;font-weight:700;letter-spacing:.5px}
      .etq-de{font-size:11pt}
      .etq-para{font-size:30pt;font-weight:800;line-height:1.05}
      .etq-nome{font-size:11pt;margin-bottom:1mm}
      .etq-linha{font-size:12pt;display:flex;justify-content:space-between;gap:4mm}
    }</style>${folhas}`;
}
function imprimirEtiquetas(lista, setores, conferente, porFolha, rolo) {
  let area = document.getElementById('area-impressao');
  if (!area) { area = document.createElement('div'); area.id = 'area-impressao'; document.body.appendChild(area); }
  area.innerHTML = htmlEtiquetas(lista, setores, conferente, porFolha, rolo);
  setTimeout(() => window.print(), 50);
}

registrarAcoes({
  'tr-atualizar': () => executar(recarregarAberta),
  'tr-nova': () => { estado.trEscolhendo = true; desenhar(); },
  'tr-voltar': () => { estado.trEscolhendo = false; estado.trAberta = null; estado.trBipado = null; estado.erroForm.trCod = ''; desenhar(); },
  'tr-criar': (el) => executar(async () => {
    const id = await estado.api.novaTransferencia(el.dataset.id);
    estado.trEscolhendo = false; estado.trAberta = id; estado.trBipado = null;
    await recarregarAberta();
    focar('tr-cod');
  }),
  'tr-abrir': (el) => { estado.trAberta = Number(el.dataset.id); estado.trBipado = null; desenhar(); focar('tr-cod'); },
  'tr-sel': (el) => {
    const id = Number(el.dataset.id); const s = new Set(estado.trSel || []);
    if (s.has(id)) s.delete(id); else s.add(id);
    estado.trSel = [...s]; desenhar();
  },
  'tr-todas': () => { estado.trSel = estado.transf.filter((t) => t.situacao === 'enviada').map((t) => t.id); desenhar(); },
  'tr-baixar': () => baixar(estado.trSel || []),
  'tr-baixar-uma': () => baixar([estado.trAberta]),
  'tr-baixar-id': (el) => baixar([Number(el.dataset.id)]),
  'tr-wpp-uma': () => abrirMensagem([estado.trAberta]),
  'tr-etq-uma': () => abrirEtiquetas([estado.trAberta]),
  'tr-etq-modo': (el) => {
    // guarda o setor escolhido antes de redesenhar
    const m = estado.modal; if (m?.tipo === 'tr-etq') for (const id of m.ids) { const v = document.getElementById(`tr-etq-setor-${id}`)?.value; if (v) m.setores[id] = v; }
    salvarPrefEtq({ ...prefEtq(), modo: el.value }); desenhar();
  },
  'tr-etq-da-msg': () => abrirEtiquetas(estado.modal?.ids || []),
  'tr-copiar-wpp': () => {
    const t = estado.modal?.texto || '';
    (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => avisar('Mensagem copiada. É só colar no WhatsApp.'), () => avisar('Não deu para copiar: segure o texto e copie.', true));
  },
  'tr-gerada': () => executar(() => marcarGeradas(estado.trSel || [])),
  'tr-gerada-uma': () => { estado.modal = { tipo: 'tr-nota' }; desenhar(); },
  'tr-camera': () => executar(async () => {
    await abrirCamera({
      titulo: 'Bipe o código de barras do produto',
      dica: 'Depois do bip, digite a quantidade.',
      aoLer: async (texto) => {
        const c = String(texto).replace(/\D/g, '');
        if (c.length === 44) return 'Esse é o código de uma nota. Bipe o código do produto.';
        if (c.length < 7) return 'Não parece código de barras de produto. Tente de novo.';
        bip(true);
        estado.trCameraSeguida = true;
        await escolherCodigo(c);
        return true;
      },
    });
  }),
  'tr-somar': (el) => {
    const i = document.getElementById('tr-qtd'); if (!i) return;
    const atual = numero(i.value) || 0, n = Math.max(0, atual + Number(el.dataset.n));
    i.value = n ? String(n).replace('.', ',') : ''; i.focus();
  },
  'tr-desistir': () => { estado.trBipado = null; estado.trCameraSeguida = false; estado.erroForm.trQtd = ''; desenhar(); focar('tr-cod'); },
  'tr-mudar': (el) => { estado.modal = { tipo: 'tr-mudar', id: Number(el.dataset.id) }; desenhar(); focar('tr-nova-qtd'); },
  'tr-tirar': (el) => executar(async () => { await estado.api.quantidadeItemTransferencia(Number(el.dataset.id), 0); await recarregarAberta(); }),
  'tr-enviar': () => executar(async () => {
    const id = estado.trAberta;
    await estado.api.enviarTransferencia(id);
    const t = tr(); estado.trAberta = null;   // volta para a lista: fica salva em "Faltam a nota"
    await recarregarAberta();
    estado.trHist = null;
    avisar(`Transferência para ${filialDe(t?.destino_id)?.nome || 'a loja'} salva. O arquivo fica em "Faltam a nota" para baixar quando for lançar no Transfera.`, false, 7000);
  }),
  'tr-aba': (el) => { estado.trAba = el.dataset.id; estado.trSel = []; desenhar(); },
  'tr-mes': (el) => { estado.trMes = somarMes(estado.trMes || mesAtual(), Number(el.dataset.n)); desenhar(); },
  'tr-baixar-mes': () => baixarMes(),
  'tr-cancelar': () => { estado.modal = { tipo: 'tr-cancelar' }; desenhar(); },
  'tr-cancelar-sim': () => executar(async () => {
    await estado.api.cancelarTransferencia(estado.trAberta);
    estado.modal = null; estado.trAberta = null;
    await recarregarAberta();
    avisar('Transferência cancelada.');
  }),
  'tr-excluir': (el) => { estado.modal = { tipo: 'tr-excluir', id: Number(el.dataset.id) }; desenhar(); },
  'tr-excluir-sim': () => executar(async () => {
    const id = estado.modal?.id; if (!id) return;
    await estado.api.excluirTransferencia(id);
    estado.modal = null; estado.trSel = (estado.trSel || []).filter((x) => x !== id);
    if (estado.trAberta === id) estado.trAberta = null;
    await recarregarAberta();
    avisar('Transferência excluída.');
  }),
  'tr-fechar-modal': () => { estado.modal = null; desenhar(); },
});

registrarFormulario('form-tr-codigo', () => executar(() => escolherCodigo(document.getElementById('tr-cod').value)));

registrarFormulario('form-tr-qtd', () => executar(async () => {
  const q = numero(document.getElementById('tr-qtd').value);
  if (!(q > 0)) { estado.erroForm.trQtd = 'Digite a quantidade que vai (ex.: 12).'; desenhar(); focar('tr-qtd'); return; }
  if (q > 100000) { estado.erroForm.trQtd = 'Quantidade alta demais. Confira o número.'; desenhar(); focar('tr-qtd'); return; }
  const b = estado.trBipado;
  await estado.api.somarItemTransferencia(estado.trAberta, b.codigo, q);
  estado.trBipado = null; estado.erroForm.trQtd = '';
  await recarregarAberta();
  avisar(`+ ${qtdBR(q)} · ${b.produto?.descricao || b.codigo}`);
  if (estado.trCameraSeguida) setTimeout(() => document.querySelector('[data-acao="tr-camera"]')?.click(), 250);
  else focar('tr-cod');
}));

registrarFormulario('form-tr-mudar', () => executar(async () => {
  const q = numero(document.getElementById('tr-nova-qtd').value);
  if (!(q >= 0)) return;
  await estado.api.quantidadeItemTransferencia(estado.modal.id, q);
  estado.modal = null;
  await recarregarAberta();
}));

registrarFormulario('form-tr-etq', () => {
  const m = estado.modal;
  const lista = (estado.transf || []).filter((t) => m.ids.includes(t.id));
  const setores = Object.fromEntries(lista.map((t) => [t.id, document.getElementById(`tr-etq-setor-${t.id}`)?.value || m.setores[t.id]]));
  const conf = document.getElementById('tr-etq-conf').value.trim();
  const modo = document.querySelector('input[name="tr-etq-modo"]:checked')?.value || 'a4';
  const pf = prefEtq();
  if (modo === 'rolo') {
    const num = (id, def, min, max) => { const v = Number(String(document.getElementById(id)?.value || '').replace(',', '.')); return v >= min && v <= max ? v : def; };
    const rolo = { larg: num('tr-etq-larg', 100, 20, 110), alt: num('tr-etq-alt', 50, 15, 200), copias: Math.round(num('tr-etq-copias', 2, 1, 50)) };
    salvarPrefEtq({ ...pf, modo, ...rolo });
    imprimirEtiquetas(lista, setores, conf, 0, rolo);
  } else {
    const porFolha = Number(document.getElementById('tr-etq-qtd').value) || 8;
    salvarPrefEtq({ ...pf, modo: 'a4' });
    imprimirEtiquetas(lista, setores, conf, porFolha);
  }
});

registrarFormulario('form-tr-nota', () => executar(async () => {
  estado.trNota = document.getElementById('tr-nf').value.trim();
  const id = estado.trAberta; estado.modal = null;
  await marcarGeradas([id]);
  estado.trNota = '';
}));

// --------------------- cadastro de produtos (CSV) ---------------------
const tirarAcento = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lerTexto(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

/** Lê o CSV do Avanço (separador ; ) e devolve [{item, descricao, unidade, ean}] */
export function lerCadastroCsv(texto) {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ',';
  const cab = linhas[0].split(sep).map((c) => tirarAcento(c.trim()));
  const achar = (...nomes) => cab.findIndex((c) => nomes.includes(c));
  const iItem = achar('item', 'codigo', 'cod', 'codinterno', 'produto');
  const iDesc = achar('descricao', 'descr', 'nome');
  const iEan = achar('ean', 'codbarras', 'codigodebarras', 'gtin', 'barras');
  const iUn = achar('un', 'unidade', 'und');
  const iUc = achar('uncompra', 'unidadecompra', 'embalagem');
  const iFt = achar('ftconversao', 'fator', 'fatorconversao', 'qtdembalagem');
  const iMv = achar('minvalidade', 'validademinima');
  const num = (t) => { const v = Number(String(t || '').trim().replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : ''; };
  if (iItem < 0 || iDesc < 0) throw new Error(`Não achei as colunas Item e Descricao no arquivo. Cabeçalho lido: ${linhas[0].slice(0, 120)}`);
  const out = [];
  for (const l of linhas.slice(1)) {
    const c = l.split(sep);
    const item = (c[iItem] || '').trim(), descricao = (c[iDesc] || '').trim();
    if (!/\d/.test(item) || !descricao) continue;
    out.push({ item, descricao, unidade: iUn >= 0 ? (c[iUn] || '').trim() : '', ean: iEan >= 0 ? (c[iEan] || '').trim() : '',
      un_compra: iUc >= 0 ? (c[iUc] || '').trim() : '', fator: iFt >= 0 ? num(c[iFt]) : '', min_validade: iMv >= 0 ? num(c[iMv]) : '' });
  }
  return out;
}

registrarCampo('tr-cadastro', (el) => executar(async () => {
  const arquivos = [...(el.files || [])];
  el.value = '';
  if (!arquivos.length) return;
  let todas = [];
  for (const f of arquivos) todas = todas.concat(lerCadastroCsv(lerTexto(await f.arrayBuffer())));
  if (!todas.length) { avisar('Nenhum produto encontrado no arquivo.', true); return; }
  estado.trImportando = `Enviando ${todas.length.toLocaleString('pt-BR')} linhas…`; desenhar();
  try {
    const r = await estado.api.importarProdutos(todas, (feito, total) => { estado.trImportando = `Enviando… ${feito.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`; desenhar(); });
    estado.trImportando = '';
    estado.trCadastro = await estado.api.contarProdutos();
    await recarregarAberta();
    avisar(`Cadastro atualizado: ${r.produtos.toLocaleString('pt-BR')} produtos e ${r.codigos.toLocaleString('pt-BR')} códigos de barras.${r.completados ? ` ${plural(r.completados, 'produto de transferência ganhou', 'produtos de transferência ganharam')} o código interno.` : ''}`);
  } finally { estado.trImportando = ''; desenhar(); }
}));

/** Janelas desta tela (chamado pelo app ao desenhar o modal) */
export function modalTransferencia() {
  const m = estado.modal;
  if (!m || !String(m.tipo).startsWith('tr-')) return '';
  const caixa = (conteudo) => `<div class="modal-fundo" data-fechar-fundo="tr-fechar-modal"><div class="modal" role="dialog" aria-modal="true">${conteudo}</div></div>`;
  if (m.tipo === 'tr-excluir') {
    const t = (estado.transf || []).find((x) => x.id === m.id);
    const n = (t?.itens || []).length;
    return caixa(`<h2>Excluir esta transferência?</h2><p>Para ${esc(filialDe(t?.destino_id)?.nome || 'a loja')}, ${plural(n, 'produto', 'produtos')} separados${t?.criado_por ? ` por ${esc(t.criado_por)}` : ''}. Ela é apagada de vez e não aparece no histórico.</p>
    <p style="margin:0" hidden></p><div class="tr-linha-botoes"><button class="bp" type="button" data-acao="tr-excluir-sim" style="background:var(--alerta)">Excluir</button><button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Voltar</button></div>`);
  }
  if (m.tipo === 'tr-cancelar') return caixa(`<h2>Cancelar esta transferência?</h2><p>Ela fica no histórico do mês como cancelada e não entra na planilha.</p>
    <p style="margin:0" hidden></p><div class="tr-linha-botoes"><button class="bp" type="button" data-acao="tr-cancelar-sim" style="background:var(--alerta)">Cancelar transferência</button><button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Voltar</button></div>`);
  if (m.tipo === 'tr-mudar') {
    const it = (tr()?.itens || []).find((i) => i.id === m.id);
    return caixa(`<form id="form-tr-mudar" novalidate class="tr-passo" style="padding:0"><h2>${esc(it?.descricao || it?.codigo || 'Produto')}</h2>
      <div class="field"><label for="tr-nova-qtd">Quantidade certa (0 tira o produto)</label><input class="inp num tr-qtd" id="tr-nova-qtd" inputmode="decimal" value="${it ? qtdBR(it.quantidade) : ''}"></div>
      <div class="tr-linha-botoes"><button class="bp" type="submit">Salvar</button><button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Voltar</button></div></form>`);
  }
  if (m.tipo === 'tr-wpp') return caixa(`<h2>Mensagem para o WhatsApp</h2>
      <pre class="tr-wpp">${esc(m.texto)}</pre>
      <div class="tr-linha-botoes"><a class="bp" href="https://wa.me/?text=${encodeURIComponent(m.texto)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>
        <button class="bg" type="button" data-acao="tr-copiar-wpp" style="height:46px">Copiar</button>
        ${m.ids?.length ? '<button class="bg" type="button" data-acao="tr-etq-da-msg" style="height:46px">Imprimir etiquetas</button>' : ''}
        <button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Fechar</button></div>`);
  if (m.tipo === 'tr-etq') {
    const lista = (estado.transf || []).filter((t) => m.ids.includes(t.id));
    const conf = document.getElementById('tr-etq-conf')?.value ?? (lista[0]?.criado_por || estado.perfil?.nome || '');
    const pf = prefEtq();
    const linhas = lista.map((t) => `<div class="field"><label for="tr-etq-setor-${t.id}">Setor · ${esc(filialDe(t.destino_id)?.nome || 'Loja')}${t.nota_numero ? ` · NF ${esc(t.nota_numero)}` : ''}</label>
        <select class="inp" id="tr-etq-setor-${t.id}" data-tr-setor="${t.id}">${SETORES.map((s) => `<option${m.setores[t.id] === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>`).join('');
    return caixa(`<form id="form-tr-etq" novalidate class="tr-passo" style="padding:0"><h2>Etiquetas da transferência</h2>
      <p style="margin:0;font-size:14px;color:var(--terra)">De qual loja para qual loja, NF, setor, conferente, data e hora${lista.length > 1 ? `, para ${lista.length} transferências` : ''}.</p>
      ${linhas}
      <div class="field"><label for="tr-etq-conf">Conferente</label><input class="inp" id="tr-etq-conf" value="${esc(conf)}"></div>
      <fieldset class="etq-modo"><legend>Onde imprimir</legend>
        <label><input type="radio" name="tr-etq-modo" value="rolo"${pf.modo === 'rolo' ? ' checked' : ''} data-acao="tr-etq-modo"> Impressora de etiqueta (Zebra)</label>
        <label><input type="radio" name="tr-etq-modo" value="a4"${pf.modo !== 'rolo' ? ' checked' : ''} data-acao="tr-etq-modo"> Folha A4</label></fieldset>
      ${pf.modo === 'rolo' ? `<div class="etq-medidas">
          <div class="field"><label for="tr-etq-larg">Largura (mm)</label><input class="inp num" id="tr-etq-larg" inputmode="decimal" value="${pf.larg}"></div>
          <div class="field"><label for="tr-etq-alt">Altura (mm)</label><input class="inp num" id="tr-etq-alt" inputmode="decimal" value="${pf.alt}"></div>
          <div class="field"><label for="tr-etq-copias">Quantas</label><input class="inp num" id="tr-etq-copias" inputmode="numeric" value="${pf.copias}"></div></div>
        <p style="margin:0;font-size:13px;color:var(--terra)">Na janela de impressão, escolha <b>ZDesigner</b> e margens <b>Nenhuma</b>. A medida fica guardada neste computador.</p>`
      : `<div class="field"><label for="tr-etq-qtd">Etiquetas por folha</label><select class="inp" id="tr-etq-qtd">${[1, 2, 4, 6, 8].map((n) => `<option${n === 8 ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`}
      <div class="tr-linha-botoes"><button class="bp" type="submit">Imprimir</button><button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Voltar</button></div></form>`);
  }
  if (m.tipo === 'tr-nota') return caixa(`<form id="form-tr-nota" novalidate class="tr-passo" style="padding:0"><h2>Nota feita</h2>
      <div class="field"><label for="tr-nf">Número da nota (fica no histórico do mês)</label><input class="inp num" id="tr-nf" inputmode="numeric" placeholder="ex.: 1283"></div>
      <div class="tr-linha-botoes"><button class="bp" type="submit">Salvar</button><button class="bg" type="button" data-acao="tr-fechar-modal" style="height:46px">Voltar</button></div></form>`);
  return '';
}
