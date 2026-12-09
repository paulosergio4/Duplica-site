// =====================================================================
// DUPLICA · telas/recebimento.js
// Tela "Receber notas" (feita para o CELULAR, no recebimento da loja).
//   - Abrir câmera → bipa o código de barras da DANFE (chave de 44 números)
//   - ou digita/bipa a chave com leitor USB no campo
// A nota fica como "Chegou", recebida por quem bipou, e o sistema pergunta
// "Tem boleto?": se sim, abre a câmera para a foto do boleto, que fica
// anexada, e os boletos da nota viram "Chegou". O Fiscal é avisado na hora.
// Fiscal/Admin veem TODAS as notas (XML) desde empresas.recebimento_desde,
// "Não chegou" / "Chegou", e podem marcar na tela que chegou.
// =====================================================================
import { estado, notaDe, filialDe } from '../nucleo/estado.js?v=fe25589';
import { registrarAcoes, registrarFormulario, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=fe25589';
import { desenhar, recarregar } from '../nucleo/desenhar.js?v=fe25589';
import { cabecalho, toastHtml, vazio, docNota, pillEtapa } from '../componentes/comuns.js?v=fe25589';
import { esc, plural, brl, dataBR, dataHoraBR } from '../util/formato.js?v=fe25589';
import { chaveValida, chaveFormatada, numeroDaChave } from '../util/chave.js?v=fe25589';
import { abrirCamera, bip } from '../util/camera.js?v=fe25589';
import { lerBoleto } from '../util/boleto.js?v=fe25589';
import { conferenciaHtml, seloConferencia, resumoDaNota, abrirConferencia } from './conferencia.js?v=fe25589';

/** Recebimento (o primeiro, não repetido) de cada nota */
function recebimentoDaNota(notaId) {
  let achado = null;
  for (const r of estado.recebimentos || []) if (r.nota_id === notaId && r.situacao !== 'pendente' && (!achado || r.feito_em < achado.feito_em)) achado = r;
  return achado;
}

export const telaRecebimento = {
  id: 'receber',
  rotulo: () => (estado.perfil?.setor === 'Recebimento' ? 'Receber notas' : 'Recebimento de mercadoria'),
  visivel: (p) => p.setor === 'Recebimento' || p.setor === 'Fiscal' || p.papel === 'gerente',

  render() {
    const u = estado.ultimoRecebimento;
    const conferente = estado.perfil.setor === 'Recebimento';
    const topo = cabecalho(conferente ? 'Recebimento' : 'Estoque', conferente ? 'Receber notas' : 'Recebimento de mercadoria') + toastHtml()
      + `<section class="secao receber">
          <button class="bp receber-bipar" type="button" data-acao="receber-camera">${iconeCamera()}Bipar nota com a câmera</button>
          <form id="form-chave" class="receber-manual" novalidate>
            <label for="rc-chave">Ou digite a chave (44 números) / use o leitor USB</label>
            <div style="display:flex;gap:8px"><input class="inp num" id="rc-chave" inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 ..." style="flex:1;min-width:0"><button class="bg" type="submit" style="height:48px">OK</button></div>
          </form>
          ${u && !u.noTicket && !estado.conferindo ? resultadoHtml(u) : ''}
        </section>`;
    return topo + (estado.conferindo ? conferenciaHtml() : conferente ? listaConferente() : listaNotas());
  },
};

/** Conferente: só o que ele mesmo recebeu hoje */
function listaConferente() {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const minhas = (estado.recebimentos || []).filter((r) => r.perfil_id === estado.perfil.id && new Date(r.feito_em) >= hoje);
  const fin = estado.recFiltro === 'finalizadas';
  const lista = minhas.filter((r) => Boolean(r.finalizado_em) === fin || ehAtivo(null, r));
  const abertas = minhas.filter((r) => !r.finalizado_em).length;
  const chip = (id, txt, q) => `<button type="button" aria-pressed="${fin === (id === 'finalizadas')}" data-acao="rec-filtro" data-id="${id}">${txt} <span class="num">${q}</span></button>`;
  return `<section class="secao"><div class="secao-h"><h2>Você recebeu hoje</h2><span class="pill p-breve num">${plural(minhas.length, 'nota', 'notas')}</span></div>
    <div style="padding:14px 20px;border-bottom:1px solid var(--linha)"><div class="chips">${chip('abertas', 'Em andamento', abertas)}${chip('finalizadas', 'Finalizadas', minhas.length - abertas)}</div></div>
    ${lista.length ? `<div class="rec-tickets">${lista.map((r) => linhaNota(r.nota_id ? notaDe(r.nota_id) : null, r)).join('')}</div>`
      : vazio(fin ? 'Nenhuma nota finalizada hoje.' : minhas.length ? 'Tudo terminado por hoje.' : 'Nenhuma nota recebida hoje.')}</section>`;
}

/** Fiscal e Admin: todas as notas (XML) desde empresas.recebimento_desde, chegou ou não */
function listaNotas() {
  const desde = estado.empresa?.recebimento_desde || '0000';
  const busca = estado.recBusca.trim().toLowerCase();
  const itens = estado.notas.filter((n) => n.chave && (n.emissao >= desde || recebimentoDaNota(n.id)))
    .map((n) => ({ n, r: recebimentoDaNota(n.id) }));
  // notas bipadas que ainda não têm XML
  for (const r of estado.recebimentos || []) if (r.situacao === 'pendente') itens.push({ n: null, r });
  const total = itens.length, chegaram = itens.filter((i) => i.r).length, finalizadas = itens.filter((i) => i.r?.finalizado_em).length;
  const situacao = (i) => (!i.r ? 'falta' : i.r.finalizado_em ? 'finalizadas' : 'chegou');
  const lista = itens
    .filter((i) => estado.recFiltro === 'todas' || estado.recFiltro === situacao(i) || ehAtivo(i.n, i.r))
    .filter((i) => !busca || `${i.n?.fornecedor || ''} ${i.n?.numero || numeroDaChave(i.r.chave)} ${i.r?.nome || ''}`.toLowerCase().includes(busca))
    .sort((a, b) => (chegouParaOrdem(a) - chegouParaOrdem(b)) || (dataParaOrdem(b) > dataParaOrdem(a) ? 1 : -1));
  const chip = (id, txt, q) => `<button type="button" aria-pressed="${estado.recFiltro === id}" data-acao="rec-filtro" data-id="${id}">${txt} <span class="num">${q}</span></button>`;
  return `<section class="secao"><div class="secao-h"><h2>Notas desde ${dataBR(desde)}</h2><span class="pill p-breve num">${plural(total - chegaram, 'não chegou', 'não chegaram')}</span></div>
    <div style="padding:14px 20px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--linha)">
      <div class="chips">${chip('falta', 'Não chegaram', total - chegaram)}${chip('chegou', 'Chegaram', chegaram - finalizadas)}${chip('finalizadas', 'Finalizadas', finalizadas)}${chip('todas', 'Todas', total)}</div>
      <input class="inp" id="rec-busca" placeholder="Buscar fornecedor, nota ou quem recebeu" value="${esc(estado.recBusca)}" style="flex:1 1 240px;min-width:0;height:40px"></div>
    ${lista.length ? `<div class="rec-tickets">${lista.map((i) => linhaNota(i.n, i.r)).join('')}</div>`
      : vazio(estado.recFiltro === 'falta' ? 'Nenhuma nota esperando: todas chegaram.' : estado.recFiltro === 'chegou' ? 'Nenhuma nota em andamento: as que chegaram já foram terminadas.' : 'Nenhuma nota aqui.')}</section>`;
}

const iconeCamera = () => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

/** Cartão com o resultado da última leitura e a pergunta "Tem boleto?" */
function resultadoHtml(r) {
  const cor = { casada: 'var(--musgo)', ja: 'var(--ocre-txt)', pendente: 'var(--terra)', repetida: 'var(--ocre-txt)', erro: 'var(--alerta)' }[r.situacao];
  const quem = r.recebido_por ? ` por ${esc(r.recebido_por)} em ${dataHoraBR(r.recebido_em)}` : '';
  const titulo = {
    casada: 'Nota recebida',
    ja: `Essa nota já tinha sido recebida${quem}`,
    pendente: 'Nota guardada: ainda não entrou no sistema',
    repetida: `Essa nota já foi bipada${quem} e está aguardando o XML`,
    erro: 'Não deu certo',
  }[r.situacao];
  const corpo = r.situacao === 'erro' ? esc(r.erro)
    : r.fornecedor ? `${esc(r.fornecedor)} · NF ${esc(r.numero)} · ${esc(r.filial || '')}`
    : `NF ${esc(numeroDaChave(r.chave))} · chave ${esc(chaveFormatada(r.chave))}<br>Quando o XML chegar, ela é ligada a este recebimento.`;
  let boleto = '';
  if (r.recebimento_id && r.situacao !== 'erro') {
    const fotos = r.fotos || 0;
    if (r.enviando) boleto = '<div class="tem-boleto"><b>Enviando a foto…</b></div>';
    else if (r.tem_boleto === true && r.pedirCodigo && !r.codigoLido) boleto = `<div class="tem-boleto"><b style="color:var(--musgo)">Boleto anexado${fotos ? ` (${plural(fotos, 'foto', 'fotos')})` : ''}</b>
        <small>Esse boleto não estava no sistema: já foi criado na aba Fiscal com o valor da nota.
          Bipe o código de barras do boleto para preencher o valor e o vencimento certos.</small>
        <div class="tem-boleto-b"><button class="bp" type="button" data-acao="rec-codigo-boleto">Bipar código do boleto</button><button class="bg" type="button" data-acao="rec-concluir">Agora não</button></div>
        ${r.erroCodigo ? `<small style="color:var(--alerta)">${esc(r.erroCodigo)}</small>` : ''}</div>`;
    else if (r.tem_boleto === true) boleto = `<div class="tem-boleto"><b style="color:var(--musgo)">Boleto anexado${fotos ? ` (${plural(fotos, 'foto', 'fotos')})` : ''}${r.marcados ? ` · ${plural(r.marcados, 'boleto marcado', 'boletos marcados')} como "Chegou"` : ''}</b>
        ${r.codigoLido ? `<small>${r.criado ? 'Boleto criado na aba Fiscal' : 'Boleto guardado'}: <b class="num">${brl(r.codigoLido.valor)}</b>${r.codigoLido.vencimento ? `, vence <b class="num">${dataBR(r.codigoLido.vencimento)}</b>` : ''}.</small>` : r.criado ? '<small>Esse boleto não estava no sistema: foi criado na aba Fiscal com o valor da nota (confira o vencimento lá).</small>' : ''}
        <div class="tem-boleto-b">${botaoFoto('Tirar mais uma foto', 'bg')}<button class="bg" type="button" data-acao="rec-concluir">Fechar</button></div></div>`;
    else if (r.tem_boleto === false) boleto = '<div class="tem-boleto"><b>Sem boleto junto com a nota.</b></div>';
    else boleto = `<div class="tem-boleto"><b>Tem boleto junto com a nota?</b>
        <div class="tem-boleto-b">${botaoFoto('Sim, tirar foto', 'bp')}<button class="bg" type="button" data-acao="rec-sem-boleto">Não tem</button></div>
        ${r.erroFoto ? `<small style="color:var(--alerta)">${esc(r.erroFoto)}</small>` : ''}</div>`;
  }
  let produtos = '';
  const recP = r.recebimento_id ? (estado.recebimentos || []).find((x) => x.id === r.recebimento_id) : null;
  if (recP?.sem_conferencia_em && r.situacao !== 'erro') {
    produtos = `<div class="tem-boleto"><b>Recebida sem conferência</b><small>Marcado por ${esc(recP.sem_conferencia_por || '')}. A nota não entra em “Notas para conferir”.</small>
      <div class="tem-boleto-b"><button class="bg" type="button" data-acao="rec-com-conf" data-id="${recP.id}">Conferir mesmo assim</button></div></div>`;
  } else if (r.nota_id && r.situacao !== 'erro' && !(estado.conferindo?.notaId === r.nota_id)) {
    const rs = resumoDaNota(r.nota_id);
    produtos = `<div class="tem-boleto"><b>Conferência de produtos${rs ? ` · <span class="num">${rs.conferidos} de ${rs.total}</span>` : ''}</b>
      <div class="tem-boleto-b"><button class="${rs && rs.conferidos >= rs.total ? 'bg' : 'bp'}" type="button" data-acao="conf-abrir" data-id="${r.nota_id}">${rs && rs.conferidos >= rs.total ? 'Ver conferência' : 'Conferir produtos'}</button>${r.recebimento_id && !(rs && rs.conferidos >= rs.total) ? `<button class="bg" type="button" data-acao="rec-sem-conf" data-id="${r.recebimento_id}">Receber sem conferência</button>` : ''}</div></div>`;
  }
  const rec = r.recebimento_id ? (estado.recebimentos || []).find((x) => x.id === r.recebimento_id) : null;
  const terminar = r.recebimento_id && r.situacao !== 'erro' && !r.enviando
    ? (rec?.finalizado_em
      ? `<div class="tem-boleto"><b style="color:var(--musgo)">Nota finalizada por ${esc(rec.finalizado_por || '')}</b><div class="tem-boleto-b"><button class="bg" type="button" data-acao="rec-concluir">Fechar</button></div></div>`
      : `<div class="tem-boleto"><div class="tem-boleto-b"><button class="bp" type="button" data-acao="rec-terminar" data-id="${r.recebimento_id}">Terminar nota</button></div>
          <small>A nota sai de “Chegaram” e vai para “Finalizadas”.</small></div>`)
    : '';
  return `<div class="receber-resultado" style="border-color:${cor}" role="status"><b style="color:${cor}">${titulo}</b><small>${corpo}</small>${boleto}${produtos}${terminar}</div>`;
}

/** Botão que abre a câmera do celular para a foto (no computador, abre a escolha de arquivo) */
const botaoFoto = (texto, classe) => `<label class="${classe} botao-foto">${iconeCamera()}${texto}<input type="file" id="rec-foto" accept="image/*" capture="environment" hidden></label>`;

/** A nota cujo cartão (boleto, conferência, terminar) está aberto dentro do próprio ticket */
function ehAtivo(n, r) {
  const u = estado.ultimoRecebimento;
  if (!u?.noTicket) return false;
  return Boolean((r && u.recebimento_id != null && String(u.recebimento_id) === String(r.id)) || (n && u.nota_id && u.nota_id === n.id));
}

// A nota marcada agora na lista continua no mesmo lugar (não pula para o fim junto com as que chegaram)
const congelada = (i) => ehAtivo(i.n, i.r) && estado.ultimoRecebimento?.eraFalta;
const chegouParaOrdem = (i) => (congelada(i) ? 0 : Number(Boolean(i.r)));
const dataParaOrdem = (i) => (congelada(i) ? i.n?.emissao || '' : i.r?.feito_em || i.n?.emissao || '');

function linhaNota(n, r) {
  const f = n ? filialDe(n.filial_id) : null;
  const temBoletoNoSistema = n && estado.boletos.some((b) => b.nota_id === n.id);
  const chegou = !r ? '<span class="pill p-esperado">Não chegou</span>'
    : r.situacao === 'pendente' ? '<span class="pill p-breve">Recebida · aguardando XML</span>'
    : r.finalizado_em ? '<span class="pill p-pago">Finalizada</span>'
    : '<span class="pill p-visto">Chegou</span>';
  const boleto = !r ? '' : r.tem_boleto === true ? '<span class="pill p-chegou">Com boleto</span>'
    : r.tem_boleto === false ? '<span class="pill p-esperado">Sem boleto</span>'
    : `<span class="pill p-breve">${temBoletoNoSistema ? 'Boleto: não informado' : 'Boleto: não informado'}</span>`;
  const acoes = [
    n ? `<button class="bg" type="button" data-acao="rec-ver-nota" data-id="${n.id}">Ver nota</button>` : '',
    !r && n ? `<button class="bp" type="button" data-acao="rec-marcar" data-id="${n.id}">Receber nota</button>` : '',
    !r && n ? `<button class="bg" type="button" data-acao="rec-marcar-sem" data-id="${n.id}">Receber sem conferência</button>` : '',
    r?.fotos?.length ? `<button class="bg" type="button" data-acao="rec-ver-fotos" data-id="${r.id}">Ver ${plural(r.fotos.length, 'foto', 'fotos')} do boleto</button>` : '',
    r && (r.tem_boleto !== true || (n && !temBoletoNoSistema)) && estado.perfil.setor !== 'Recebimento' ? `<button class="bg" type="button" data-acao="rec-anexar" data-id="${r.id}">Anexar boleto</button>` : '',
    r && n && resumoDaNota(n.id) ? `<button class="bg" type="button" data-acao="conf-abrir" data-id="${n.id}">Conferência</button>` : '',
    r && n && !r.finalizado_em && !r.sem_conferencia_em && resumoDaNota(n.id) && resumoDaNota(n.id).conferidos < resumoDaNota(n.id).total ? `<button class="bg" type="button" data-acao="rec-sem-conf" data-id="${r.id}">Sem conferência</button>` : '',
    r && !r.finalizado_em ? `<button class="bp" type="button" data-acao="rec-terminar" data-id="${r.id}">Terminar nota</button>` : '',
    r?.finalizado_em ? `<button class="bg" type="button" data-acao="rec-reabrir" data-id="${r.id}">Reabrir</button>` : '',
  ].join('');
  // colunas fixas (sempre as mesmas, mesmo vazias) para tudo ficar alinhado de um ticket para o outro
  return `<div class="linha rec-ticket ${!r ? 'falta' : r.situacao === 'pendente' ? 'aguarda' : 'chegou'}">
    <div class="kv rec-forn"><b style="color:var(--petroleo)">${n ? esc(n.fornecedor) : 'Nota ainda sem XML'}</b>
      <small>${n ? `${docNota(n)} · ${esc(f?.nome || '')}` : `NF ${esc(numeroDaChave(r.chave))}`}</small></div>
    <div class="kv rec-col">${n ? `<small>Emissão</small><b class="num">${dataBR(n.emissao)}</b>` : ''}</div>
    <div class="kv rec-col">${n ? `<small>Valor da nota</small><b class="num">${brl(n.valor)}</b>` : ''}</div>
    <div class="kv rec-col rec-quem">${r ? `<small>${r.manual ? 'Marcado por' : 'Recebido por'}</small><b>${esc(r.nome)}</b><small class="num">${dataHoraBR(r.feito_em)}</small>${r.finalizado_em ? `<small>Finalizada por ${esc(r.finalizado_por || '')}</small>` : ''}` : ''}</div>
    <div class="rec-selos">${chegou}${boleto}${r?.sem_conferencia_em ? '<span class="pill p-breve">Sem conferência</span>' : n && r ? seloConferencia(n.id) : ''}</div>
    <div class="acoes rec-acoes">${ehAtivo(n, r) && n ? `<button class="bg" type="button" data-acao="rec-ver-nota" data-id="${n.id}">Ver nota</button>` : acoes}</div>
    ${ehAtivo(n, r) ? `<div class="rec-banner" id="rec-banner">${resultadoHtml(estado.ultimoRecebimento)}</div>` : ''}</div>`;
}

/** Janela "Ver nota": tudo da nota (dados, boletos, produtos) e os mesmos botões do ticket */
export function modalVerNotaHtml() {
  const m = estado.modal, n = notaDe(m.notaId);
  if (!n) return '';
  const f = filialDe(n.filial_id), r = recebimentoDaNota(n.id);
  const boletos = estado.boletos.filter((b) => b.nota_id === n.id).sort((a, b) => (a.parcela || 0) - (b.parcela || 0));
  const campo = (rot, val) => `<div class="kv"><small>${rot}</small><b>${val}</b></div>`;
  const numBR = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  // conferência cega: quem confere (Recebimento) não vê a quantidade da nota
  const cego = estado.perfil.setor === 'Recebimento' && estado.perfil.papel !== 'gerente';
  const itens = m.itens === null ? '<p class="nota-vazio">Carregando os produtos…</p>'
    : !m.itens.length ? '<p class="nota-vazio">Os produtos desta nota ainda não chegaram pelo importador.</p>'
    : `<div class="nota-itens">${m.itens.map((i) => `<div class="nota-item${i.conferido_em ? ' ok' : ''}">
        <div><b>${esc(i.descricao)}</b><small>${i.ean ? `EAN <span class="num">${esc(i.ean)}</span>` : 'Sem código de barras'}${i.conferido_em ? ` · conferido por ${esc(i.conferido_por || '')}` : ''}</small></div>
        <span class="num">${cego ? (i.qtd_contada != null ? `contado ${numBR(i.qtd_contada)} ${esc(i.unidade || '')}` : '') : i.quantidade != null ? `${numBR(i.quantidade)} ${esc(i.unidade || '')}${i.qtd_contada != null ? `<br><small${Math.abs(i.qtd_contada - i.quantidade) > 0.0005 ? ' style="color:var(--perigo,#b42318)"' : ''}>contado ${numBR(i.qtd_contada)}${i.recontado ? ' · recontado' : ''}</small>` : ''}` : ''}</span>
        <span class="num">${i.valor != null ? brl(i.valor) : ''}</span></div>`).join('')}</div>`;
  const botoes = [
    !r ? `<button class="bp" type="button" data-acao="rec-marcar" data-id="${n.id}">Receber nota</button>` : '',
    !r ? `<button class="bg" type="button" data-acao="rec-marcar-sem" data-id="${n.id}">Receber sem conferência</button>` : '',
    r?.fotos?.length ? `<button class="bg" type="button" data-acao="rec-ver-fotos" data-id="${r.id}">Ver ${plural(r.fotos.length, 'foto', 'fotos')} do boleto</button>` : '',
    r && (r.tem_boleto !== true || !boletos.length) && estado.perfil.setor !== 'Recebimento' ? `<button class="bg" type="button" data-acao="rec-anexar" data-id="${r.id}">Anexar boleto</button>` : '',
    r && m.itens?.length ? `<button class="bg" type="button" data-acao="conf-abrir" data-id="${n.id}">Conferência</button>` : '',
  ].join('');
  return `<div class="modal-fundo" data-fechar-fundo="fechar-modal"><div class="modal modal-nota" role="dialog" aria-modal="true" aria-labelledby="m-t">
    <div class="nota-topo"><div><h2 id="m-t">${esc(n.fornecedor)}</h2><small>${docNota(n)} · ${esc(f?.nome || '')}</small></div>
      <button class="bg" type="button" data-acao="fechar-modal">Fechar</button></div>
    <div class="nota-campos">
      ${campo('Emissão', `<span class="num">${dataBR(n.emissao)}</span>`)}
      ${campo('Valor da nota', `<span class="num">${brl(n.valor)}</span>`)}
      ${campo('CNPJ do fornecedor', `<span class="num">${esc(cnpjFormatado(n.fornecedor_cnpj))}</span>`)}
      ${campo('Situação', !r ? 'Não chegou' : `${r.situacao === 'pendente' ? 'Recebida · aguardando XML' : 'Chegou'}${r.sem_conferencia_em ? ' sem conferência' : ''} · ${esc(r.nome)} · <span class="num">${dataHoraBR(r.feito_em)}</span>`)}
    </div>
    ${n.chave ? `<div class="kv"><small>Chave de acesso</small><b class="num nota-chave">${esc(chaveFormatada(n.chave))}</b></div>` : ''}
    <h3 class="nota-sub">Boletos</h3>
    ${boletos.length ? `<div class="nota-boletos">${boletos.map((b) => `<div class="nota-boleto"><span class="num">${b.parcela ? `${b.parcela}ª` : '—'}</span>
        <span class="num">${b.vencimento ? dataBR(b.vencimento) : 'sem vencimento'}</span><b class="num">${brl(b.valor)}</b>${pillEtapa(b)}</div>`).join('')}</div>`
      : '<p class="nota-vazio">Esta nota não tem boleto.</p>'}
    <h3 class="nota-sub">Produtos${m.itens?.length ? ` <span class="num">(${m.itens.length})</span>` : ''}</h3>
    ${itens}
    ${botoes ? `<div class="botoes nota-botoes">${botoes}</div>` : ''}
  </div></div>`;
}

const cnpjFormatado = (c) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d; };

