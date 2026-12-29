// =====================================================================
// DUPLICA · telas/agenda.js
// Agenda: as rotinas e tarefas de cada pessoa, dia a dia, em ordem de hora.
//   - Toque na bolinha para marcar como feito (vale só para aquele dia).
//   - Algumas o Lócus Fluxo marca sozinho quando dá para saber (estoque subido,
//     transferência criada, nenhuma sem nota, nenhuma perda sem baixa).
//   - Hora que já passou e não foi feito = atrasada (só no dia de hoje).
//   - Nova tarefa: só um dia, todo dia, dias da semana ou todo mês.
// Feriado nacional, folga marcada ou fim de semana (padrão: trabalha de
// segunda a sexta) = dia sem tarefas; elas passam para o próximo dia de
// trabalho, sem repetir as que já caem nele.
// Quem cuida do CD já começa com as rotinas do guia do estoque.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=289b347';
import { registrarAcoes, registrarFormulario, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=289b347';
import { desenhar } from '../nucleo/desenhar.js?v=289b347';
import { toastHtml, cabecalho, vazio } from '../componentes/comuns.js?v=289b347';
import { esc, plural, MESES } from '../util/formato.js?v=289b347';

const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const TELAS = [['', 'Nenhuma'], ['estoque|diagnostico', 'Estoque · Diagnóstico'], ['estoque|reposicao', 'Estoque · Reposição'],
  ['transferir|', 'Transferências'], ['validade|perdas', 'Perdas'], ['validade|', 'Validade'], ['receber|', 'Recebimento'], ['entrada|', 'Entrada no ERP']];
const AUTO = {
  estoque: 'O estoque foi subido hoje', 'transf-criada': 'Já tem transferência criada hoje', separar: 'Nenhuma transferência em separação',
  'transf-nota': 'Nenhuma transferência sem nota', perdas: 'Nenhuma perda sem baixa',
};

const iso = (d) => d.toLocaleDateString('sv-SE');
const hoje = () => iso(new Date());
const somaDias = (dia, n) => { const d = new Date(dia + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const extenso = (dia) => { const d = new Date(dia + 'T12:00:00'); return `${SEMANA[d.getDay()].toLowerCase()}, ${d.getDate()} de ${MESES[d.getMonth()]}`; };
const agoraHM = () => new Date().toTimeString().slice(0, 5);
const curtoDia = (dia) => { const d = new Date(dia + 'T12:00:00'); return `${CURTO[d.getDay()].toLowerCase()}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
function folgaHtml(a) {
  return `<div class="ag-folga"><b>${esc(a.folga)}</b>
    <span>Sem tarefas neste dia. O que cairia aqui passa para ${esc(extenso(a.proximo))}.</span>
    <span class="ag-folga-bt"><button class="bg" type="button" data-acao="ag-ir-dia" data-id="${esc(a.proximo)}">Ver ${esc(curtoDia(a.proximo))}</button>
    ${a.minha_folga ? '<button class="bg" type="button" data-acao="ag-folga" data-id="">Não é folga</button>' : ''}</span></div>`;
}

export function repeticao(t) {
  if (t.data) return 'Só neste dia';
  if (t.dia_mes) return `Todo mês, dia ${t.dia_mes}`;
  const d = [...(t.dias || [0, 1, 2, 3, 4, 5, 6])].sort();
  const k = d.join('');
  if (k === '0123456') return 'Todo dia';
  if (k === '123456') return 'Segunda a sábado';
  if (k === '12345') return 'Segunda a sexta';
  if (d.length === 1) return `Toda ${SEMANA[d[0]].toLowerCase()}${d[0] === 0 || d[0] === 6 ? '' : '-feira'}`.replace('Toda domingo', 'Todo domingo').replace('Toda sábado', 'Todo sábado');
  return d.map((x) => CURTO[x]).join(', ');
}
const feita = (t) => t.feito || t.auto_ok;

async function carregar(dia) {
  estado.agenda = { dia, carregando: true };
  desenhar();
  try { estado.agenda = { dia, ...(await estado.api.agendaDia(dia)) }; }
  catch (e) { estado.agenda = { dia, erro: e.message }; }
  desenhar();
}
const diaAtual = () => estado.agendaDia || hoje();

function linhaHtml(t, dia) {
  const ok = feita(t);
  const atrasada = !ok && dia === hoje() && t.hora && t.hora < agoraHM();
  const sistema = !t.feito && t.auto_ok;
  return `<li class="ag-item${ok ? ' feita' : ''}${atrasada ? ' atrasada' : ''}">
    <button type="button" class="ag-check" data-acao="ag-marcar" data-id="${t.id}" aria-pressed="${ok}" aria-label="${ok ? 'Desmarcar' : 'Marcar como feito'}: ${esc(t.titulo)}"${sistema ? ' disabled' : ''}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg></button>
    <time class="ag-hora num">${t.hora || '—'}</time>
    <div class="ag-txt"><b>${esc(t.titulo)}</b>${t.detalhe ? `<small>${esc(t.detalhe)}</small>` : ''}
      <span class="ag-tags"><span class="ag-rep">${esc(repeticao(t))}</span>${t.adiada_de ? `<span class="pill p-breve">Passou de ${esc(curtoDia(t.adiada_de))}${t.adiada_motivo ? ` · ${esc(t.adiada_motivo)}` : ''}</span>` : ''}${atrasada ? '<span class="pill p-vencido">Atrasada</span>' : ''}${sistema ? `<span class="pill p-visto">Feito pelo sistema · ${esc(AUTO[t.auto] || '')}</span>` : ''}${!ok && t.auto && !t.auto_ok ? '<span class="ag-auto">o Lócus Fluxo marca sozinho quando fizer</span>' : ''}</span></div>
    <span class="ag-bt">${t.tela ? `<button class="bg" type="button" data-acao="ag-abrir" data-id="${esc(t.tela)}" data-aba="${esc(t.aba || '')}">Abrir</button>` : ''}
      <button class="bg ag-editar" type="button" data-acao="ag-editar" data-id="${t.id}" aria-label="Editar ${esc(t.titulo)}">Editar</button></span></li>`;
}

/** resumo para o Início: quantas feitas e as próximas */
export function agendaResumoHtml() {
  const a = estado.agenda;
  if (!a || a.dia !== hoje()) { if (!a?.carregando && !estado.agendaDia) setTimeout(() => carregar(hoje()), 0); return ''; }
  if (a.carregando || a.erro) return '';
  if (a.folga) return `<div class="ldt-topo"><span class="ini-rot">Agenda de hoje</span><button class="bg" type="button" data-acao="ag-ir">Ver agenda</button></div>
    <p class="ini-vazio">${esc(a.folga)}. As tarefas passam para ${esc(extenso(a.proximo))}.</p>`;
  if (!(a.tarefas || []).length) return '';
  const ts = a.tarefas, feitas = ts.filter(feita).length;
  const prox = ts.filter((t) => !feita(t)).slice(0, 3);
  return `<div class="ldt-topo"><span class="ini-rot">Agenda de hoje</span><button class="bg" type="button" data-acao="ag-ir">Ver agenda</button></div>
    <div class="ag-resumo"><div class="ag-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${ts.length}" aria-valuenow="${feitas}" aria-label="Tarefas feitas"><i style="width:${Math.round((feitas / ts.length) * 100)}%"></i></div>
      <span class="num"><b>${feitas} de ${ts.length}</b> feitas</span></div>
    ${prox.length ? `<ul class="ag-lista ag-mini">${prox.map((t) => linhaHtml(t, a.dia)).join('')}</ul>` : '<p class="ini-emdia">Tudo feito por hoje.</p>'}`;
}

export const telaAgenda = {
  id: 'agenda',
  rotulo: () => 'Agenda',
  visivel: () => true,

  render() {
    const dia = diaAtual();
    const a = estado.agenda;
    if ((!a || a.dia !== dia) && !a?.carregando) setTimeout(() => carregar(dia), 0);
    const ehHoje = dia === hoje();
    const nav = `<div class="ag-nav"><button class="bg" type="button" data-acao="ag-dia" data-id="-1" aria-label="Dia anterior">‹</button>
      <div><b>${ehHoje ? 'Hoje' : dia === somaDias(hoje(), 1) ? 'Amanhã' : dia === somaDias(hoje(), -1) ? 'Ontem' : esc(extenso(dia).split(',')[0].replace(/^./, (c) => c.toUpperCase()))}</b><small>${esc(extenso(dia))}</small></div>
      <button class="bg" type="button" data-acao="ag-dia" data-id="1" aria-label="Próximo dia">›</button>
      ${ehHoje ? '' : '<button class="bg" type="button" data-acao="ag-dia" data-id="0">Hoje</button>'}
      ${a && a.dia === dia && !a.carregando && !a.folga ? '<button class="bg ag-marcar-folga" type="button" data-acao="ag-folga" data-id="Feriado municipal">Marcar como feriado ou folga</button>' : ''}</div>`;
    const topo = cabecalho('Rotinas e tarefas', 'Agenda', '<button class="bp" type="button" data-acao="ag-nova">Nova tarefa</button>');
    let corpo;
    if (!a || a.carregando || a.dia !== dia) corpo = '<p class="es-prog">Carregando a agenda…</p>';
    else if (a.erro) corpo = `<p class="es-prog erro">${esc(a.erro)}</p>`;
    else if (a.folga) corpo = folgaHtml(a);
    else if (!(a.tarefas || []).length) corpo = vazio('Nada na agenda deste dia. Toque em "Nova tarefa" para colocar uma rotina ou um lembrete.');
    else {
      const ts = a.tarefas, feitas = ts.filter(feita).length;
      const atrasadas = ehHoje ? ts.filter((t) => !feita(t) && t.hora && t.hora < agoraHM()).length : 0;
      corpo = `<div class="ag-resumo"><div class="ag-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${ts.length}" aria-valuenow="${feitas}" aria-label="Tarefas feitas"><i style="width:${Math.round((feitas / ts.length) * 100)}%"></i></div>
          <span class="num"><b>${feitas} de ${ts.length}</b> feitas${atrasadas ? ` · <span class="ag-atr">${plural(atrasadas, 'atrasada', 'atrasadas')}</span>` : ''}</span></div>
        <ul class="ag-lista">${ts.map((t) => linhaHtml(t, dia)).join('')}</ul>`;
    }
    return topo + toastHtml() + `<section class="secao ag">${nav}${corpo}</section>`;
  },
};

// ---------- janela de nova tarefa / editar ----------
const CAMPOS = ['ag-titulo', 'ag-detalhe', 'ag-hora', 'ag-dia-mes', 'ag-data'];
const rv = (id, padrao) => String(estado.rascunho[id] ?? padrao ?? '');
const abrirModal = (id) => { CAMPOS.forEach((k) => delete estado.rascunho[k]); estado.modal = { tipo: 'agenda', id }; desenhar(); document.getElementById('ag-titulo')?.focus(); };
export function modalAgendaHtml() {
  const m = estado.modal;
  const t = m.id ? (estado.agenda?.tarefas || []).find((x) => x.id === m.id) || {} : {};
  const rep = m.rep || (t.data ? 'unica' : t.dia_mes ? 'mes' : (() => { const k = [...(t.dias || [])].sort().join(''); return !t.id ? 'unica' : k === '0123456' || !k ? 'todo' : k === '123456' ? 'segsab' : k === '12345' ? 'segsex' : 'semana'; })());
  const dias = m.dias || t.dias || [new Date(diaAtual() + 'T12:00:00').getDay()];
  const tela = t.tela ? `${t.tela}|${t.aba || ''}` : '';
  return `<div class="modal-fundo" data-fechar-fundo="ag-fechar"><form class="modal" id="form-agenda" role="dialog" aria-modal="true" aria-labelledby="ag-t" novalidate>
    <h2 id="ag-t">${t.id ? 'Editar tarefa' : 'Nova tarefa'}</h2>
    <div class="field"><label for="ag-titulo">O que precisa fazer</label><input class="inp" id="ag-titulo" data-rascunho="1" value="${esc(rv('ag-titulo', t.titulo || ''))}" maxlength="160" required></div>
    <div class="field"><label for="ag-detalhe">Detalhe (opcional)</label><input class="inp" id="ag-detalhe" data-rascunho="1" value="${esc(rv('ag-detalhe', t.detalhe || ''))}" maxlength="500"></div>
    <div class="ag-duas">
      <div class="field"><label for="ag-hora">Hora</label><input class="inp num" type="time" id="ag-hora" data-rascunho="1" value="${esc(rv('ag-hora', t.hora || ''))}"></div>
      <div class="field"><label for="ag-rep">Repetir</label><select class="inp" id="ag-rep">
        ${[['unica', 'Só neste dia'], ['todo', 'Todo dia'], ['segsex', 'Segunda a sexta'], ['segsab', 'Segunda a sábado'], ['semana', 'Dias da semana…'], ['mes', 'Todo mês']].map(([v, r]) => `<option value="${v}"${rep === v ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
    </div>
    ${rep === 'semana' ? `<div class="chips ag-dias" role="group" aria-label="Dias da semana">${CURTO.map((c, i) => `<button type="button" data-acao="ag-dia-semana" data-id="${i}" aria-pressed="${dias.includes(i)}">${c}</button>`).join('')}</div>` : ''}
    ${rep === 'mes' ? `<div class="field"><label for="ag-dia-mes">Dia do mês</label><input class="inp num" id="ag-dia-mes" inputmode="numeric" data-rascunho="1" value="${esc(rv('ag-dia-mes', t.dia_mes || new Date(diaAtual() + 'T12:00:00').getDate()))}"></div>` : ''}
    ${rep === 'unica' ? `<div class="field"><label for="ag-data">Dia</label><input class="inp num" type="date" id="ag-data" data-rascunho="1" value="${esc(rv('ag-data', t.data || diaAtual()))}"></div>` : ''}
    <div class="field"><label for="ag-tela">Botão "Abrir" leva para</label><select class="inp" id="ag-tela">${TELAS.map(([v, r]) => `<option value="${v}"${tela === v ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
    <div class="tr-linha-botoes"><button class="bp" type="submit">Salvar</button>
      ${t.id ? '<button class="bg" type="button" data-acao="ag-excluir" style="height:46px;color:var(--alerta-txt)">Excluir</button>' : ''}
      <button class="bg" type="button" data-acao="ag-fechar" style="height:46px">Voltar</button></div>
  </form></div>`;
}

const val = (id) => document.getElementById(id)?.value ?? '';
registrarCampo('ag-rep', (el) => { estado.modal.rep = el.value; desenhar(); });
registrarFormulario('form-agenda', () => executar(async () => {
  const m = estado.modal;
  const titulo = val('ag-titulo').trim();
  if (!titulo) { avisar('Escreva o que precisa fazer.', true); return; }
  const rep = val('ag-rep');
  const t = m.id ? (estado.agenda?.tarefas || []).find((x) => x.id === m.id) || {} : {};
  let dias = null, diaMes = null, data = null;
  if (rep === 'unica') data = val('ag-data') || diaAtual();
  else if (rep === 'mes') { diaMes = Math.min(31, Math.max(1, Number(val('ag-dia-mes')) || 1)); }
  else dias = rep === 'todo' ? [0, 1, 2, 3, 4, 5, 6] : rep === 'segsex' ? [1, 2, 3, 4, 5] : rep === 'segsab' ? [1, 2, 3, 4, 5, 6] : (m.dias || t.dias || []);
  if (rep === 'semana' && !dias.length) { avisar('Escolha pelo menos um dia da semana.', true); return; }
  const [tela, aba] = val('ag-tela').split('|');
  await estado.api.agendaSalvar({ id: m.id || null, titulo, detalhe: val('ag-detalhe'), hora: val('ag-hora'), dias, diaMes, data, tela: tela || '', aba: aba || '' });
  estado.modal = null;
  avisar(m.id ? 'Tarefa salva.' : 'Tarefa colocada na agenda.');
  await carregar(diaAtual());
}));

registrarAcoes({
  'ag-ir': () => { Object.assign(estado, { tela: 'agenda', agendaDia: null, modal: null, menuAberto: false }); desenhar(); },
  'ag-ir-dia': (el) => { estado.agendaDia = el.dataset.id === hoje() ? null : el.dataset.id; estado.tela = 'agenda'; desenhar(); },
  'ag-folga': (el) => executar(async () => {
    let nome = el.dataset.id;
    if (nome) {
      nome = window.prompt('Qual o motivo? (ex.: Feriado municipal, Folga, Férias)', nome);
      if (nome === null || !nome.trim()) return;
    }
    await estado.api.agendaFolga(diaAtual(), nome || '');
    avisar(nome ? `${extenso(diaAtual()).replace(/^./, (c) => c.toUpperCase())} marcado como "${nome.trim()}". As tarefas passam para o próximo dia de trabalho.` : 'O dia voltou a ser de trabalho.');
    await carregar(diaAtual());
  }),
  'ag-dia': (el) => { const n = Number(el.dataset.id); estado.agendaDia = n === 0 ? null : somaDias(diaAtual(), n); desenhar(); },
  'ag-marcar': (el) => executar(async () => {
    const a = estado.agenda; const t = (a?.tarefas || []).find((x) => x.id === Number(el.dataset.id));
    if (!t) return;
    t.feito = !t.feito; desenhar();                       // marca na hora; o banco confirma depois
    try { await estado.api.agendaMarcar(t.id, a.dia, t.feito); } catch (e) { t.feito = !t.feito; desenhar(); throw e; }
  }),
  'ag-abrir': (el) => {
    if (el.dataset.id === 'validade' && el.dataset.aba) estado.vpAba = el.dataset.aba;
    if (el.dataset.id === 'estoque' && el.dataset.aba) estado.esAba = el.dataset.aba;
    Object.assign(estado, { tela: el.dataset.id, sel: null, modal: null, menuAberto: false });
    desenhar();
  },
  'ag-nova': () => abrirModal(null),
  'ag-editar': (el) => abrirModal(Number(el.dataset.id)),
  'ag-fechar': () => { estado.modal = null; desenhar(); },
  'ag-dia-semana': (el) => {
    const m = estado.modal, t = (estado.agenda?.tarefas || []).find((x) => x.id === m.id) || {};
    const d = new Set(m.dias || t.dias || [new Date(diaAtual() + 'T12:00:00').getDay()]); const i = Number(el.dataset.id);
    if (d.has(i)) d.delete(i); else d.add(i);
    m.dias = [...d].sort(); desenhar();
  },
  'ag-excluir': () => executar(async () => {
    if (!confirm('Tirar esta tarefa da agenda? Ela some de todos os dias.')) return;
    await estado.api.agendaExcluir(estado.modal.id);
    estado.modal = null;
    avisar('Tarefa tirada da agenda.');
    await carregar(diaAtual());
  }),
});
