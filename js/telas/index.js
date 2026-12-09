// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=f50f506';
import { telaFinanceiro } from './financeiro.js?v=f50f506';
import { telaCalendario } from './calendario.js?v=f50f506';
import { telaContasFixas } from './contas-fixas.js?v=f50f506';
import { telaContabilidade } from './contabilidade.js?v=f50f506';
import { telaUsuarios } from './usuarios.js?v=f50f506';
import { telaFiliais } from './filiais.js?v=f50f506';
import { telaRecebimento } from './recebimento.js?v=f50f506';
import { telaTransferencias } from './transferencias.js?v=f50f506';
import { telaEntrada } from './entrada.js?v=f50f506';
import { telaValidade } from './validade.js?v=f50f506';
import { telaInicio } from './inicio.js?v=f50f506';
import { telaAgenda } from './agenda.js?v=f50f506';
import { telaEstoque } from './estoque.js?v=f50f506';
import { telaClientes } from './clientes.js?v=f50f506';
import { estado } from '../nucleo/estado.js?v=f50f506';

export const TELAS = [telaInicio, telaAgenda, telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaEstoque, telaClientes, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
// Cada setor vê só as telas da área dele. Todas as telas: só o gerente
// (papel "gerente": acesso total). Usuários: também o admin do setor.
export const TELAS_DO_SETOR = {
  Recebimento: ['inicio', 'agenda', 'receber', 'transferir', 'validade', 'estoque'],
  Fiscal: ['fiscal', 'entrada', 'contas-fixas', 'agenda'],
  Financeiro: ['financeiro', 'calendario', 'contas-fixas', 'agenda'],
  Contabilidade: ['contabilidade', 'agenda'],
};
const setorPermite = (p, id) => (estado.empresa?.gerencia
  ? id === 'clientes'               // conta de gerência do dono: só o painel de clientes
  : p?.papel === 'gerente'
    || (TELAS_DO_SETOR[p?.setor] || []).includes(id)
    || (id === 'usuarios' && p?.papel === 'admin_setor')
    || id === 'clientes');          // o painel do dono tem regra própria (estado.souDono)
for (const t of TELAS) {
  const regra = t.visivel;
  t.visivel = (p) => setorPermite(p, t.id) && regra(p);
}
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
// Cada setor tem a sua área, só com as telas dele. Quem vê mais de uma área
// (gerente, Fiscal) troca de área no seletor do topo do menu.
export const AREAS = [
  ['cd', 'CD (recebimento e estoque)', ['inicio', 'agenda', 'receber', 'transferir', 'validade', 'estoque', 'entrada']],
  ['fiscal', 'Fiscal', ['fiscal', 'entrada', 'contas-fixas', 'agenda']],
  ['financeiro', 'Financeiro', ['financeiro', 'calendario', 'contas-fixas', 'agenda']],
  ['contabilidade', 'Contabilidade', ['contabilidade', 'agenda']],
  ['admin', 'Administração', ['usuarios', 'filiais', 'clientes']],
];
export const AREA_DO_SETOR = { Recebimento: 'cd', Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade' };

export function telaInicial(perfil) {
  if (estado.empresa?.gerencia) return 'clientes';      // conta de gerência do dono
  let area = null; try { area = localStorage.getItem('duplica-area'); } catch { /* sem armazenamento */ }
  const daArea = AREAS.find(([id]) => id === area)?.[2].find((id) => telasDe(perfil).some((t) => t.id === id));
  if (daArea) return daArea;
  const preferida = telaInicio.visivel(perfil) ? 'inicio'
    : { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
