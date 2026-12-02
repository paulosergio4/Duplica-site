// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=afe4c64';
import { telaFinanceiro } from './financeiro.js?v=afe4c64';
import { telaCalendario } from './calendario.js?v=afe4c64';
import { telaContasFixas } from './contas-fixas.js?v=afe4c64';
import { telaContabilidade } from './contabilidade.js?v=afe4c64';
import { telaUsuarios } from './usuarios.js?v=afe4c64';
import { telaFiliais } from './filiais.js?v=afe4c64';
import { telaRecebimento } from './recebimento.js?v=afe4c64';
import { telaTransferencias } from './transferencias.js?v=afe4c64';
import { telaEntrada } from './entrada.js?v=afe4c64';
import { telaValidade } from './validade.js?v=afe4c64';
import { telaInicio } from './inicio.js?v=afe4c64';
import { telaEstoque } from './estoque.js?v=afe4c64';

export const TELAS = [telaInicio, telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaEstoque, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
// Cada setor vê só as telas da área dele. Todas as telas: só o gerente
// (papel "gerente": o Paulo e o gerente geral). Usuários: também o admin do setor.
export const TELAS_DO_SETOR = {
  Recebimento: ['inicio', 'receber', 'transferir', 'validade', 'estoque'],
  Fiscal: ['fiscal', 'entrada', 'contas-fixas'],
  Financeiro: ['financeiro', 'calendario', 'contas-fixas'],
  Contabilidade: ['contabilidade'],
};
const setorPermite = (p, id) => p?.papel === 'gerente'
  || (TELAS_DO_SETOR[p?.setor] || []).includes(id)
  || (id === 'usuarios' && p?.papel === 'admin_setor');
for (const t of TELAS) {
  const regra = t.visivel;
  t.visivel = (p) => setorPermite(p, t.id) && regra(p);
}
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
// Cada setor tem a sua área, só com as telas dele. Quem vê mais de uma área
// (gerente, Fiscal) troca de área no seletor do topo do menu.
export const AREAS = [
  ['cd', 'CD (recebimento e estoque)', ['inicio', 'receber', 'transferir', 'validade', 'estoque', 'entrada']],
  ['fiscal', 'Fiscal', ['fiscal', 'entrada', 'contas-fixas']],
  ['financeiro', 'Financeiro', ['financeiro', 'calendario', 'contas-fixas']],
  ['contabilidade', 'Contabilidade', ['contabilidade']],
  ['admin', 'Administração', ['usuarios', 'filiais']],
];
export const AREA_DO_SETOR = { Recebimento: 'cd', Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade' };

export function telaInicial(perfil) {
  let area = null; try { area = localStorage.getItem('duplica-area'); } catch { /* sem armazenamento */ }
  const daArea = AREAS.find(([id]) => id === area)?.[2].find((id) => telasDe(perfil).some((t) => t.id === id));
  if (daArea) return daArea;
  const preferida = telaInicio.visivel(perfil) ? 'inicio'
    : { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
