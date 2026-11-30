// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=13b6044';
import { telaFinanceiro } from './financeiro.js?v=13b6044';
import { telaCalendario } from './calendario.js?v=13b6044';
import { telaContasFixas } from './contas-fixas.js?v=13b6044';
import { telaContabilidade } from './contabilidade.js?v=13b6044';
import { telaUsuarios } from './usuarios.js?v=13b6044';
import { telaFiliais } from './filiais.js?v=13b6044';
import { telaRecebimento } from './recebimento.js?v=13b6044';
import { telaTransferencias } from './transferencias.js?v=13b6044';
import { telaEntrada } from './entrada.js?v=13b6044';

export const TELAS = [telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
export function telaInicial(perfil) {
  const preferida = { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
