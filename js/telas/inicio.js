// =====================================================================
// DUPLICA · telas/inicio.js
// Início: o que fazer hoje, em cartões grandes (cada um abre a tela certa)
// e a linha do tempo do dia (hoje ou ontem, os mais recentes em cima): hora, ícone e um cartão por
// acontecimento, em ordem. É a primeira tela no celular.
// Quem vê: quem vê o Recebimento, as Transferências ou Validade e perdas.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=f50f506';
import { registrarAcoes, avisar } from '../nucleo/eventos.js?v=f50f506';
import { desenhar } from '../nucleo/desenhar.js?v=f50f506';
import { toastHtml } from '../componentes/comuns.js?v=f50f506';
import { esc, brl, hojeExtenso, hojeISO } from '../util/formato.js?v=f50f506';
import { agendaResumoHtml } from './agenda.js?v=f50f506';

const ehFiscal = (p) => p.papel === 'gerente' || p.setor === 'Fiscal';
const podeCD = (p) => ehFiscal(p) || p.setor === 'Recebimento';
const diasPara = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5);

const ICONES = {
  caminhao: '<path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  setas: '<path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/>',
  relogio: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>',
  lixo: '<path d="M4 7h16"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  nota: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
  caixa: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  entrar: '<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M21 3v18"/>',
  barras: '<path d="M4 6v12M8 6v12M11 6v12M15 6v12M18 6v12M20 6v12"/>',
};
// linha do tempo: ícone e cor de cada tipo de acontecimento
const TIPOS = {
  estoque: ['caixa', 'azul'], nota: ['nota', 'amarelo'], recebida: ['caminhao', 'verde'], conferida: ['check', 'verde'],
  entrada: ['entrar', 'petroleo'], transf: ['setas', 'turquesa'], 'transf-ok': ['caixa', 'turquesa'], 'transf-nota': ['nota', 'turquesa'],
  perda: ['lixo', 'vermelho'], baixa: ['check', 'cinza'], validade: ['relogio', 'laranja'], boleto: ['barras', 'roxo'],
};
const icone = (k, t = 24) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>`;

// ---------- linha do tempo do dia ----------
const diaISO = (q) => { const d = new Date(); if (q === 'ontem') d.setDate(d.getDate() - 1); return d.toLocaleDateString('sv-SE'); };
async function carregarLinha(qual) {
  const dia = diaISO(qual);
  estado.iniLinha = { dia, carregando: true };
  desenhar();
  try { estado.iniLinha = { dia, ...(await estado.api.linhaDoTempo(dia)) }; }
  catch (e) { estado.iniLinha = { dia, erro: e.message }; }
  desenhar();
}
function linhaDoTempoHtml() {
  const qual = estado.iniDia === 'ontem' ? 'ontem' : 'hoje';
  const l = estado.iniLinha;
  if (!l || l.dia !== diaISO(qual)) { if (!l?.carregando) setTimeout(() => carregarLinha(qual), 0); }
  const chips = `<div class="chips" role="group" aria-label="Dia">
      <button type="button" data-acao="ini-dia" data-id="hoje" aria-pressed="${qual === 'hoje'}">Hoje</button>
      <button type="button" data-acao="ini-dia" data-id="ontem" aria-pressed="${qual === 'ontem'}">Ontem</button></div>`;
  const topo = `<div class="ldt-topo"><span class="ini-rot">Linha do tempo</span>${chips}</div>`;
  if (!l || l.carregando || l.dia !== diaISO(qual)) return `${topo}<p class="ini-vazio ldt-msg">Montando a linha do tempo…</p>`;
  if (l.erro) return `${topo}<p class="ini-vazio ldt-msg">${esc(l.erro)}</p>`;
  const ev = l.eventos || [];
  if (!ev.length) return `${topo}<p class="ini-vazio ldt-msg">${qual === 'hoje' ? 'Nada registrado hoje ainda.' : 'Nada registrado ontem.'}</p>`;
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${topo}<ol class="ldt">${[...ev].reverse().map((e) => {
    const [ic, cor] = TIPOS[e.tipo] || ['nota', 'cinza'];
    const linhas = (e.linhas || []).length ? `<span class="ldt-linhas">${e.linhas.map((x) => `<span><span>${esc(x.a || '')}</span><b class="num">${esc(x.b || '')}</b></span>`).join('')}</span>` : '';
    return `<li class="ldt-item"><time class="ldt-hora num" datetime="${esc(e.em)}">${hora(e.em)}</time>
      <span class="ldt-ic c-${cor}" aria-hidden="true">${icone(ic, 18)}</span>
      <button type="button" class="ldt-cartao" data-acao="ini-abrir" data-id="${esc(e.tela)}" data-aba="${esc(e.aba || '')}">
        <b>${esc(e.titulo)}</b>${e.sub ? `<small>${esc(e.sub)}</small>` : ''}${linhas}</button></li>`;
  }).join('')}</ol>`;
}

