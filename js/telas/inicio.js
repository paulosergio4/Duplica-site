// =====================================================================
// DUPLICA · telas/inicio.js
// Início: o que fazer hoje, em cartões grandes (cada um abre a tela certa)
// e um resumo de ontem. É a primeira tela no celular.
// Quem vê: quem vê o Recebimento, as Transferências ou Validade e perdas.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=245b4fb';
import { registrarAcoes, avisar } from '../nucleo/eventos.js?v=245b4fb';
import { desenhar } from '../nucleo/desenhar.js?v=245b4fb';
import { toastHtml } from '../componentes/comuns.js?v=245b4fb';
import { esc, brl, hojeExtenso, hojeISO } from '../util/formato.js?v=245b4fb';

const ehFiscal = (p) => p.papel === 'gerente' || p.setor === 'Fiscal';
const podeCD = (p) => ehFiscal(p) || p.setor === 'Recebimento';
const diasPara = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5);

const ICONES = {
  caminhao: '<path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  setas: '<path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/>',
  relogio: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>',
  lixo: '<path d="M4 7h16"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  nota: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
};
const icone = (k) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>`;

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

    // ontem
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1); const iOntem = ontem.toISOString().slice(0, 10);
    const doDia = (ts) => ts && new Date(ts).toLocaleDateString('sv-SE') === iOntem;
    const recOntem = (estado.recebimentos || []).filter((r) => doDia(r.feito_em)).length;
    const trOntem = transf.filter((t) => doDia(t.enviado_em)).length;
    const peOntem = (estado.vpPerdas || []).filter((r) => doDia(r.criado_em)).length;

    return toastHtml() + `<div class="inicio">
      <div class="ini-topo"><span>${esc(hojeExtenso())}</span><h1>${ola}, ${esc(p.nome.split(' ')[0])}</h1></div>
      <span class="ini-rot">Para fazer hoje</span>
      <div class="ini-lista">${cartoes}</div>${emDiaHtml}
      <span class="ini-rot">Ontem</span>
      <div class="ini-ontem">
        <div><b class="num">${recOntem}</b><span>notas recebidas</span></div>
        <div><b class="num">${trOntem}</b><span>transferências</span></div>
        <div><b class="num">${peOntem}</b><span>perdas</span></div>
      </div>
    </div>`;
  },
};

registrarAcoes({
  'ini-recarregar': () => { estado.inicioCarregado = false; desenhar(); },
  // abre a tela (e a aba certa) do cartão
  'ini-abrir': (el) => {
    if (el.dataset.id === 'validade' && el.dataset.aba) estado.vpAba = el.dataset.aba;
    Object.assign(estado, { tela: el.dataset.id, sel: null, modal: null, menuAberto: false });
    desenhar();
  },
});
