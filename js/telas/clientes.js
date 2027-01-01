// =====================================================================
// DUPLICA · telas/clientes.js
// Painel do dono (quem vende o Lócus Fluxo e o Transfera). Só aparece para quem
// está na tabela "donos". Fica numa conta só do dono (empresa "duplica",
// gerencia = true), fora de qualquer cliente.
//   Aba Clientes:  lista, nova empresa e o detalhe de cada uma (dados,
//                  assinatura, lojas, pessoas, licenças, apagar).
//   Aba Licenças:  licenças do Transfera: emitir, baixar o licenca.lic,
//                  renovar, revogar e reativar.
// =====================================================================
import { estado } from '../nucleo/estado.js?v=508b1dc';
import { registrarAcoes, registrarFormulario, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=508b1dc';
import { desenhar } from '../nucleo/desenhar.js?v=508b1dc';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=508b1dc';
import { esc, brl, dataBR, hojeISO } from '../util/formato.js?v=508b1dc';

const PLANOS = { boletos: 'Boletos', cd: 'CD', completo: 'Completo' };
const PRECO = { boletos: 99, cd: 199, completo: 279 };       // por loja, por mês (os mesmos da página de vendas)
const PLANOS_TF = { trial: 'Teste grátis', essencial: 'Básico', profissional: 'Completo' };
const PRECO_TF = { trial: 0, essencial: 40, profissional: 60 };   // por computador, por mês
const SETORES = ['Fiscal', 'Financeiro', 'Contabilidade', 'Recebimento'];
const dias = (iso) => (iso ? Math.round((new Date(String(iso).slice(0, 10) + 'T12:00:00') - new Date(hojeISO() + 'T12:00:00')) / 864e5) : null);
const cnpjBR = (c) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c || '');
const num = (t) => (String(t ?? '').trim() === '' ? null : Number(String(t).replace(/\./g, '').replace(',', '.')));

async function carregar() {
  estado.clCarregando = true;
  try { estado.clLista = await estado.api.donoEmpresas(); } catch (e) { avisar(e.message, true); estado.clLista = []; }
  estado.clCarregando = false;
  desenhar();
}
async function carregarLicencas() {
  estado.clLicCarregando = true;
  try { estado.clLicencas = await estado.api.donoLicencas(); } catch (e) { avisar(e.message, true); estado.clLicencas = []; }
  estado.clLicCarregando = false;
  desenhar();
}
async function carregarDetalhe(id) {
  estado.clDet = { carregando: true };
  desenhar();
  try { estado.clDet = await estado.api.donoEmpresaDetalhe(id); } catch (e) { avisar(e.message, true); estado.clDet = null; estado.clDetalhe = null; }
  desenhar();
}

function selo(e) {
  if (e.situacao === 'bloqueado') return '<span class="pill p-vencido">Bloqueado</span>';
  if (e.situacao === 'teste') { const d = dias(e.teste_ate); return `<span class="pill ${d < 0 ? 'p-vencido' : 'p-breve'}">${d < 0 ? 'Teste acabou' : `Teste · ${d} ${d === 1 ? 'dia' : 'dias'}`}</span>`; }
  const d = dias(e.pago_ate);
  if (d === null) return '<span class="pill p-visto">Ativo</span>';
  return `<span class="pill ${d < -7 ? 'p-vencido' : d < 0 ? 'p-breve' : d <= 5 ? 'p-esperado' : 'p-visto'}">${d < 0 ? `Venceu há ${-d} d` : `Pago até ${dataBR(e.pago_ate)}`}</span>`;
}
function seloLic(l) {
  if (l.revogada_em) return '<span class="pill p-vencido">Revogada</span>';
  const d = dias(l.expira);
  if (d < 0) return `<span class="pill p-vencido">Venceu em ${dataBR(l.expira)}</span>`;
  return `<span class="pill ${d <= 7 ? 'p-breve' : 'p-visto'}">${d <= 30 ? `Vence em ${d} ${d === 1 ? 'dia' : 'dias'}` : `Até ${dataBR(l.expira)}`}</span>`;
}

const campo = (id, rotulo, valor = '', extra = '') => `<div class="field"><label for="${id}">${rotulo}</label><input class="inp" id="${id}" value="${esc(valor ?? '')}" ${extra}></div>`;

// ------------------------------------------------------------------ telas
export const telaClientes = {
  id: 'clientes',
  rotulo: () => 'Painel do dono',
  visivel: () => Boolean(estado.souDono),

  render() {
    const topo = cabecalho('Dono', 'Painel do dono');
    const aba = estado.clAba === 'licencas' ? 'licencas' : 'clientes';
    const abas = `<div class="tr-abas" role="tablist">
      <button type="button" role="tab" aria-selected="${aba === 'clientes'}" class="${aba === 'clientes' ? 'on' : ''}" data-acao="cl-aba" data-id="clientes">Clientes do Lócus Fluxo</button>
      <button type="button" role="tab" aria-selected="${aba === 'licencas'}" class="${aba === 'licencas' ? 'on' : ''}" data-acao="cl-aba" data-id="licencas">Licenças do Transfera</button></div>`;
    const corpo = aba === 'licencas' ? licencasHtml() : estado.clDetalhe ? detalheHtml() : listaHtml();
    return topo + toastHtml() + moverHtml() + abas + corpo;
  },
};

