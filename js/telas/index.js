// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=3508d57';
import { telaFinanceiro } from './financeiro.js?v=3508d57';
import { telaCalendario } from './calendario.js?v=3508d57';
import { telaContasFixas } from './contas-fixas.js?v=3508d57';
import { telaContabilidade } from './contabilidade.js?v=3508d57';
import { telaUsuarios } from './usuarios.js?v=3508d57';
import { telaFiliais } from './filiais.js?v=3508d57';
import { telaRecebimento } from './recebimento.js?v=3508d57';
import { telaTransferencias } from './transferencias.js?v=3508d57';
import { telaEntrada } from './entrada.js?v=3508d57';
import { telaValidade } from './validade.js?v=3508d57';
import { telaInicio } from './inicio.js?v=3508d57';

export const TELAS = [telaInicio, telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
export function telaInicial(perfil) {
  const celular = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 900px)').matches;
  const preferida = (celular || perfil.setor === 'Recebimento') && telaInicio.visivel(perfil) ? 'inicio'
    : { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
