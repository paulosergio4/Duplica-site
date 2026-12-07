// =====================================================================
// DUPLICA · telas/clientes.js
// Painel do dono: todas as empresas que usam o Duplica, com a situação da
// assinatura (teste, ativo, bloqueado), plano, lojas, valor e "pago até".
// Só aparece para quem está na tabela "donos" (quem vende o Duplica).
// =====================================================================
import { estado } from '../nucleo/estado.js?v=fd25c26';
import { registrarAcoes, registrarFormulario, avisar, executar } from '../nucleo/eventos.js?v=fd25c26';
import { desenhar } from '../nucleo/desenhar.js?v=fd25c26';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=fd25c26';
import { esc, brl, dataBR, hojeISO } from '../util/formato.js?v=fd25c26';

const PLANOS = { boletos: 'Boletos', cd: 'CD', completo: 'Completo' };
const PRECO = { boletos: 99, cd: 199, completo: 279 };       // por loja, por mês (os mesmos da página de vendas; dá para mudar em cada cliente)
const dias = (iso) => (iso ? Math.round((new Date(iso + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5) : null);

async function carregar() {
  estado.clCarregando = true;
  try { estado.clLista = await estado.api.donoEmpresas(); } catch (e) { avisar(e.message, true); estado.clLista = []; }
  estado.clCarregando = false;
  desenhar();
}

function selo(e) {
  if (e.situacao === 'bloqueado') return '<span class="pill p-vencido">Bloqueado</span>';
  if (e.situacao === 'teste') { const d = dias(e.teste_ate); return `<span class="pill ${d < 0 ? 'p-vencido' : 'p-breve'}">${d < 0 ? 'Teste acabou' : `Teste · ${d} ${d === 1 ? 'dia' : 'dias'}`}</span>`; }
  const d = dias(e.pago_ate);
  if (d === null) return '<span class="pill p-visto">Ativo</span>';
  return `<span class="pill ${d < -7 ? 'p-vencido' : d < 0 ? 'p-breve' : d <= 5 ? 'p-esperado' : 'p-visto'}">${d < 0 ? `Venceu há ${-d} d` : `Pago até ${dataBR(e.pago_ate)}`}</span>`;
}

export const telaClientes = {
  id: 'clientes',
  rotulo: () => 'Clientes do Duplica',
  visivel: () => Boolean(estado.souDono),

  render() {
    if (!estado.clLista && !estado.clCarregando) setTimeout(carregar, 0);
    const l = estado.clLista;
    const topo = cabecalho('Dono', 'Clientes do Duplica');
    if (!l) return topo + '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
    const ativos = l.filter((e) => e.situacao === 'ativo');
    const mrr = ativos.reduce((s, e) => s + (Number(e.valor_mensal) || 0), 0);
    const testes = l.filter((e) => e.situacao === 'teste' && dias(e.teste_ate) >= 0).length;
    const atrasados = ativos.filter((e) => dias(e.pago_ate) !== null && dias(e.pago_ate) < 0).length;
    const ed = estado.clEditando && l.find((e) => e.id === estado.clEditando);

    const linhas = l.map((e) => `<div class="u-linha">
      <span class="av" aria-hidden="true">${esc(e.nome.charAt(0))}</span>
      <div class="u-info"><b>${esc(e.nome)}</b>
        <small>código ${esc(e.codigo)}${e.cidade ? ` · ${esc(e.cidade)}` : ''} · ${e.filiais} ${e.filiais === 1 ? 'loja' : 'lojas'} · ${e.pessoas} ${e.pessoas === 1 ? 'pessoa' : 'pessoas'} · ${e.notas_30d} notas em 30 dias</small>
        <small>${e.contato_nome ? esc(e.contato_nome) : ''}${e.contato_telefone ? ` · ${esc(e.contato_telefone)}` : ''}${e.contato_email ? ` · ${esc(e.contato_email)}` : ''}${e.ultimo_uso ? ` · último acesso ${dataBR(String(e.ultimo_uso).slice(0, 10))}` : ''}</small>
        <span class="u-tags">${selo(e)}${e.plano ? `<span class="pill p-breve">${PLANOS[e.plano]}${e.lojas_contratadas ? ` · ${e.lojas_contratadas} lojas` : ''}</span>` : ''}${e.valor_mensal ? `<span class="pill p-visto">${brl(Number(e.valor_mensal))}/mês</span>` : ''}</span></div>
      <span class="u-acoes"><button class="bg" type="button" data-acao="cl-editar" data-id="${e.id}">Assinatura</button>
        ${e.situacao === 'ativo' && e.pago_ate ? `<button class="bg" type="button" data-acao="cl-mais-mes" data-id="${e.id}">+1 mês pago</button>` : ''}</span>
    </div>`).join('');

    const form = ed ? `<form class="form-u" id="form-cliente" novalidate><h2>${esc(ed.nome)}</h2>
        <div class="field"><label for="cl-sit">Situação</label><select class="inp" id="cl-sit">
          ${['teste', 'ativo', 'bloqueado'].map((s) => `<option value="${s}"${ed.situacao === s ? ' selected' : ''}>${{ teste: 'Teste grátis', ativo: 'Ativo (assinante)', bloqueado: 'Bloqueado' }[s]}</option>`).join('')}</select></div>
        <div class="field"><label for="cl-plano">Plano</label><select class="inp" id="cl-plano"><option value="">—</option>
          ${Object.entries(PLANOS).map(([k, v]) => `<option value="${k}"${ed.plano === k ? ' selected' : ''}>${v} (sugestão ${brl(PRECO[k])}/loja)</option>`).join('')}</select></div>
        <div class="field"><label for="cl-lojas">Lojas contratadas</label><input class="inp num" id="cl-lojas" inputmode="numeric" value="${ed.lojas_contratadas ?? ed.filiais ?? ''}"></div>
        <div class="field"><label for="cl-valor">Valor por mês (R$)</label><input class="inp num" id="cl-valor" inputmode="decimal" value="${ed.valor_mensal ?? ''}" placeholder="vazio = plano × lojas"></div>
        <div class="field"><label for="cl-pago">Pago até</label><input class="inp" id="cl-pago" type="date" value="${ed.pago_ate || ''}"></div>
        <div class="field"><label for="cl-teste">Teste grátis até</label><input class="inp" id="cl-teste" type="date" value="${ed.teste_ate || ''}"></div>
        <p style="margin:0;font-size:13px;line-height:1.5;color:var(--terra)">Com a assinatura vencida, o cliente vê um aviso 5 dias antes e o sistema para de gravar 7 dias depois do vencimento.</p>
        <button class="bp" type="submit">Salvar assinatura</button>
        <button class="bg" type="button" data-acao="cl-fechar">Cancelar</button></form>` : '';

    return topo + toastHtml() + `<div class="tr-resumo" style="padding:0;margin-bottom:16px">
        <div><b class="num">${ativos.length}</b><span>assinantes</span></div>
        <div><b class="num">${brl(mrr)}</b><span>por mês</span></div>
        <div><b class="num">${testes}</b><span>em teste${atrasados ? ` · ${atrasados} atrasados` : ''}</span></div>
      </div>
      <div class="users"><section class="secao"><div class="secao-h"><h2>Empresas</h2><span style="font-size:13px;color:var(--terra);font-weight:600">${l.length}</span></div>
        <div class="rolagem">${linhas || vazio('Nenhuma empresa ainda.')}</div></section>${form}</div>`;
  },
};

registrarFormulario('form-cliente', () => executar(async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const plano = v('cl-plano') || null, lojas = Number(v('cl-lojas')) || null;
  let valor = v('cl-valor') ? Number(v('cl-valor').replace(/\./g, '').replace(',', '.')) : null;
  if (valor === null && plano && lojas) valor = PRECO[plano] * lojas;
  await estado.api.donoAtualizarEmpresa(estado.clEditando, { situacao: v('cl-sit'), plano, lojas, valor, pago_ate: v('cl-pago') || null, teste_ate: v('cl-teste') || null });
  estado.clEditando = null; estado.clLista = null;
  avisar('Assinatura salva.');
}));

registrarAcoes({
  'cl-editar': (el) => { estado.clEditando = el.dataset.id; desenhar(); },
  'cl-fechar': () => { estado.clEditando = null; desenhar(); },
  'cl-mais-mes': (el) => executar(async () => {
    const e = estado.clLista.find((x) => x.id === el.dataset.id);
    const d = new Date(e.pago_ate + 'T12:00:00'); d.setMonth(d.getMonth() + 1);
    const novo = d.toLocaleDateString('sv-SE');
    await estado.api.donoAtualizarEmpresa(e.id, { situacao: 'ativo', plano: e.plano, lojas: e.lojas_contratadas, valor: e.valor_mensal, pago_ate: novo, teste_ate: e.teste_ate });
    estado.clLista = null;
    avisar(`${e.nome}: pago até ${dataBR(novo)}.`);
  }),
});