/** enquanto o painel estiver dentro de um cliente: criar a conta de gerência */
function moverHtml() {
  if (estado.empresa?.gerencia) return '';
  return `<section class="secao cl-mudar"><div class="secao-h"><div><h2>Tirar o painel do ${esc(estado.empresa?.nome || 'cliente')}</h2>
      <small style="color:var(--terra)">Cria uma conta só sua, na empresa <b>duplica</b>, só com este painel. Depois disso ele some daqui.</small></div></div>
    ${estado.clMudar ? `<form class="cl-form" id="form-gerencia" novalidate>
      ${campo('gr-nome', 'Seu nome', estado.perfil?.nome, 'autocomplete="name"')}
      ${campo('gr-usuario', 'Usuário', estado.perfil?.usuario, 'autocomplete="username" autocapitalize="none"')}
      ${campo('gr-senha', 'Senha (mínimo 8)', '', 'type="password" autocomplete="new-password"')}
      ${campo('gr-senha2', 'Repita a senha', '', 'type="password" autocomplete="new-password"')}
      <div class="cl-botoes"><button class="bp" type="submit">Criar minha conta de gerência</button><button class="bg" type="button" data-acao="cl-mudar">Cancelar</button></div></form>`
    : '<div class="cl-botoes" style="padding:0 20px 18px"><button class="bg" type="button" data-acao="cl-mudar">Criar conta de gerência</button></div>'}</section>`;
}

// ------------------------------------------------------------------ lista de clientes
function listaHtml() {
  if (!estado.clLista && !estado.clCarregando) setTimeout(carregar, 0);
  const l = estado.clLista;
  if (!l) return '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
  if (!estado.clLicencas && !estado.clLicCarregando) setTimeout(carregarLicencas, 0);
  const ativos = l.filter((e) => e.situacao === 'ativo');
  const mrr = ativos.reduce((s, e) => s + (Number(e.valor_mensal) || 0), 0);
  const lic = (estado.clLicencas || []).filter((x) => !x.revogada_em && dias(x.expira) >= 0);
  const mrrTf = lic.reduce((s, x) => s + (Number(x.valor_mensal) || 0), 0);
  const testes = l.filter((e) => e.situacao === 'teste' && dias(e.teste_ate) >= 0).length;
  const atrasados = ativos.filter((e) => dias(e.pago_ate) !== null && dias(e.pago_ate) < 0).length;
  const busca = (estado.clBusca || '').trim().toLowerCase();
  const lista = l.filter((e) => !busca || `${e.nome} ${e.codigo} ${e.cidade || ''} ${e.contato_nome || ''}`.toLowerCase().includes(busca));

  const linhas = lista.map((e) => `<div class="u-linha">
      <span class="av" aria-hidden="true">${esc(e.nome.charAt(0))}</span>
      <div class="u-info"><b>${esc(e.nome)}</b>
        <small>código ${esc(e.codigo)}${e.cidade ? ` · ${esc(e.cidade)}` : ''} · ${e.filiais} ${e.filiais === 1 ? 'loja' : 'lojas'} · ${e.pessoas} ${e.pessoas === 1 ? 'pessoa' : 'pessoas'} · ${e.notas_30d} notas em 30 dias</small>
        <small>${e.contato_nome ? esc(e.contato_nome) : ''}${e.contato_telefone ? ` · ${esc(e.contato_telefone)}` : ''}${e.ultimo_uso ? ` · último acesso ${dataBR(String(e.ultimo_uso).slice(0, 10))}` : ' · nunca acessou'}</small>
        <span class="u-tags">${selo(e)}${e.plano ? `<span class="pill p-breve">${PLANOS[e.plano]}${e.lojas_contratadas ? ` · ${e.lojas_contratadas} lojas` : ''}</span>` : ''}${e.valor_mensal ? `<span class="pill p-visto">${brl(Number(e.valor_mensal))}/mês</span>` : ''}</span></div>
      <span class="u-acoes"><button class="bp" type="button" data-acao="cl-abrir" data-id="${e.id}">Abrir</button>
        ${e.situacao === 'ativo' && e.pago_ate ? `<button class="bg" type="button" data-acao="cl-mais-mes" data-id="${e.id}">+1 mês pago</button>` : ''}</span>
    </div>`).join('');

  return `<div class="tr-resumo cl-resumo">
      <div><b class="num">${ativos.length}</b><span>assinantes do Lócus Fluxo</span></div>
      <div><b class="num">${brl(mrr + mrrTf)}</b><span>por mês (${brl(mrr)} Lócus Fluxo + ${brl(mrrTf)} Transfera)</span></div>
      <div><b class="num">${testes}</b><span>em teste${atrasados ? ` · ${atrasados} atrasados` : ''}</span></div>
      <div><b class="num">${lic.length}</b><span>licenças do Transfera ativas</span></div>
    </div>
    <div class="cl-barra"><button class="${estado.clNova ? 'bg' : 'bp'}" type="button" data-acao="cl-nova">${estado.clNova ? 'Fechar' : 'Nova empresa'}</button>
      <input class="inp" id="cl-busca" placeholder="Buscar cliente" value="${esc(estado.clBusca || '')}" autocomplete="off"></div>
    ${estado.clNova ? novaHtml() : ''}
    <section class="secao"><div class="secao-h"><h2>Empresas</h2><span style="font-size:13px;color:var(--terra);font-weight:600">${l.length}</span></div>
      <div class="rolagem">${linhas || vazio(busca ? 'Nenhum cliente com essa busca.' : 'Nenhuma empresa ainda. Toque em "Nova empresa".')}</div></section>`;
}