let carregando = false;
async function carregarExtras() {
  carregando = true;
  const p = estado.perfil;
  try {
    const [transf, val, perdas] = await Promise.all([
      estado.transf ? null : estado.api.transferencias().catch(() => null),
      estado.vpValidades ? null : estado.api.validades().catch(() => null),
      estado.vpPerdas ? null : estado.api.perdas().catch(() => null),
    ]);
    if (transf) estado.transf = transf;
    if (val) estado.vpValidades = val;
    if (perdas) estado.vpPerdas = perdas;
    const [ent, conf] = await Promise.all([
      estado.entNotas ? null : estado.api.notasParaEntrada().catch(() => []),
      estado.api.notasParaConferir().catch(() => []),
    ]);
    if (ent) estado.entNotas = ent;
    estado.iniConferir = conf;
  } catch (e) { avisar(e.message, true); }
  estado.inicioCarregado = true;
  carregando = false;
  desenhar();
}

function cartao({ tela, aba = '', icone: ic, titulo, sub, n, tom = '' }) {
  return `<button type="button" class="ini-cartao${tom ? ' ' + tom : ''}" data-acao="ini-abrir" data-id="${tela}" data-aba="${aba}">
    <span class="ini-ic" aria-hidden="true">${icone(ic)}</span>
    <span class="ini-txt"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>
    <b class="ini-n num">${n}</b></button>`;
}

