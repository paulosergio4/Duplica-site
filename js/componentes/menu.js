// =====================================================================
// DUPLICA · componentes/menu.js
// Menu lateral: marca, empresa, telas que a pessoa pode ver e botão Sair.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=508b1dc';
import { NOME_PAPEL } from '../nucleo/regras.js?v=508b1dc';
import { registrarAcoes, registrarCampo } from '../nucleo/eventos.js?v=508b1dc';
import { desenhar } from '../nucleo/desenhar.js?v=508b1dc';
import { telasDe, AREAS, AREA_DO_SETOR } from '../telas/index.js?v=508b1dc';
import { ICONE } from './icones.js?v=508b1dc';
import { esc } from '../util/formato.js?v=508b1dc';
import { temaAtual, alternarTema, LUA, SOL } from '../util/tema.js?v=508b1dc';

// Ícone e grupo de cada tela no menu lateral (PC)
const IC_MENU = {
  inicio: '<path d="M4 11l8-7 8 7v9H4z"/>',
  agenda: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
  receber: '<path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  transferir: '<path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/>',
  validade: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>',
  estoque: '<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4"/><path d="M12 11v10"/>',
  fiscal: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
  entrada: '<path d="M4 12h12"/><path d="M12 8l4 4-4 4"/><path d="M20 4v16"/>',
  financeiro: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  'contas-fixas': '<path d="M4 4v16h16"/><path d="M8 14l3-3 3 3 5-6"/>',
  contabilidade: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h1M14 11h1M9 15h1M14 15h1"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 4.5a3.5 3.5 0 010 7M21 20c0-2.6-1.6-4.8-4-5.6"/>',
  clientes: '<path d="M3 12h18"/><path d="M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/><circle cx="12" cy="12" r="9"/>',
  filiais: '<path d="M3 21h18"/><path d="M5 21V8l7-4 7 4v13"/><path d="M9 21v-6h6v6"/>',
};
const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento: tudo bem */ } };
const lembrado = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

/** Áreas que a pessoa pode ver (só as que têm alguma tela dela) */
function areasDe(p) {
  const minhas = telasDe(p);
  return AREAS.map(([id, nome, ids]) => [id, nome, ids.map((x) => minhas.find((t) => t.id === x)).filter(Boolean)])
    .filter(([, , ts]) => ts.length);
}
/** Área da tela aberta (a escolhida, se a tela está nela) */
export function areaAtual(p) {
  const areas = areasDe(p);
  const tem = (a) => a && a[2].some((t) => t.id === estado.tela);
  const escolhida = areas.find(([id]) => id === (estado.area || lembrado('duplica-area')));
  if (tem(escolhida)) return escolhida;
  const a = areas.find((x) => tem(x) && x[0] === AREA_DO_SETOR[p.setor]) || areas.find(tem) || areas[0];
  if (a) estado.area = a[0];        // fica na área até a pessoa trocar (uma tela de duas áreas não muda a área)
  return a;
}
const icMenu = (id) => `<svg class="nav-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC_MENU[id] || '<circle cx="12" cy="12" r="3"/>'}</svg>`;

