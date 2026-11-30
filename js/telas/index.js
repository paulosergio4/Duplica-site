// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=826d6b5';
import { telaFinanceiro } from './financeiro.js?v=826d6b5';
import { telaCalendario } from './calendario.js?v=826d6b5';
import { telaContasFixas } from './contas-fixas.js?v=826d6b5';
import { telaContabilidade } from './contabilidade.js?v=826d6b5';
import { telaUsuarios } from './usuarios.js?v=826d6b5';
import { telaFiliais } from './filiais.js?v=826d6b5';
import { telaRecebimento } from './recebimento.js?v=826d6b5';
import { telaTransferencias } from './transferencias.js?v=826d6b5';
import { telaEntrada } from './entrada.js?v=826d6b5';
import { telaValidade } from './validade.js?v=826d6b5';

export const TELAS = [telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
export function telaInicial(perfil) {
  const preferida = { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