function novaHtml() {
  const r = (k) => estado.rascunho[k] ?? '';
  const c = (id, rot, extra = '') => `<div class="field"><label for="${id}">${rot}</label><input class="inp" id="${id}" data-rascunho="1" value="${esc(r(id))}" ${extra}></div>`;
  return `<section class="secao"><form class="cl-form" id="form-nova-empresa" novalidate>
      <div class="secao-h" style="padding:0 0 6px;border:0"><h2>Nova empresa</h2></div>
      <fieldset><legend>Empresa</legend>
        ${c('ne-nome', 'Nome', 'placeholder="ex.: Supermercado Bom Preço"')}
        ${c('ne-codigo', 'Código de acesso (para entrar)', 'autocapitalize="none" placeholder="ex.: bompreco"')}
        ${c('ne-cidade', 'Cidade')}
        <div class="field cl-largo"><label for="ne-lojas">Lojas, uma por linha: nome ; CNPJ</label><textarea class="inp" id="ne-lojas" data-rascunho="1" rows="4" placeholder="Matriz ; 12.345.678/0001-90&#10;Loja 2 ; 12.345.678/0002-71">${esc(r('ne-lojas'))}</textarea></div>
      </fieldset>
      <fieldset><legend>Gerente (primeiro acesso)</legend>
        ${c('ne-gnome', 'Nome')}
        ${c('ne-gusuario', 'Usuário', 'autocapitalize="none"')}
        ${c('ne-gsenha', 'Senha provisória', 'autocomplete="off" placeholder="mínimo 6; ele troca no primeiro acesso"')}
        ${c('ne-tel', 'WhatsApp', 'inputmode="tel"')}
        ${c('ne-email', 'E-mail', 'inputmode="email"')}
      </fieldset>
      <fieldset><legend>Assinatura do Lócus Fluxo</legend>
        <div class="field"><label for="ne-sit">Começa como</label><select class="inp" id="ne-sit"><option value="teste">Teste grátis</option><option value="ativo">Ativo (assinante)</option></select></div>
        <div class="field"><label for="ne-dias">Dias de teste</label><input class="inp num" id="ne-dias" inputmode="numeric" value="14"></div>
        <div class="field"><label for="ne-plano">Plano</label><select class="inp" id="ne-plano"><option value="">—</option>${Object.entries(PLANOS).map(([k, v]) => `<option value="${k}">${v} (${brl(PRECO[k])}/loja)</option>`).join('')}</select></div>
        <div class="field"><label for="ne-valor">Valor por mês (R$)</label><input class="inp num" id="ne-valor" inputmode="decimal" placeholder="vazio = plano × lojas"></div>
      </fieldset>
      ${estado.clErro ? `<p class="erro" role="alert" style="margin:0">${esc(estado.clErro)}</p>` : ''}
      <div class="cl-botoes"><button class="bp" type="submit">Criar empresa</button><button class="bg" type="button" data-acao="cl-nova">Cancelar</button></div>
    </form></section>`;
}

