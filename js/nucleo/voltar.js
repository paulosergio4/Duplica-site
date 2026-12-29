// =====================================================================
// DUPLICA · nucleo/voltar.js
// Botão "voltar" do celular: volta UM passo dentro do Lócus Fluxo, sem sair.
//   1. fecha o que estiver aberto (janela, menu "Mais", detalhes, produto
//      bipado, transferência aberta, conferência...);
//   2. volta para a tela anterior, até a tela inicial;
//   3. na tela inicial, o primeiro "voltar" avisa e o segundo (em até 2,5 s) sai.
// Funciona guardando sempre uma entrada a mais no histórico do navegador.
// =====================================================================
import { estado } from './estado.js?v=289b347';
import { avisar } from './eventos.js?v=289b347';
import { telasDe, telaInicial } from '../telas/index.js?v=289b347';

let pilha = [];          // telas visitadas antes da atual
let ultima = null;       // tela do último desenho
let voltando = false;    // a troca de tela veio do "voltar" (não empilha)
let ultimoToque = 0;
let redesenhar = () => {};

/** Chamado a cada desenho: guarda a tela anterior quando a pessoa troca de tela */
export function notarTela() {
  if (ultima && estado.tela !== ultima && !voltando) {
    pilha = pilha.filter((t) => t !== estado.tela);
    pilha.push(ultima);
    if (pilha.length > 20) pilha.shift();
  }
  ultima = estado.tela;
  voltando = false;
}

/** Fecha a coisa aberta mais "por cima". Devolve true se fechou algo. */
function fecharAlgo() {
  if (estado.modal) { estado.modal = null; return true; }
  if (estado.menuAberto) { estado.menuAberto = false; return true; }
  if (estado.sel) { estado.sel = null; return true; }
  if (estado.tela === 'transferir') {
    if (estado.trBipado) { estado.trBipado = null; estado.trCameraSeguida = false; return true; }
    if (estado.trAberta || estado.trEscolhendo) { estado.trAberta = null; estado.trEscolhendo = false; return true; }
  }
  if (estado.tela === 'validade') {
    if (estado.vpBipado) { estado.vpBipado = null; estado.vpCameraSeguida = false; return true; }
    if (estado.vpAba && estado.vpAba !== 'vencendo') { estado.vpAba = 'vencendo'; return true; }
  }
  if (estado.tela === 'receber' && estado.conferindo) { estado.conferindo = null; return true; }
  if (estado.tela === 'entrada' && estado.entAberta) { estado.entAberta = null; return true; }
  return false;
}

const segurar = () => history.pushState({ duplica: 'app' }, '');

export function ligarVoltar(fn) {
  redesenhar = fn;
  history.replaceState({ duplica: 'base' }, '');
  segurar();
  window.addEventListener('popstate', () => {
    // a câmera aberta fica fora do desenho: o "voltar" fecha ela primeiro
    const camera = document.querySelector('.camera .camera-fechar');
    if (camera) { camera.click(); segurar(); return; }
    if (fecharAlgo()) { segurar(); redesenhar(); return; }
    const visiveis = telasDe(estado.perfil).map((t) => t.id);
    while (pilha.length && !visiveis.includes(pilha[pilha.length - 1])) pilha.pop();
    const inicio = telaInicial(estado.perfil);
    if (pilha.length || estado.tela !== inicio) {
      voltando = true;
      estado.tela = pilha.pop() || inicio;
      if (estado.tela === inicio) pilha = [];
      segurar(); redesenhar(); window.scrollTo(0, 0);
      return;
    }
    const agora = Date.now();
    if (agora - ultimoToque < 2500) { history.back(); return; }   // segundo toque na tela inicial: sai
    ultimoToque = agora;
    segurar();
    avisar('Toque em voltar de novo para sair do Lócus Fluxo.');
  });
}
