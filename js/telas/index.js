// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=456ded7';
import { telaFinanceiro } from './financeiro.js?v=456ded7';
import { telaCalendario } from './calendario.js?v=456ded7';
import { telaContasFixas } from './contas-fixas.js?v=456ded7';
import { telaContabilidade } from './contabilidade.js?v=456ded7';
import { telaUsuarios } from './usuarios.js?v=456ded7';
import { telaFiliais } from './filiais.js?v=456ded7';
import { telaRecebimento } from './recebimento.js?v=456ded7';
import { telaTransferencias } from './transferencias.js?v=456ded7';
import { telaEntrada } from './entrada.js?v=456ded7';
import { telaValidade } from './validade.js?v=456ded7';
import { telaInicio } from './inicio.js?v=456ded7';
import { telaEstoque } from './estoque.js?v=456ded7';

export const TELAS = [telaInicio, telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaEstoque, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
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
