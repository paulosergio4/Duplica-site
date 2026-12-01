// =====================================================================
// DUPLICA · telas/inicio.js
// Início: o que fazer hoje, em cartões grandes (cada um abre a tela certa)
// e um resumo de ontem. É a primeira tela no celular.
// Quem vê: quem vê o Recebimento, as Transferências ou Validade e perdas.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=6b37772';
import { registrarAcoes, avisar } from '../nucleo/eventos.js?v=6b37772';
import { desenhar } from '../nucleo/desenhar.js?v=6b37772';
import { toastHtml } from '../componentes/comuns.js?v=6b37772';
import { esc, brl, hojeExtenso, hojeISO } from '../util/formato.js?v=6b37772';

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
    if (ehFiscal(p) && !estado.entNotas) estado.entNotas = await estado.api.notasParaEntrada().catch(() => []);
  } catch (e) { avisar(e.message, true); }
  estado.inicioCarregado = true;
  carregando = false;
  desenhar();
}

function cartao({ tela, icone: ic, titulo, sub, n, tom = '' }) {
  return `<button type="button" class="ini-cartao${tom ? ' ' + tom : ''}" data-acao="abrir-tela" data-id="${tela}">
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

    // notas que ainda não chegaram (desde o início do recebimento)
    const desde = estado.empresa?.recebimento_desde || hojeISO();
    const recebidas = new Set((estado.recebimentos || []).map((r) => r.nota_id).filter(Boolean));
    const faltam = estado.notas.filter((n) => n.chave && n.emissao >= desde && !recebidas.has(n.id))
      .sort((a, b) => (a.emissao < b.emissao ? 1 : -1));
    const nomes = (lista, campo) => [...new Set(lista.map((x) => String(x[campo] || '').split(' ').slice(0, 2).join(' ')))].slice(0, 3).join(', ');

    const transf = estado.transf || [];
    const paraNota = transf.filter((t) => t.situacao === 'enviada');
    const separando = transf.filter((t) => t.situacao === 'separando' && (fiscal || t.criado_perfil === p.id));
    const vencendo = (estado.vpValidades || []).filter((v) => v.situacao === 'ativo' && diasPara(v.validade) <= 7);
    const perdasPend = (estado.vpPerdas || []).filter((r) => !r.baixa_em);
    const valorPerdas = perdasPend.reduce((s, r) => s + (r.custo_unit ? Number(r.custo_unit) * Number(r.quantidade) : 0), 0);
    const entrada = (estado.entNotas || []).filter((n) => !n.entrada_em);
    const nomeLoja = (id) => (estado.filiais.find((f) => f.id === id)?.nome || '').replace(/^loja\s*(\d+).*/i, 'Loja $1');

    const cartoes = [
      cartao({ tela: 'receber', icone: 'caminhao', titulo: 'Notas para receber', sub: faltam.length ? nomes(faltam, 'fornecedor') : 'Nenhuma nota esperando', n: faltam.length }),
      fiscal
        ? cartao({ tela: 'transferir', icone: 'setas', titulo: 'Transferências para gerar nota', sub: paraNota.length ? [...new Set(paraNota.map((t) => nomeLoja(t.destino_id)))].join(', ') : 'Nada enviado pelo CD', n: paraNota.length })
        : cartao({ tela: 'transferir', icone: 'setas', titulo: 'Transferências em separação', sub: separando.length ? [...new Set(separando.map((t) => nomeLoja(t.destino_id)))].join(', ') : 'Toque para começar uma', n: separando.length }),
      cartao({ tela: 'validade', icone: 'relogio', titulo: 'Vencem em até 7 dias', sub: vencendo.length ? nomes(vencendo, 'descricao') || 'Produtos sem cadastro' : 'Nada vencendo', n: vencendo.length, tom: vencendo.length ? 'alerta' : '' }),
      fiscal ? cartao({ tela: 'validade', icone: 'lixo', titulo: 'Perdas para dar baixa', sub: perdasPend.length ? (valorPerdas ? `Cerca de ${brl(valorPerdas)}` : 'No Avanço') : 'Nenhuma pendente', n: perdasPend.length, tom: perdasPend.length ? 'aviso' : '' }) : '',
      fiscal ? cartao({ tela: 'entrada', icone: 'nota', titulo: 'Notas prontas para entrada', sub: entrada.length ? 'O CD já conferiu' : 'Nenhuma esperando', n: entrada.length }) : '',
    ].join('');

    // ontem
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1); const iOntem = ontem.toISOString().slice(0, 10);
    const doDia = (ts) => ts && new Date(ts).toLocaleDateString('sv-SE') === iOntem;
    const recOntem = (estado.recebimentos || []).filter((r) => doDia(r.feito_em)).length;
    const trOntem = transf.filter((t) => doDia(t.enviado_em)).length;
    const peOntem = (estado.vpPerdas || []).filter((r) => doDia(r.criado_em)).length;

    return toastHtml() + `<div class="inicio">
      <div class="ini-topo"><span>${esc(hojeExtenso())}</span><h1>${ola}, ${esc(p.nome.split(' ')[0])}</h1></div>
      <span class="ini-rot">Para fazer hoje</span>
      <div class="ini-lista">${cartoes}</div>
      <span class="ini-rot">Ontem</span>
      <div class="ini-ontem">
        <div><b class="num">${recOntem}</b><span>notas recebidas</span></div>
        <div><b class="num">${trOntem}</b><span>transferências</span></div>
        <div><b class="num">${peOntem}</b><span>perdas</span></div>
      </div>
    </div>`;
  },
};

registrarAcoes({ 'ini-recarregar': () => { estado.inicioCarregado = false; desenhar(); } });