// ------------------------------------------------------------------ detalhe de um cliente
function detalheHtml() {
  const d = estado.clDet;
  if (!d || d.carregando) return '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
  const e = d.empresa;
  const voltar = '<div class="cl-barra"><button class="bg" type="button" data-acao="cl-voltar">← Voltar à lista</button></div>';

  const dados = `<section class="secao"><form class="cl-form" id="form-cl-dados" novalidate>
      <div class="secao-h" style="padding:0 0 6px;border:0"><div><h2>${esc(e.nome)}</h2><small style="color:var(--terra)">código de acesso <b>${esc(e.codigo)}</b> · cliente desde ${dataBR(String(e.criado_em).slice(0, 10))}</small></div>${selo(e)}</div>
      <fieldset><legend>Dados</legend>
        ${campo('cd-nome', 'Nome', e.nome)}${campo('cd-cidade', 'Cidade', e.cidade)}
        ${campo('cd-cnome', 'Contato', e.contato_nome)}${campo('cd-ctel', 'WhatsApp', e.contato_telefone, 'inputmode="tel"')}${campo('cd-cemail', 'E-mail', e.contato_email, 'inputmode="email"')}
      </fieldset>
      <div class="cl-botoes"><button class="bp" type="submit">Salvar dados</button>
        ${e.contato_telefone ? `<a class="bg cl-link" href="https://wa.me/55${esc(String(e.contato_telefone).replace(/^55/, ''))}" target="_blank" rel="noopener">Chamar no WhatsApp</a>` : ''}</div>
    </form></section>`;

  const assinatura = `<section class="secao"><form class="cl-form" id="form-cliente" novalidate>
      <div class="secao-h" style="padding:0 0 6px;border:0"><h2>Assinatura do Lócus Fluxo</h2></div>
      <fieldset><legend>Plano e pagamento</legend>
        <div class="field"><label for="cl-sit">Situação</label><select class="inp" id="cl-sit">
          ${['teste', 'ativo', 'bloqueado'].map((s) => `<option value="${s}"${e.situacao === s ? ' selected' : ''}>${{ teste: 'Teste grátis', ativo: 'Ativo (assinante)', bloqueado: 'Bloqueado' }[s]}</option>`).join('')}</select></div>
        <div class="field"><label for="cl-plano">Plano</label><select class="inp" id="cl-plano"><option value="">—</option>
          ${Object.entries(PLANOS).map(([k, v]) => `<option value="${k}"${e.plano === k ? ' selected' : ''}>${v} (${brl(PRECO[k])}/loja)</option>`).join('')}</select></div>
        ${campo('cl-lojas', 'Lojas contratadas', e.lojas_contratadas ?? d.filiais.length, 'inputmode="numeric"')}
        ${campo('cl-valor', 'Valor por mês (R$)', e.valor_mensal ?? '', 'inputmode="decimal" placeholder="vazio = plano × lojas"')}
        ${campo('cl-pago', 'Pago até', e.pago_ate || '', 'type="date"')}
        ${campo('cl-teste', 'Teste grátis até', e.teste_ate || '', 'type="date"')}
      </fieldset>
      <p class="cl-nota">Com a assinatura vencida, o cliente vê um aviso 5 dias antes e o sistema para de gravar 7 dias depois do vencimento. Bloqueado: entra, mas não grava nada.</p>
      <div class="cl-botoes"><button class="bp" type="submit">Salvar assinatura</button>
        ${e.situacao === 'ativo' && e.pago_ate ? `<button class="bg" type="button" data-acao="cl-mais-mes" data-id="${e.id}">+1 mês pago</button>` : ''}</div>
    </form></section>`;

  const ed = estado.clFilialEd;
  const lojas = `<section class="secao"><div class="secao-h"><h2>Lojas</h2><span class="pill p-breve num">${d.filiais.length}</span></div>
      <div class="rolagem">${d.filiais.map((f) => ed === f.id
        ? `<form class="cl-linha-form" id="form-cl-filial" data-id="${f.id}" novalidate>${campo('cf-nome', 'Nome', f.nome)}${campo('cf-cnpj', 'CNPJ', cnpjBR(f.cnpj), 'inputmode="numeric"')}
            <div class="cl-botoes"><button class="bp" type="submit">Salvar</button><button class="bg" type="button" data-acao="cl-filial-ed" data-id="">Cancelar</button></div></form>`
        : `<div class="u-linha"><div class="u-info"><b>${esc(f.nome)}</b><small class="num">${f.cnpj ? `CNPJ ${esc(cnpjBR(f.cnpj))}` : 'sem CNPJ: as notas desta loja não são importadas'}</small></div>
            <span class="u-acoes"><button class="bg" type="button" data-acao="cl-filial-ed" data-id="${f.id}">Editar</button></span></div>`).join('')}
        ${ed === 'nova' ? `<form class="cl-linha-form" id="form-cl-filial" data-id="" novalidate>${campo('cf-nome', 'Nome da loja nova')}${campo('cf-cnpj', 'CNPJ', '', 'inputmode="numeric"')}
            <div class="cl-botoes"><button class="bp" type="submit">Adicionar loja</button><button class="bg" type="button" data-acao="cl-filial-ed" data-id="">Cancelar</button></div></form>`
          : '<div class="cl-botoes" style="padding:12px 20px"><button class="bg" type="button" data-acao="cl-filial-ed" data-id="nova">Adicionar loja</button></div>'}</div></section>`;

  const pessoas = `<section class="secao"><div class="secao-h"><h2>Pessoas</h2><span class="pill p-breve num">${d.pessoas.length}</span></div>
      <div class="rolagem">${d.pessoas.map((p) => `<div class="u-linha${p.ativo ? '' : ' cl-inativo'}">
          <span class="av" aria-hidden="true">${esc((p.nome || '?').charAt(0))}</span>
          <div class="u-info"><b>${esc(p.nome)}</b><small>usuário <b>${esc(p.usuario)}</b> · ${esc(p.setor)} · ${p.papel === 'gerente' ? 'Gerente' : p.papel === 'admin_setor' ? 'Admin do setor' : 'Usuário'}</small>
            <small>${!p.ativo ? 'Desativado' : p.pendente ? 'Aguardando primeiro acesso' : p.ultimo_acesso ? `último acesso ${dataBR(String(p.ultimo_acesso).slice(0, 10))}` : 'nunca acessou'}</small></div>
          <span class="u-acoes"><button class="bg" type="button" data-acao="cl-senha" data-id="${p.id}">Senha nova</button>
            <button class="bg" type="button" data-acao="cl-ativo" data-id="${p.id}" data-ativo="${p.ativo ? '0' : '1'}">${p.ativo ? 'Desativar' : 'Ativar'}</button></span></div>`).join('') || vazio('Ninguém cadastrado.')}</div></section>`;

  const lic = `<section class="secao"><div class="secao-h"><h2>Licenças do Transfera</h2>
        <button class="bp" type="button" data-acao="cl-lic-nova" data-empresa="${e.id}">Emitir licença</button></div>
      <div class="rolagem">${d.licencas.length ? d.licencas.map((x) => linhaLicenca(x)).join('') : vazio('Nenhuma licença do Transfera para este cliente.')}</div></section>`;

  const perigo = `<section class="secao cl-perigo"><div class="secao-h"><h2>Apagar cliente</h2></div>
      <form class="cl-form" id="form-cl-apagar" novalidate>
        <p class="cl-nota">Apaga a empresa inteira: lojas, pessoas, notas, boletos, conferências, estoque. Não tem como desfazer. Para confirmar, digite o código <b>${esc(e.codigo)}</b>.</p>
        ${campo('ca-codigo', 'Código da empresa', '', 'autocapitalize="none" autocomplete="off"')}
        <div class="cl-botoes"><button class="bg cl-btn-perigo" type="submit">Apagar ${esc(e.nome)}</button></div></form></section>`;

  return voltar + dados + assinatura + lojas + pessoas + lic + perigo;
}