export const telaInicio = {
  id: 'inicio',
  rotulo: () => 'Início',
  visivel: (p) => podeCD(p),

  render() {
    if (!estado.inicioCarregado && !carregando) setTimeout(carregarExtras, 0);
    const p = estado.perfil, fiscal = ehFiscal(p);
    const hora = new Date().getHours();
    const ola = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

    const nomes = (lista, campo) => [...new Set(lista.map((x) => String(x[campo] || '').split(' ').slice(0, 2).join(' ')))].slice(0, 3).join(', ');
    const nomeLoja = (id) => (estado.filiais.find((f) => f.id === id)?.nome || '').replace(/^loja\s*(\d+).*/i, 'Loja $1');
    const lojasDe = (lista, campo) => [...new Set(lista.map((x) => nomeLoja(x[campo])))].join(', ');

    const transf = estado.transf || [];
    const paraNota = transf.filter((t) => t.situacao === 'enviada');
    const separando = transf.filter((t) => t.situacao === 'separando' && (fiscal || t.criado_perfil === p.id));
    const ativos = (estado.vpValidades || []).filter((v) => v.situacao === 'ativo');
    const vencidos = ativos.filter((v) => diasPara(v.validade) < 0);
    const vencendo = ativos.filter((v) => { const d = diasPara(v.validade); return d >= 0 && d <= 7; });
    const perdasPend = (estado.vpPerdas || []).filter((r) => !r.baixa_em);
    const valorPerdas = perdasPend.reduce((s, r) => s + (r.custo_unit ? Number(r.custo_unit) * Number(r.quantidade) : 0), 0);
    const notas = estado.entNotas || [];
    const conferir = estado.iniConferir || [];
    const entrada = notas.filter((n) => !n.entrada_em && Number(n.conferidos) >= Number(n.total));

    // tudo o que tem para fazer (as notas para receber ficam na tela Receber)
    const tarefas = [
      { n: paraNota.length, nome: 'transferências', c: () => cartao({ tela: 'transferir', icone: 'setas', titulo: 'Transferências sem nota', sub: `Baixar o arquivo e fazer a nota · ${lojasDe(paraNota, 'destino_id')}`, n: paraNota.length, tom: 'aviso' }) },
      { n: separando.length, nome: 'separação', c: () => cartao({ tela: 'transferir', icone: 'setas', titulo: 'Transferências em separação', sub: `Terminar e salvar · ${lojasDe(separando, 'destino_id')}`, n: separando.length }) },
      { n: perdasPend.length, nome: 'perdas', c: () => cartao({ tela: 'validade', aba: 'perdas', icone: 'lixo', titulo: 'Perdas para dar baixa', sub: `${valorPerdas ? `Cerca de ${brl(valorPerdas)} · ` : ''}${lojasDe(perdasPend, 'filial_id')}`, n: perdasPend.length, tom: 'aviso' }) },
      { n: vencidos.length, nome: 'vencidos', c: () => cartao({ tela: 'validade', icone: 'relogio', titulo: 'Produtos vencidos', sub: `Tirar da venda e registrar a perda · ${nomes(vencidos, 'descricao')}`, n: vencidos.length, tom: 'alerta' }) },
      { n: vencendo.length, nome: 'vencimentos', c: () => cartao({ tela: 'validade', icone: 'relogio', titulo: 'Vencem em até 7 dias', sub: `Rebaixar, transferir ou promover · ${nomes(vencendo, 'descricao')}`, n: vencendo.length, tom: 'alerta' }) },
      { n: conferir.length, nome: 'conferência', c: () => cartao({ tela: 'receber', icone: 'caminhao', titulo: 'Notas para conferir', sub: `Já chegaram, falta conferir os produtos · ${nomes(conferir, 'fornecedor')}`, n: conferir.length }) },
      { n: fiscal ? entrada.length : 0, nome: 'entrada no ERP', c: () => cartao({ tela: 'entrada', icone: 'nota', titulo: 'Notas prontas para entrada', sub: `Conferidas pelo CD · ${nomes(entrada, 'fornecedor')}`, n: entrada.length }) },
    ];
    const pendentes = tarefas.filter((t) => t.n > 0);
    const emDia = tarefas.filter((t) => t.n === 0 && (t.nome !== 'entrada no ERP' || fiscal)).map((t) => t.nome);
    const cartoes = !estado.inicioCarregado ? '<p class="ini-vazio">Carregando o que tem para fazer…</p>'
      : pendentes.length ? pendentes.map((t) => t.c()).join('') : '<p class="ini-vazio">Tudo em dia. Nada pendente agora.</p>';
    const emDiaHtml = estado.inicioCarregado && pendentes.length && emDia.length ? `<p class="ini-emdia">Em dia: ${esc(emDia.join(', '))}.</p>` : '';

    return toastHtml() + `<div class="inicio">
      <div class="ini-topo"><span>${esc(hojeExtenso())}</span><h1>${ola}, ${esc(p.nome.split(' ')[0])}</h1></div>
      <span class="ini-rot">Para fazer hoje</span>
      <div class="ini-lista">${cartoes}</div>${emDiaHtml}
      ${agendaResumoHtml()}
      ${linhaDoTempoHtml()}
    </div>`;
  },
};

registrarAcoes({
  'ini-recarregar': () => { estado.inicioCarregado = false; estado.iniLinha = null; desenhar(); },
  'ini-dia': (el) => { estado.iniDia = el.dataset.id; desenhar(); },
  // abre a tela (e a aba certa) do cartão
  'ini-abrir': (el) => {
    if (el.dataset.id === 'validade' && el.dataset.aba) estado.vpAba = el.dataset.aba;
    Object.assign(estado, { tela: el.dataset.id, sel: null, modal: null, menuAberto: false });
    desenhar();
  },
});
