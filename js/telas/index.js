// =====================================================================
// DUPLICA · telas/index.js
// Lista das telas, na ordem em que aparecem no menu.
// Para criar uma tela nova: copie um arquivo desta pasta, mude o "id",
// "rotulo", "visivel" e "render", e acrescente aqui.
// =====================================================================
import { telaFiscal } from './fiscal.js?v=f6cf5b0';
import { telaFinanceiro } from './financeiro.js?v=f6cf5b0';
import { telaCalendario } from './calendario.js?v=f6cf5b0';
import { telaContasFixas } from './contas-fixas.js?v=f6cf5b0';
import { telaContabilidade } from './contabilidade.js?v=f6cf5b0';
import { telaUsuarios } from './usuarios.js?v=f6cf5b0';
import { telaFiliais } from './filiais.js?v=f6cf5b0';
import { telaRecebimento } from './recebimento.js?v=f6cf5b0';
import { telaTransferencias } from './transferencias.js?v=f6cf5b0';
import { telaEntrada } from './entrada.js?v=f6cf5b0';
import { telaValidade } from './validade.js?v=f6cf5b0';
import { telaInicio } from './inicio.js?v=f6cf5b0';

export const TELAS = [telaInicio, telaFiscal, telaRecebimento, telaEntrada, telaTransferencias, telaValidade, telaFinanceiro, telaCalendario, telaContasFixas, telaContabilidade, telaUsuarios, telaFiliais];

/** Telas que a pessoa logada pode ver */
export const telasDe = (perfil) => TELAS.filter((t) => t.visivel(perfil));

/** Tela que abre ao entrar, conforme o setor */
export function telaInicial(perfil) {
  const preferida = telaInicio.visivel(perfil) ? 'inicio'
    : { Fiscal: 'fiscal', Financeiro: 'financeiro', Contabilidade: 'contabilidade', Recebimento: 'receber' }[perfil.setor];
  return telasDe(perfil).find((t) => t.id === preferida)?.id || telasDe(perfil)[0]?.id;
}