export function menuHtml() {
  const p = estado.perfil;
  const botao = (t) => {
    const n = t.contador ? t.contador() : 0;
    return `<button type="button" data-acao="abrir-tela" data-id="${t.id}"${estado.tela === t.id ? ' aria-current="page"' : ''}>
      ${icMenu(t.id)}<span class="nav-rot">${t.rotulo(p)}</span>${n ? `<span class="badge num">${n}</span>` : ''}</button>`;
  };
  const total = p.papel === 'gerente';            // só quem tem acesso total troca de área
  const areas = total ? areasDe(p) : [], area = total ? areaAtual(p) : null;
  const avisosArea = (a) => a[2].reduce((s, t) => s + (t.contador ? t.contador() : 0), 0);
  const seletor = areas.length > 1 ? `<div class="area-sel"><label for="sel-area">Área</label>
      <select id="sel-area" class="inp">${areas.map((a) => { const n = avisosArea(a); return `<option value="${a[0]}"${a[0] === area?.[0] ? ' selected' : ''}>${esc(a[1])}${n && a[0] !== area?.[0] ? ` (${n})` : ''}</option>`; }).join('')}</select></div>` : '';
  const itens = seletor + `<div class="nav-grupo">${(area ? area[2] : telasDe(p)).map(botao).join('')}</div>`;
  const papel = p.papel === 'gerente' ? NOME_PAPEL.gerente : p.setor + (p.papel === 'admin_setor' ? ' · admin do setor' : '');

  const atual = telasDe(p).find((t) => t.id === estado.tela);
  const totalAvisos = telasDe(p).reduce((s, t) => s + (t.contador ? t.contador() : 0), 0);

  // Barra do topo: só aparece em tela estreita (celular / janela pequena).
  // O botão "Menu" abre e fecha a lista de telas. Veja .barra-topo em css/layout.css
  const barra = `<header class="barra-topo">
    <div class="marca">${ICONE.logo(30)}<span>${esc(atual ? atual.rotulo(p) : 'Lócus Fluxo')}</span></div>
    <button class="botao-menu" type="button" data-acao="alternar-menu" aria-expanded="${estado.menuAberto}" aria-controls="menu-principal">
      ${estado.menuAberto ? ICONE.fechar() : ICONE.menu()}<span>Menu</span>${!estado.menuAberto && totalAvisos ? `<span class="badge num">${totalAvisos}</span>` : ''}
    </button></header>`;

  // Celular: abas fixas embaixo (Início, Receber, Transferir, Estoque e Mais, que abre o menu completo)
  const ABAS = [
    ['inicio', 'Início', '<path d="M4 11l8-7 8 7v9H4z"/>'],
    ['receber', 'Receber', '<path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/>'],
    ['transferir', 'Transferir', '<path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/>'],
    ['validade', 'Estoque', '<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4"/><path d="M12 11v10"/>'],
  ].filter(([id]) => telasDe(p).some((t) => t.id === id));
  const ic = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const naAba = ABAS.some(([id]) => id === estado.tela);
  const outros = telasDe(p).filter((t) => !ABAS.some(([id]) => id === t.id)).reduce((s, t) => s + (t.contador ? t.contador() : 0), 0);
  const abas = ABAS.length ? `<nav class="abas-baixo" aria-label="Atalhos">${ABAS.map(([id, rot, d]) => {
      const t = telasDe(p).find((x) => x.id === id); const n = t?.contador ? t.contador() : 0;
      return `<button type="button" data-acao="abrir-tela" data-id="${id}"${estado.tela === id && !estado.menuAberto ? ' aria-current="page"' : ''}>${ic(d)}<span>${rot}</span>${n ? `<i class="num">${n}</i>` : ''}</button>`;
    }).join('')}
    <button type="button" data-acao="alternar-menu" aria-expanded="${estado.menuAberto}"${(!naAba || estado.menuAberto) ? ' aria-current="page"' : ''}>${ic('<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>')}<span>Mais</span>${outros ? `<i class="num">${outros}</i>` : ''}</button></nav>` : '';

  // celular: fundo escuro atrás da gaveta (toque fora fecha) e cabeçalho com "Fechar"
  const fundo = abas && estado.menuAberto ? '<div class="menu-fundo" data-acao="alternar-menu" aria-hidden="true"></div>' : '';
  return `${barra}${abas}${fundo}<nav class="menu${estado.menuAberto ? ' aberto' : ''}" id="menu-principal" aria-label="Menu">
    ${abas ? `<div class="menu-topo"><span class="menu-alca" aria-hidden="true"></span><b>Menu</b>
      <button class="menu-fechar" type="button" data-acao="alternar-menu" aria-label="Fechar o menu">${ICONE.fechar()}</button></div>` : ''}
    <div class="marca marca-menu" style="font-size:20px;padding:0 6px">${ICONE.logo()}Lócus Fluxo</div>
    <div class="empresa"><small>Empresa</small><b>${esc(estado.empresa?.nome || '')}</b></div>
    <div class="nav">${itens}</div>
    <div class="eu"><span class="av" aria-hidden="true">${esc(p.nome.charAt(0))}</span>
      <div><b>${esc(p.nome)}</b><small>${esc(papel)}</small></div>
      <button class="sair" type="button" data-acao="alternar-tema" aria-label="${temaAtual() === 'escuro' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'}" title="${temaAtual() === 'escuro' ? 'Tema claro' : 'Tema escuro'}">${temaAtual() === 'escuro' ? SOL : LUA}</button>
      <button class="sair" type="button" data-acao="sair" aria-label="Sair" title="Sair">${ICONE.sair()}</button></div>
  </nav>`;
}

registrarCampo('sel-area', (el) => {
  const a = areasDe(estado.perfil).find(([id]) => id === el.value);
  if (!a) return;
  estado.area = a[0]; guardar('duplica-area', a[0]);
  Object.assign(estado, { tela: a[2][0].id, sel: null, corrigindo: false, modal: null, menuAberto: false });
  desenhar();
});

registrarAcoes({
  'abrir-tela': (el) => {
    Object.assign(estado, { tela: el.dataset.id, sel: null, corrigindo: false, modal: null, menuAberto: false });
    desenhar();
  },
  'alternar-tema': () => { alternarTema(); desenhar(); },
  'alternar-menu': () => { estado.menuAberto = !estado.menuAberto; desenhar(); },
  sair: async () => {
    await estado.api.sair();
    location.href = '../index.html';
  },
});
