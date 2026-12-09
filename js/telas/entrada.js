// =====================================================================
// DUPLICA · telas/entrada.js
// "Entrada no ERP" (escritório): as notas que o CD já terminou de receber
// e conferir (Recebimento → Terminar nota), com o resumo da conferência.
// Quem lança no ERP marca "Entrada feita". Quem vê: Fiscal e gerente.
// =====================================================================
import { estado, filialDe } from '../nucleo/estado.js?v=f50f506';
import { registrarAcoes, avisar, executar } from '../nucleo/eventos.js?v=f50f506';
import { desenhar } from '../nucleo/desenhar.js?v=f50f506';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=f50f506';
import { esc, brl, plural, dataHoraBR, dataBR } from '../util/formato.js?v=f50f506';

async function carregar() {
  estado.entCarregando = true;
  try { estado.entNotas = await estado.api.notasParaEntrada(); }
  catch (e) { avisar(e.message, true); estado.entNotas = estado.entNotas || []; }
  estado.entCarregando = false;
  desenhar();
}

function selos(n) {
  const s = [];
  if (!n.total) s.push('<span class="pill p-esperado">Sem produtos do XML</span>');
  else if (n.conferidos >= n.total) s.push(`<span class="pill p-visto">Conferida <span class="num">${n.conferidos}/${n.total}</span></span>`);
  else s.push(`<span class="pill p-vencido">${plural(n.total - n.conferidos, 'produto não conferido', 'produtos não conferidos')}</span>`);
  if (n.qtd_diferente) s.push(`<span class="pill p-vencido">${plural(n.qtd_diferente, 'quantidade diferente da nota', 'quantidades diferentes da nota')}</span>`);
  if (n.fora_da_nota) s.push(`<span class="pill p-breve">${plural(n.fora_da_nota, 'produto fora da nota', 'produtos fora da nota')}</span>`);
  if (n.divergentes) s.push(`<span class="pill p-breve">${plural(n.divergentes, 'código diferente do XML', 'códigos diferentes do XML')}</span>`);
  return s.join('');
}

function detalhe(n) {
  const itens = estado.entItens?.[n.recebimento_id];
  if (!itens) return '<p class="ent-det">Carregando os produtos…</p>';
  const difQ = (i) => i.qtd_contada != null && Math.abs(Number(i.qtd_contada) - Number(i.quantidade)) > 0.0005;
  const problemas = itens.filter((i) => !i.conferido_em || i.ean_divergente || difQ(i));
  if (!problemas.length) return '<p class="ent-det">Todos os produtos conferidos, com a quantidade e o código de barras iguais aos da nota.</p>';
  return `<div class="ent-det">${problemas.map((i) => `<div class="ent-prob">
      <b>${esc(i.descricao)}</b>
      <small class="num">${i.quantidade != null ? `${Number(i.quantidade).toLocaleString('pt-BR')} ${esc(i.unidade || '')} · ` : ''}${!i.conferido_em ? 'não conferido' : difQ(i) ? `contado ${Number(i.qtd_contada).toLocaleString('pt-BR')} ${esc(i.unidade || '')}${i.recontado ? ' (recontado)' : ''}` : `código lido ${esc(i.ean_lido || '—')} · no XML ${esc(i.ean || 'SEM GTIN')}`}</small>
    </div>`).join('')}</div>`;
}

function cartao(n, feita) {
  const sel = (estado.entSel || []).includes(n.recebimento_id);
  const aberto = estado.entAberta === n.recebimento_id;
  return `<div class="tr-cartao ent">
    ${feita ? '' : `<input type="checkbox" class="tr-check" data-acao="ent-sel" data-id="${n.recebimento_id}" aria-label="Escolher NF ${esc(n.numero)}"${sel ? ' checked' : ''}>`}
    <button type="button" class="tr-abrir" data-acao="ent-abrir" data-id="${n.recebimento_id}" aria-expanded="${aberto}">
      <b>${esc(n.fornecedor)} · NF ${esc(n.numero)}</b>
      <small>${esc(filialDe(n.filial_id)?.nome || '')} · ${brl(n.valor)} · emitida ${dataBR(n.emissao)} · recebida por ${esc(n.finalizado_por || '')} em ${dataHoraBR(n.finalizado_em)}${feita ? ` · entrada por ${esc(n.entrada_por || '')} em ${dataHoraBR(n.entrada_em)}` : ''}</small>
    </button>
    <div class="ent-selos">${selos(n)}</div>
    ${feita ? `<button class="bg" type="button" data-acao="ent-desfazer" data-id="${n.recebimento_id}">Desfazer</button>`
      : `<button class="bp ent-feita" type="button" data-acao="ent-feita" data-id="${n.recebimento_id}">Entrada feita</button>`}
    ${aberto ? detalhe(n) : ''}
  </div>`;
}