// ------------------------------------------------------------------ licenças
function linhaLicenca(x) {
  const mostra = (v, t) => (v ? ` · ${t}` : '');
  return `<div class="u-linha${x.revogada_em ? ' cl-inativo' : ''}">
    <span class="av" aria-hidden="true">T</span>
    <div class="u-info"><b>${esc(x.cliente)}</b>
      <small class="num">licença ${esc(x.id)} · ${PLANOS_TF[x.plano] || esc(x.plano)}${mostra(x.max_lojas, `até ${x.max_lojas} lojas`)}${mostra(x.limite_itens, `${x.limite_itens} itens`)}${x.maquina ? ' · presa a 1 computador' : ''}${x.valor_mensal ? ` · ${brl(Number(x.valor_mensal))}/mês` : ''}</small>
      <small>${x.email ? esc(x.email) : ''}${x.telefone ? ` · ${esc(x.telefone)}` : ''}${x.ultima_consulta ? ` · usou em ${dataBR(String(x.ultima_consulta).slice(0, 10))}` : ''}${x.revogada_motivo ? ` · motivo: ${esc(x.revogada_motivo)}` : ''}${x.obs ? ` · ${esc(x.obs)}` : ''}</small>
      <span class="u-tags">${seloLic(x)}</span></div>
    <span class="u-acoes">
      <button class="bp" type="button" data-acao="cl-lic-baixar" data-id="${esc(x.id)}">Baixar .lic</button>
      <button class="bg" type="button" data-acao="cl-lic-renovar" data-id="${esc(x.id)}" data-dias="31">+1 mês</button>
      <button class="bg" type="button" data-acao="cl-lic-renovar" data-id="${esc(x.id)}" data-dias="366">+1 ano</button>
      ${x.revogada_em ? `<button class="bg" type="button" data-acao="cl-lic-reativar" data-id="${esc(x.id)}">Reativar</button>`
        : `<button class="bg" type="button" data-acao="cl-lic-revogar" data-id="${esc(x.id)}">Revogar</button>`}</span></div>`;
}

