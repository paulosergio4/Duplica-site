// =====================================================================
// DUPLICA · telas/clientes.js
// Painel do dono: todas as empresas que usam o Duplica, com a situação da
// assinatura (teste, ativo, bloqueado), plano, lojas, valor e "pago até".
// Só aparece para quem está na tabela "donos" (quem vende o Duplica).
// "Nova empresa" cria o cliente com as lojas e o gerente (senha provisória).
// O painel fica numa conta só do dono (empresa "duplica", gerencia = true),
// fora de qualquer cliente; enquanto estiver dentro de um cliente, aparece
// a opção de criar essa conta e tirar o painel de lá.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=934f8f4';
import { registrarAcoes, registrarFormulario, avisar, executar } from '../nucleo/eventos.js?v=934f8f4';
import { desenhar } from '../nucleo/desenhar.js?v=934f8f4';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=934f8f4';
import { esc, brl, dataBR, hojeISO } from '../util/formato.js?v=934f8f4';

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

    const dentroDeCliente = !estado.empresa?.gerencia;
    const mudar = dentroDeCliente ? `<section class="secao cl-mudar"><div class="secao-h"><div><h2>Tirar o painel do ${esc(estado.empresa?.nome || 'cliente')}</h2>
        <small style="color:var(--terra)">Cria uma conta só sua, na empresa <b>duplica</b>, só com este painel. Depois disso ele some daqui.</small></div></div>
      ${estado.clMudar ? `<form class="cl-form" id="form-gerencia" novalidate>
        <div class="field"><label for="gr-nome">Seu nome</label><input class="inp" id="gr-nome" autocomplete="name" value="${esc(estado.perfil?.nome || '')}"></div>
        <div class="field"><label for="gr-usuario">Usuário</label><input class="inp" id="gr-usuario" autocomplete="username" autocapitalize="none" value="${esc(estado.perfil?.usuario || '')}"></div>
        <div class="field"><label for="gr-senha">Senha (mínimo 8)</label><input class="inp" id="gr-senha" type="password" autocomplete="new-password"></div>
        <div class="field"><label for="gr-senha2">Repita a senha</label><input class="inp" id="gr-senha2" type="password" autocomplete="new-password"></div>
        <div class="cl-botoes"><button class="bp" type="submit">Criar minha conta de gerência</button><button class="bg" type="button" data-acao="cl-mudar">Cancelar</button></div></form>`
      : '<div class="cl-botoes" style="padding:0 20px 18px"><button class="bg" type="button" data-acao="cl-mudar">Criar conta de gerência</button></div>'}</section>` : '';

    const nova = estado.clNova ? `<section class="secao"><form class="cl-form" id="form-nova-empresa" novalidate>
        <div class="secao-h" style="padding:0 0 6px;border:0"><h2>Nova empresa</h2></div>
        <fieldset><legend>Empresa</legend>
          <div class="field"><label for="ne-nome">Nome</label><input class="inp" id="ne-nome" data-rascunho="1" value="${esc(estado.rascunho['ne-nome'] ?? '')}" placeholder="ex.: Supermercado Bom Preço"></div>
          <div class="field"><label for="ne-codigo">Código de acesso (para entrar)</label><input class="inp" id="ne-codigo" data-rascunho="1" autocapitalize="none" value="${esc(estado.rascunho['ne-codigo'] ?? '')}" placeholder="ex.: bompreco"></div>
          <div class="field"><label for="ne-cidade">Cidade</label><input class="inp" id="ne-cidade" data-rascunho="1" value="${esc(estado.rascunho['ne-cidade'] ?? '')}"></div>
          <div class="field cl-largo"><label for="ne-lojas">Lojas, uma por linha: nome ; CNPJ</label><textarea class="inp" id="ne-lojas" data-rascunho="1" rows="4" placeholder="Matriz ; 12.345.678/0001-90&#10;Loja 2 ; 12.345.678/0002-71">${esc(estado.rascunho['ne-lojas'] ?? '')}</textarea></div>
        </fieldset>
        <fieldset><legend>Gerente (primeiro acesso)</legend>
          <div class="field"><label for="ne-gnome">Nome</label><input class="inp" id="ne-gnome" data-rascunho="1" value="${esc(estado.rascunho['ne-gnome'] ?? '')}"></div>
          <div class="field"><label for="ne-gusuario">Usuário</label><input class="inp" id="ne-gusuario" data-rascunho="1" autocapitalize="none" value="${esc(estado.rascunho['ne-gusuario'] ?? '')}"></div>
          <div class="field"><label for="ne-gsenha">Senha provisória</label><input class="inp" id="ne-gsenha" data-rascunho="1" autocomplete="off" value="${esc(estado.rascunho['ne-gsenha'] ?? '')}" placeholder="mínimo 6; ele troca no primeiro acesso"></div>
          <div class="field"><label for="ne-tel">WhatsApp</label><input class="inp" id="ne-tel" data-rascunho="1" inputmode="tel" value="${esc(estado.rascunho['ne-tel'] ?? '')}"></div>
          <div class="field"><label for="ne-email">E-mail</label><input class="inp" id="ne-email" data-rascunho="1" inputmode="email" value="${esc(estado.rascunho['ne-email'] ?? '')}"></div>
        </fieldset>
        <fieldset><legend>Assinatura</legend>
          <div class="field"><label for="ne-sit">Começa como</label><select class="inp" id="ne-sit"><option value="teste">Teste grátis</option><option value="ativo">Ativo (assinante)</option></select></div>
          <div class="field"><label for="ne-dias">Dias de teste</label><input class="inp num" id="ne-dias" inputmode="numeric" value="14"></div>
          <div class="field"><label for="ne-plano">Plano</label><select class="inp" id="ne-plano"><option value="">—</option>${Object.entries(PLANOS).map(([k, v]) => `<option value="${k}">${v} (${brl(PRECO[k])}/loja)</option>`).join('')}</select></div>
          <div class="field"><label for="ne-valor">Valor por mês (R$)</label><input class="inp num" id="ne-valor" inputmode="decimal" placeholder="vazio = plano × lojas"></div>
        </fieldset>
        ${estado.clErro ? `<p class="erro" role="alert" style="margin:0">${esc(estado.clErro)}</p>` : ''}
        <div class="cl-botoes"><button class="bp" type="submit">Criar empresa</button><button class="bg" type="button" data-acao="cl-nova">Cancelar</button></div>
      </form></section>` : '';

    return topo + toastHtml() + mudar + `<div class="tr-acoes" style="margin:0 0 14px;justify-content:flex-start">
        <button class="${estado.clNova ? 'bg' : 'bp'}" type="button" data-acao="cl-nova">${estado.clNova ? 'Fechar' : 'Nova empresa'}</button></div>${nova}
      <div class="tr-resumo" style="padding:0;margin-bottom:16px">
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

const lerLojas = (t) => t.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
  const [nome, cnpj] = l.split(/\s*[;|]\s*/);
  return { nome: (nome || '').trim(), cnpj: (cnpj || '').replace(/\D/g, '') };
});

registrarFormulario('form-nova-empresa', async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const lojas = lerLojas(v('ne-lojas'));
  const plano = v('ne-plano') || null;
  let valor = v('ne-valor') ? Number(v('ne-valor').replace(/\./g, '').replace(',', '.')) : null;
  if (valor === null && plano) valor = PRECO[plano] * lojas.length;
  const g = { nome: v('ne-gnome'), usuario: v('ne-gusuario').toLowerCase(), senha: v('ne-gsenha') };
  const emp = { nome: v('ne-nome'), codigo: v('ne-codigo').toLowerCase(), cidade: v('ne-cidade'), contato_nome: g.nome, contato_telefone: v('ne-tel'), contato_email: v('ne-email') };
  estado.clErro = '';
  try {
    const r = await estado.api.donoCriarEmpresa({ empresa: emp, filiais: lojas, gerente: g,
      assinatura: { situacao: v('ne-sit'), dias_teste: Number(v('ne-dias')) || 14, plano, lojas: lojas.length, valor } });
    ['ne-nome', 'ne-codigo', 'ne-cidade', 'ne-lojas', 'ne-gnome', 'ne-gusuario', 'ne-gsenha', 'ne-tel', 'ne-email'].forEach((k) => delete estado.rascunho[k]);
    estado.clNova = false; estado.clLista = null;
    estado.modal = { tipo: 'mensagem-acesso', titulo: `${emp.nome} criada`, texto: [
      `Seu acesso ao Duplica (${emp.nome}) foi criado${r?.teste_ate ? `, em teste grátis até ${dataBR(r.teste_ate)}` : ''}. Seguem os dados para entrar:`, '',
      `Site: ${location.origin}`, `Empresa: ${r?.empresa || emp.codigo}`, `Usuário: ${g.usuario}`, `Senha provisória: ${g.senha}`, '',
      'No primeiro acesso o sistema pede para você criar a sua própria senha. Depois é só cadastrar as pessoas de cada setor em Usuários.'].join('\n') };
    desenhar();
  } catch (e) { estado.clErro = e.message; desenhar(); }
});

registrarFormulario('form-gerencia', async () => {
  const v = (id) => document.getElementById(id).value;
  if (v('gr-senha') !== v('gr-senha2')) { avisar('As duas senhas não são iguais.', true); return; }
  try {
    const r = await estado.api.donoCriarGerencia({ nome: v('gr-nome').trim(), usuario: v('gr-usuario').trim().toLowerCase(), senha: v('gr-senha') });
    estado.souDono = false; estado.clMudar = false;
    estado.modal = { tipo: 'mensagem-acesso', titulo: 'Conta de gerência criada', texto: [
      'Painel de gerência do Duplica (só seu):', '', `Site: ${location.origin}`, `Empresa: ${r.empresa}`, `Usuário: ${r.usuario}`, 'Senha: a que você acabou de criar', '',
      `O painel de clientes saiu da conta do ${estado.empresa?.nome || 'cliente'}. Saia e entre de novo com a empresa "${r.empresa}".`].join('\n') };
    estado.tela = 'inicio';
    desenhar();
  } catch (e) { avisar(e.message, true); }
});

registrarAcoes({
  'cl-nova': () => { estado.clNova = !estado.clNova; estado.clErro = ''; desenhar(); },
  'cl-mudar': () => { estado.clMudar = !estado.clMudar; desenhar(); },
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