export const telaEntrada = {
  id: 'entrada',
  rotulo: () => 'Entrada no ERP',
  visivel: (p) => p.papel === 'gerente' || p.setor === 'Fiscal',
  contador: () => (estado.entNotas || []).filter((n) => !n.entrada_em).length || 0,

  render() {
    if (!estado.entNotas && !estado.entCarregando) setTimeout(carregar, 0);
    const notas = estado.entNotas;
    const topo = cabecalho('Escritório', 'Entrada no ERP') + toastHtml();
    if (!notas) return topo + '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
    const prontas = notas.filter((n) => !n.entrada_em).sort((a, b) => (a.finalizado_em < b.finalizado_em ? -1 : 1));
    const feitas = notas.filter((n) => n.entrada_em).sort((a, b) => (a.entrada_em < b.entrada_em ? 1 : -1)).slice(0, 40);
    const sel = (estado.entSel || []).filter((id) => prontas.some((n) => n.recebimento_id === id));
    return topo + `<div class="tr-col">
      <section class="secao"><div class="secao-h"><div><h2>${plural(prontas.length, 'nota pronta para entrada', 'notas prontas para entrada')}</h2>
        <small style="color:var(--terra)">O CD já recebeu e conferiu. Toque na nota para ver o que deu diferente antes de lançar.</small></div>
        <button class="bg" type="button" data-acao="ent-atualizar">Atualizar</button></div>
        <div class="tr-acoes">
          <button class="bp" type="button" data-acao="ent-feitas"${sel.length ? '' : ' disabled'}>Entrada feita nas escolhidas (${sel.length})</button>
          <button class="bg" type="button" data-acao="ent-todas">Escolher todas</button>
        </div>
        ${prontas.length ? prontas.map((n) => cartao(n, false)).join('') : vazio('Nenhuma nota esperando entrada. Quando o CD terminar uma nota no Recebimento, ela aparece aqui.')}</section>
      <section class="secao"><div class="secao-h"><h2>Entrada feita</h2></div>
        ${feitas.length ? feitas.map((n) => cartao(n, true)).join('') : vazio('As notas que você marcar como "Entrada feita" ficam aqui.')}</section>
    </div>`;
  },
};

async function marcar(ids, feita) {
  const n = await estado.api.marcarEntrada(ids, feita);
  estado.entSel = (estado.entSel || []).filter((id) => !ids.includes(id));
  await carregar();
  avisar(feita ? `${plural(n, 'nota marcada', 'notas marcadas')} como "Entrada feita".` : 'Nota voltou para "Prontas para entrada".');
}

registrarAcoes({
  'ent-atualizar': () => executar(carregar),
  'ent-sel': (el) => {
    const id = Number(el.dataset.id); const s = new Set(estado.entSel || []);
    if (s.has(id)) s.delete(id); else s.add(id);
    estado.entSel = [...s]; desenhar();
  },
  'ent-todas': () => { estado.entSel = (estado.entNotas || []).filter((n) => !n.entrada_em).map((n) => n.recebimento_id); desenhar(); },
  'ent-feita': (el) => executar(() => marcar([Number(el.dataset.id)], true)),
  'ent-feitas': () => executar(() => marcar(estado.entSel || [], true)),
  'ent-desfazer': (el) => executar(() => marcar([Number(el.dataset.id)], false)),
  'ent-abrir': (el) => executar(async () => {
    const id = Number(el.dataset.id);
    estado.entAberta = estado.entAberta === id ? null : id;
    desenhar();
    if (estado.entAberta && !estado.entItens?.[id]) {
      const n = estado.entNotas.find((x) => x.recebimento_id === id);
      const itens = await estado.api.itensDaNota(n.nota_id);
      estado.entItens = { ...(estado.entItens || {}), [id]: itens };
      desenhar();
    }
  }),
});