function licencasHtml() {
  if (!estado.clLicencas && !estado.clLicCarregando) setTimeout(carregarLicencas, 0);
  if (!estado.clLista && !estado.clCarregando) setTimeout(carregar, 0);
  const l = estado.clLicencas;
  if (!l) return '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
  const ativas = l.filter((x) => !x.revogada_em && dias(x.expira) >= 0);
  const vencendo = ativas.filter((x) => dias(x.expira) <= 30).length;
  const mrr = ativas.reduce((s, x) => s + (Number(x.valor_mensal) || 0), 0);
  const busca = (estado.clLicBusca || '').trim().toLowerCase();
  const lista = l.filter((x) => !busca || `${x.cliente} ${x.id} ${x.email || ''}`.toLowerCase().includes(busca));
  return `<div class="tr-resumo cl-resumo">
      <div><b class="num">${ativas.length}</b><span>ativas</span></div>
      <div><b class="num">${vencendo}</b><span>vencem em 30 dias</span></div>
      <div><b class="num">${l.filter((x) => x.revogada_em).length}</b><span>revogadas</span></div>
      <div><b class="num">${brl(mrr)}</b><span>por mês</span></div>
    </div>
    <div class="cl-barra"><button class="${estado.clLicForm ? 'bg' : 'bp'}" type="button" data-acao="cl-lic-nova" data-empresa="">${estado.clLicForm ? 'Fechar' : 'Emitir licença'}</button>
      <input class="inp" id="cl-lic-busca" placeholder="Buscar cliente ou licença" value="${esc(estado.clLicBusca || '')}" autocomplete="off"></div>
    ${estado.clLicForm ? formLicencaHtml() : ''}
    <section class="secao"><div class="secao-h"><h2>Licenças</h2><span style="font-size:13px;color:var(--terra);font-weight:600">${l.length}</span></div>
      <div class="rolagem">${lista.map(linhaLicenca).join('') || vazio(busca ? 'Nenhuma licença com essa busca.' : 'Nenhuma licença emitida pelo painel ainda.')}</div></section>
    <p class="cl-nota" style="margin:12px 4px">Revogar só bloqueia o programa que consulta o servidor de licenças. Sem essa consulta ligada no Transfera, a licença continua valendo até a data dela.</p>`;
}

