// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=641cb6e';
import { telaFinanceiro } from './financeiro.js?v=641cb6e';
import { telaCalendario } from './calendario.js?v=641cb6e';
import { telaContasFixas } from './contas-fixas.js?v=641cb6e';
import { telaContabilidade } from './contabilidade.js?v=641cb6e';
import { telaUsuarios } from './usuarios.js?v=641cb6e';
import { telaFiliais } from './filiais.js?v=641cb6e';
import { telaRecebimento } from './recebimento.js?v=641cb6e';
import { telaTransferencias } from './transferencias.js?v=641cb6e';
import { telaEntrada } from './entrada.js?v=641cb6e';
import { telaValidade } from './validade.js?v=641cb6e';
import { telaInicio } from './inicio.js?v=641cb6e';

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