/** Janela com as fotos do boleto */
export function modalFotosBoletoHtml() {
  const m = estado.modal;
  return `<div class="modal-fundo" data-fechar-fundo="fechar-modal"><div class="modal modal-largo" role="dialog" aria-modal="true" aria-labelledby="m-t">
    <h2 id="m-t">${esc(m.cabecalho || 'Foto do boleto')}</h2>
    ${m.titulo ? `<p class="dica-campo" style="margin:0;font-size:13px">${esc(m.titulo)}</p>` : ''}
    ${m.urls ? m.urls.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="${esc(m.cabecalho || 'Foto do boleto')}" style="width:100%;border-radius:12px;display:block"></a>`).join('') : '<p style="margin:0">Carregando…</p>'}
    <div class="botoes"><button class="bg" type="button" data-acao="fechar-modal" style="height:46px;flex:1">Fechar</button></div>
  </div></div>`;
}

/** Abre a janela das fotos de um recebimento */
export async function verFotosBoleto(recebimentoId) {
  const r = (estado.recebimentos || []).find((x) => String(x.id) === String(recebimentoId));
  if (!r?.fotos?.length) return;
  const n = r.nota_id ? notaDe(r.nota_id) : null;
  estado.modal = { tipo: 'fotos-boleto', titulo: `${n ? `${n.fornecedor} · NF ${n.numero} · ` : ''}recebido por ${r.nome} em ${dataHoraBR(r.feito_em)}`, urls: null };
  desenhar();
  try {
    const urls = await Promise.all(r.fotos.map((c) => estado.api.urlFotoBoleto(c)));
    if (estado.modal?.tipo === 'fotos-boleto') { estado.modal.urls = urls; desenhar(); }
  } catch (e) { estado.modal = null; avisar(e.message, true); }
}

/** Fotos de boleto ligadas a uma nota (para os Detalhes do boleto) */
export function fotosDaNotaHtml(notaId) {
  const r = (estado.recebimentos || []).find((x) => x.nota_id === notaId && x.fotos?.length);
  return r ? `<button class="bg" type="button" data-acao="rec-ver-fotos" data-id="${r.id}" style="align-self:flex-start">Ver foto do boleto (tirada por ${esc(r.nome)})</button>` : '';
}

/** Diminui a foto (lado maior até 1600 px, JPEG) antes de enviar */
async function reduzirFoto(arquivo) {
  const img = await createImageBitmap(arquivo).catch(() => null);
  if (!img) throw new Error('Não consegui abrir a foto. Tente de novo.');
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(img.width * k); tela.height = Math.round(img.height * k);
  tela.getContext('2d').drawImage(img, 0, 0, tela.width, tela.height);
  return new Promise((ok, erro) => tela.toBlob((b) => (b ? ok(b) : erro(new Error('Não consegui preparar a foto.'))), 'image/jpeg', 0.82));
}

/** Manda a chave para o banco e mostra o resultado */
export async function receber(texto, manual = false, extra = null) {
  const chave = String(texto).replace(/\D/g, '');
  if (!chaveValida(chave)) {
    bip(false);
    estado.ultimoRecebimento = { situacao: 'erro', erro: chave.length === 44 ? 'O código não confere. Bipe de novo.' : `Li ${chave.length} números; a chave da nota tem 44. Bipe o código de barras grande da DANFE.` };
    desenhar();
    return false;
  }
  try {
    const r = await estado.api.receberNota(chave, manual);
    estado.conferindo = null;
    bip(r.situacao === 'casada' || r.situacao === 'pendente');
    estado.ultimoRecebimento = { ...r, chave, ...(extra && r.situacao !== 'erro' ? extra : {}) };
    await recarregar();
    // nota recebida agora: já abre a conferência cega dos produtos
    const u = estado.ultimoRecebimento;
    if (u.situacao === 'casada' && u.nota_id && extra?.semConf && u.recebimento_id) {
      await estado.api.recebimentoSemConferencia(u.recebimento_id, true);
      await recarregar();
    } else if (u.situacao === 'casada' && u.nota_id) { await abrirConferencia(u.nota_id); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  } catch (e) {
    bip(false);
    estado.ultimoRecebimento = { situacao: 'erro', erro: e.message };
    desenhar();
  }
  return true;
}

/** Rola só o necessário para o cartão aberto dentro do ticket ficar visível */
function mostrarBanner() {
  requestAnimationFrame(() => document.getElementById('rec-banner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
}

registrarFormulario('form-chave', async () => {
  const campo = document.getElementById('rc-chave');
  const ok = await receber(campo.value);
  if (ok) { const c = document.getElementById('rc-chave'); if (c) { c.value = ''; c.focus(); } }
});

registrarCampo('rec-busca', (el) => { estado.recBusca = el.value; desenhar(); });

// Escolheu/tirou a foto do boleto
registrarCampo('rec-foto', async (el) => {
  const arquivo = el.files?.[0], u = estado.ultimoRecebimento;
  if (!arquivo || !u?.recebimento_id) return;
  u.enviando = true; u.erroFoto = ''; desenhar();
  try {
    const foto = await reduzirFoto(arquivo);
    const caminho = await estado.api.enviarFotoBoleto(u.recebimento_id, foto);
    const r = await estado.api.recebimentoBoleto(u.recebimento_id, true, [caminho]);
    Object.assign(u, { enviando: false, tem_boleto: true, fotos: (u.fotos || 0) + 1, marcados: (u.marcados || 0) + (r?.marcados || 0),
      criado: u.criado || r?.criado, pedirCodigo: u.pedirCodigo || Boolean(r?.criado) });
    bip(true);
    await recarregar();
  } catch (e) {
    Object.assign(u, { enviando: false, erroFoto: `A foto não foi enviada: ${e.message}` });
    bip(false);
    desenhar();
  }
});

registrarAcoes({
  'rec-filtro': (el) => { estado.recFiltro = el.dataset.id; desenhar(); },
  'rec-sem-boleto': () => executar(async () => {
    const u = estado.ultimoRecebimento;
    await estado.api.recebimentoBoleto(u.recebimento_id, false);
    u.tem_boleto = false;
    await recarregar();
  }),
  'rec-concluir': () => { estado.ultimoRecebimento = null; desenhar(); },
  // Terminar nota: sai de "Chegaram" e vai para "Finalizadas"
  'rec-terminar': (el) => executar(async () => {
    const r = (estado.recebimentos || []).find((x) => String(x.id) === el.dataset.id);
    if (!r) return;
    const rs = r.nota_id ? resumoDaNota(r.nota_id) : null;
    if (rs && rs.conferidos < rs.total && !r.sem_conferencia_em && !window.confirm(`Faltam ${rs.total - rs.conferidos} de ${rs.total} produtos para conferir. Terminar a nota mesmo assim?`)) return;
    await estado.api.terminarRecebimento(r.id, true);
    if (String(estado.ultimoRecebimento?.recebimento_id) === el.dataset.id) estado.ultimoRecebimento = null;
    estado.conferindo = null;
    await recarregar();
    avisar('Nota terminada: foi para “Finalizadas”.');
  }),
  'rec-reabrir': (el) => executar(async () => {
    await estado.api.terminarRecebimento(Number(el.dataset.id) || el.dataset.id, false);
    await recarregar();
    avisar('Nota reaberta: voltou para “Chegaram”.');
  }),
  // boleto que não estava no sistema: lê o código de barras para preencher valor e vencimento
  'rec-codigo-boleto': async () => {
    const u = estado.ultimoRecebimento;
    if (!u?.recebimento_id) return;
    try {
      await abrirCamera({
        titulo: 'Bipe o código de barras do boleto',
        dica: 'O código comprido no pé do boleto. Em pé ou deitado, com boa luz.',
        aoLer: async (texto) => {
          const res = lerBoleto(texto);
          if (!res.ok) return chaveValida(String(texto).replace(/\D/g, '')) ? 'Esse é o código da nota. Bipe o código do boleto.' : false;
          try {
            await estado.api.recebimentoCodigoBoleto(u.recebimento_id, { barras: res.barras, linha: res.linha, valor: res.valor, vencimento: res.vencimento });
            bip(true);
            Object.assign(u, { codigoLido: { valor: res.valor, vencimento: res.vencimento }, erroCodigo: '' });
            await recarregar();
            return true;
          } catch (e) { bip(false); u.erroCodigo = e.message; return e.message; }
        },
      });
    } catch (e) { avisar(e.message, true); }
  },
  // Fiscal marca na tela que a nota chegou (sem bipar)
  'rec-ver-nota': async (el) => {
    const notaId = el.dataset.id;
    estado.modal = { tipo: 'ver-nota', notaId, itens: null };
    desenhar();
    try {
      const itens = await estado.api.itensDaNota(notaId);
      if (estado.modal?.tipo === 'ver-nota' && estado.modal.notaId === notaId) { estado.modal.itens = itens; desenhar(); }
    } catch {
      if (estado.modal?.tipo === 'ver-nota') { estado.modal.itens = []; desenhar(); }
    }
  },
  'rec-marcar': (el) => marcarRecebida(el.dataset.id, false),
  'rec-marcar-sem': (el) => marcarRecebida(el.dataset.id, true),
  // nota já recebida: dispensa a conferência dos produtos (ou volta a pedir)
  'rec-sem-conf': (el) => mudarConferencia(el.dataset.id, true),
  'rec-com-conf': (el) => mudarConferencia(el.dataset.id, false),
  // Fiscal anexa o boleto de uma nota que já chegou
  'rec-anexar': (el) => {
    estado.modal = null;
    const r = estado.recebimentos.find((x) => String(x.id) === el.dataset.id), n = r?.nota_id ? notaDe(r.nota_id) : null;
    if (!r) return;
    estado.ultimoRecebimento = { situacao: 'ja', recebimento_id: r.id, tem_boleto: null, recebido_por: r.nome, recebido_em: r.feito_em, chave: r.chave,
      fornecedor: n?.fornecedor, numero: n?.numero, filial: n ? filialDe(n.filial_id)?.nome : '', nota_id: r.nota_id, noTicket: true };
    desenhar(); mostrarBanner();
  },
  'rec-ver-fotos': (el) => verFotosBoleto(el.dataset.id),
  'receber-camera': async () => {
    try {
      await abrirCamera({
        titulo: 'Bipe o código de barras da DANFE',
        // só fecha a câmera quando ler uma chave válida (44 números)
        dica: 'Em pé ou deitado. Segure a uns 20 cm, com o código de barras da nota inteiro no retângulo e boa luz.',
        aoLer: async (texto) => {
          // código de barras = só os 44 números; QR da NFC-e = endereço com a chave dentro
          const t = String(texto), achado = t.match(/\d{44}/);
          const c = achado ? achado[0] : t.replace(/\D/g, '');
          if (!chaveValida(c)) return false;
          return receber(c);
        },
      });
    } catch (e) { avisar(e.message, true); }
  },
});

/** Fiscal marca na tela que a nota chegou; semConf = recebe sem conferir os produtos */
async function marcarRecebida(notaId, semConf) {
  estado.modal = null;
  const n = notaDe(notaId);
  if (!n) return;
  await receber(n.chave, true, { noTicket: true, eraFalta: true, nota_id: n.id, ...(semConf ? { semConf: true } : {}) });
  const u = estado.ultimoRecebimento;
  if (estado.conferindo) return;          // abriu a conferência
  if (u?.noTicket) mostrarBanner();
  else window.scrollTo({ top: 0, behavior: 'smooth' });
}

/** Marca (ou desfaz) "sem conferência" num recebimento */
export function mudarConferencia(recebimentoId, sem) {
  return executar(async () => {
    const id = Number(recebimentoId) || recebimentoId;
    await estado.api.recebimentoSemConferencia(id, sem);
    const r = (estado.recebimentos || []).find((x) => String(x.id) === String(recebimentoId));
    if (sem && estado.conferindo && r && estado.conferindo.notaId === r.nota_id) estado.conferindo = null;
    await recarregar();
    if (!sem && r?.nota_id) await abrirConferencia(r.nota_id);
    avisar(sem ? 'Nota recebida sem conferência.' : 'A conferência dos produtos voltou para esta nota.');
  });
}