function formLicencaHtml() {
  const f = estado.clLicForm;
  const emp = f.empresa_id ? (estado.clLista || []).find((e) => e.id === f.empresa_id) : null;
  return `<section class="secao"><form class="cl-form" id="form-cl-licenca" novalidate>
      <div class="secao-h" style="padding:0 0 6px;border:0"><h2>Emitir licença do Transfera</h2></div>
      <fieldset><legend>Cliente</legend>
        <div class="field"><label for="lc-empresa">Cliente do Lócus Fluxo (opcional)</label><select class="inp" id="lc-empresa"><option value="">— cliente só do Transfera —</option>
          ${(estado.clLista || []).map((e) => `<option value="${e.id}"${e.id === f.empresa_id ? ' selected' : ''}>${esc(e.nome)}</option>`).join('')}</select></div>
        ${campo('lc-cliente', 'Nome na licença', f.cliente ?? emp?.nome ?? '')}
        ${campo('lc-doc', 'CNPJ ou CPF', f.documento ?? cnpjBR(emp?.cnpj || ''), 'inputmode="numeric"')}
        ${campo('lc-email', 'E-mail', f.email ?? emp?.contato_email ?? '', 'inputmode="email"')}
        ${campo('lc-tel', 'WhatsApp', f.telefone ?? emp?.contato_telefone ?? '', 'inputmode="tel"')}
      </fieldset>
      <fieldset><legend>Licença</legend>
        <div class="field"><label for="lc-plano">Plano</label><select class="inp" id="lc-plano">
          ${Object.entries(PLANOS_TF).map(([k, v]) => `<option value="${k}"${(f.plano || 'profissional') === k ? ' selected' : ''}>${v}${PRECO_TF[k] ? ` (${brl(PRECO_TF[k])}/mês)` : ' (7 dias, 30 itens)'}</option>`).join('')}</select></div>
        <div class="field"><label for="lc-dias">Validade</label><select class="inp" id="lc-dias">
          ${[[7, '7 dias'], [31, '1 mês'], [92, '3 meses'], [183, '6 meses'], [366, '1 ano']].map(([n, t]) => `<option value="${n}"${Number(f.dias || 31) === n ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        ${campo('lc-valor', 'Valor por mês (R$)', f.valor ?? '', 'inputmode="decimal" placeholder="vazio = preço do plano"')}
        ${campo('lc-maquina', 'Código do computador (opcional)', f.maquina ?? '', 'autocapitalize="characters" placeholder="prende a licença a um PC"')}
        ${campo('lc-lojas', 'Máx. de lojas de destino', f.lojas ?? '', 'inputmode="numeric" placeholder="vazio = do plano (0 = sem limite)"')}
        ${campo('lc-obs', 'Observação', f.obs ?? '', 'placeholder="ex.: combo com o Lócus Fluxo CD"')}
      </fieldset>
      ${estado.clErro ? `<p class="erro" role="alert" style="margin:0">${esc(estado.clErro)}</p>` : ''}
      <div class="cl-botoes"><button class="bp" type="submit">Emitir e baixar licenca.lic</button><button class="bg" type="button" data-acao="cl-lic-fechar">Cancelar</button></div>
    </form></section>`;
}

function baixarLic(id, token) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([token], { type: 'application/octet-stream' }));
  a.download = 'licenca.lic';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  avisar(`licenca.lic da licença ${id} baixado. Copie para a pasta do Transfera no computador do cliente.`);
}

const lerLojas = (t) => t.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
  const [nome, cnpj] = l.split(/\s*[;|]\s*/);
  return { nome: (nome || '').trim(), cnpj: (cnpj || '').replace(/\D/g, '') };
});
const recarregarDetalhe = () => { const id = estado.clDetalhe; estado.clLista = null; if (id) carregarDetalhe(id); };

// ------------------------------------------------------------------ formulários
registrarFormulario('form-nova-empresa', async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const lojas = lerLojas(v('ne-lojas'));
  const plano = v('ne-plano') || null;
  let valor = num(v('ne-valor'));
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
      `Seu acesso ao Lócus Fluxo (${emp.nome}) foi criado${r?.teste_ate ? `, em teste grátis até ${dataBR(r.teste_ate)}` : ''}. Seguem os dados para entrar:`, '',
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
      'Painel de gerência do Lócus Fluxo (só seu):', '', `Site: ${location.origin}`, `Empresa: ${r.empresa}`, `Usuário: ${r.usuario}`, 'Senha: a que você acabou de criar', '',
      `O painel saiu da conta do ${estado.empresa?.nome || 'cliente'}. Saia e entre de novo com a empresa "${r.empresa}".`].join('\n') };
    estado.tela = 'inicio';
    desenhar();
  } catch (e) { avisar(e.message, true); }
});

registrarFormulario('form-cliente', () => executar(async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const plano = v('cl-plano') || null, lojas = Number(v('cl-lojas')) || null;
  let valor = num(v('cl-valor'));
  if (valor === null && plano && lojas) valor = PRECO[plano] * lojas;
  await estado.api.donoAtualizarEmpresa(estado.clDetalhe, { situacao: v('cl-sit'), plano, lojas, valor, pago_ate: v('cl-pago') || null, teste_ate: v('cl-teste') || null });
  avisar('Assinatura salva.');
  recarregarDetalhe();
}));

registrarFormulario('form-cl-dados', () => executar(async () => {
  const v = (id) => document.getElementById(id).value.trim();
  await estado.api.donoSalvarEmpresa(estado.clDetalhe, { nome: v('cd-nome'), cidade: v('cd-cidade'), contato_nome: v('cd-cnome'), contato_email: v('cd-cemail'), contato_telefone: v('cd-ctel') });
  avisar('Dados salvos.');
  recarregarDetalhe();
}));

registrarFormulario('form-cl-filial', (form) => executar(async () => {
  const id = (form?.dataset?.id ?? document.getElementById('form-cl-filial').dataset.id) || null;
  await estado.api.donoSalvarFilial(estado.clDetalhe, id, document.getElementById('cf-nome').value.trim(), document.getElementById('cf-cnpj').value);
  estado.clFilialEd = null;
  avisar(id ? 'Loja salva.' : 'Loja adicionada.');
  recarregarDetalhe();
}));

registrarFormulario('form-cl-apagar', async () => {
  const e = estado.clDet?.empresa; if (!e) return;
  const cod = document.getElementById('ca-codigo').value.trim().toLowerCase();
  if (cod !== e.codigo) { avisar(`Digite o código "${e.codigo}" para confirmar.`, true); return; }
  try {
    await estado.api.donoApagarEmpresa(e.id, cod);
    estado.clDetalhe = null; estado.clDet = null; estado.clLista = null;
    avisar(`${e.nome} apagada.`);
    desenhar();
  } catch (err) { avisar(err.message, true); }
});

registrarFormulario('form-cl-licenca', async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const plano = v('lc-plano');
  const dados = {
    empresa_id: v('lc-empresa') || null, cliente: v('lc-cliente'), documento: v('lc-doc'), email: v('lc-email'), telefone: v('lc-tel'),
    plano, dias: Number(v('lc-dias')), maquina: v('lc-maquina').toUpperCase(), lojas: v('lc-lojas') === '' ? null : Number(v('lc-lojas')),
    valor: num(v('lc-valor')) ?? (PRECO_TF[plano] || null), obs: v('lc-obs'),
  };
  estado.clErro = '';
  try {
    const r = await estado.api.licenca('emitir', dados);
    baixarLic(r.id, r.token);
    estado.clLicForm = null; estado.clLicencas = null;
    if (estado.clDetalhe) recarregarDetalhe(); else desenhar();
  } catch (e) { estado.clErro = e.message; desenhar(); }
});

registrarCampo('cl-busca', (el) => { estado.clBusca = el.value; desenhar(); });
registrarCampo('cl-lic-busca', (el) => { estado.clLicBusca = el.value; desenhar(); });
// escolher o cliente do Lócus Fluxo preenche nome, CNPJ, e-mail e WhatsApp da licença
registrarCampo('lc-empresa', (el) => {
  const v = (id) => document.getElementById(id)?.value ?? '';
  estado.clLicForm = { plano: v('lc-plano'), dias: v('lc-dias'), valor: v('lc-valor'), maquina: v('lc-maquina'), lojas: v('lc-lojas'), obs: v('lc-obs'), empresa_id: el.value };
  desenhar();
});

// ------------------------------------------------------------------ botões
registrarAcoes({
  'cl-aba': (el) => { estado.clAba = el.dataset.id; estado.clErro = ''; desenhar(); window.scrollTo({ top: 0 }); },
  'cl-nova': () => { estado.clNova = !estado.clNova; estado.clErro = ''; desenhar(); },
  'cl-mudar': () => { estado.clMudar = !estado.clMudar; desenhar(); },
  'cl-abrir': (el) => { estado.clDetalhe = el.dataset.id; estado.clFilialEd = null; carregarDetalhe(el.dataset.id); window.scrollTo({ top: 0 }); },
  'cl-voltar': () => { estado.clDetalhe = null; estado.clDet = null; desenhar(); },
  'cl-filial-ed': (el) => { estado.clFilialEd = el.dataset.id || null; desenhar(); setTimeout(() => document.getElementById('cf-nome')?.focus(), 50); },
  'cl-mais-mes': (el) => executar(async () => {
    const e = (estado.clLista || []).find((x) => x.id === el.dataset.id) || estado.clDet?.empresa;
    const d = new Date(e.pago_ate + 'T12:00:00'); d.setMonth(d.getMonth() + 1);
    const novo = d.toLocaleDateString('sv-SE');
    await estado.api.donoAtualizarEmpresa(e.id, { situacao: 'ativo', plano: e.plano, lojas: e.lojas_contratadas, valor: e.valor_mensal, pago_ate: novo, teste_ate: e.teste_ate });
    estado.clLista = null;
    avisar(`${e.nome}: pago até ${dataBR(novo)}.`);
    if (estado.clDetalhe) recarregarDetalhe();
  }),
  'cl-senha': (el) => {
    const p = estado.clDet?.pessoas.find((x) => x.id === el.dataset.id); if (!p) return;
    const senha = Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000);
    executar(async () => {
      const r = await estado.api.donoSenhaPessoa(p.id, senha);
      estado.modal = { tipo: 'mensagem-acesso', titulo: `Senha nova para ${p.nome}`, texto: [
        `Sua senha do Lócus Fluxo (${estado.clDet.empresa.nome}) foi trocada. Seguem os dados para entrar:`, '',
        `Site: ${location.origin}`, `Empresa: ${r.empresa}`, `Usuário: ${r.usuario}`, `Senha provisória: ${senha}`, '',
        'No primeiro acesso o sistema pede para você criar a sua própria senha.'].join('\n') };
      recarregarDetalhe();
    });
  },
  'cl-ativo': (el) => executar(async () => {
    await estado.api.donoPessoaAtivo(el.dataset.id, el.dataset.ativo === '1');
    avisar(el.dataset.ativo === '1' ? 'Acesso ativado.' : 'Acesso desativado.');
    recarregarDetalhe();
  }),
  'cl-lic-nova': (el) => {
    if (estado.clLicForm && !el.dataset.empresa) { estado.clLicForm = null; desenhar(); return; }
    estado.clLicForm = { empresa_id: el.dataset.empresa || '' };
    estado.clAba = 'licencas'; estado.clErro = '';
    desenhar(); window.scrollTo({ top: 0 });
  },
  'cl-lic-fechar': () => { estado.clLicForm = null; estado.clErro = ''; desenhar(); },
  'cl-lic-baixar': (el) => executar(async () => { const r = await estado.api.licenca('baixar', { id: el.dataset.id }); baixarLic(r.id, r.token); }),
  'cl-lic-renovar': (el) => executar(async () => {
    const r = await estado.api.licenca('renovar', { id: el.dataset.id, dias: Number(el.dataset.dias) });
    estado.clLicencas = null;
    baixarLic(r.id, r.token);
    avisar(`Licença renovada até ${dataBR(r.expira)}. Mande o licenca.lic novo para o cliente.`);
    if (estado.clDetalhe) recarregarDetalhe(); else desenhar();
  }),
  'cl-lic-revogar': (el) => {
    const motivo = window.prompt('Motivo da revogação (aparece para o cliente no Transfera):', 'Assinatura não renovada');
    if (motivo === null) return;
    executar(async () => {
      await estado.api.donoRevogarLicenca(el.dataset.id, motivo || 'Licença desativada pelo fornecedor.');
      estado.clLicencas = null; avisar('Licença revogada.');
      if (estado.clDetalhe) recarregarDetalhe(); else desenhar();
    });
  },
  'cl-lic-reativar': (el) => executar(async () => {
    await estado.api.donoRevogarLicenca(el.dataset.id, null);
    estado.clLicencas = null; avisar('Licença reativada.');
    if (estado.clDetalhe) recarregarDetalhe(); else desenhar();
  }),
});
