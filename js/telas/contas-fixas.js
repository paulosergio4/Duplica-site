// =====================================================================
// DUPLICA · telas/contas-fixas.js  (aba "Serviços")
// Em cima: as notas de serviço dos últimos 6 meses (NFS-e avulsa e as
// geradas pelos serviços recorrentes), com a situação do boleto.
// Embaixo: os serviços recorrentes (internet, sistema, aluguel...).
// Cadastrou uma vez, o Lócus Fluxo cria sozinho o boleto de cada mês como
// "Não chegou" no começo do mês do vencimento (só o mês corrente), para ninguém esquecer.
// Quem vê: Fiscal, Financeiro e gerente.
// =====================================================================
import { estado, filialDe } from '../nucleo/estado.js?v=2d2589f';
import { registrarAcoes, registrarFormulario, registrarCampo, avisar, executar } from '../nucleo/eventos.js?v=2d2589f';
import { desenhar, recarregar } from '../nucleo/desenhar.js?v=2d2589f';
import { cabecalho, toastHtml, vazio } from '../componentes/comuns.js?v=2d2589f';
import { esc, brl, cnpjFormatado, mascaraCnpj, plural, dataBR } from '../util/formato.js?v=2d2589f';

const numero = (t) => Number(String(t).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const valorBR = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });

// situação da nota de serviço a partir dos boletos dela
function situacao(n) {
  const bs = (n.boletos || []).filter((b) => b.etapa !== 'cancelado');
  if (!bs.length) return ['Lançada · sem boleto', 'p-visto'];
  if (bs.every((b) => b.pago_em)) return ['Paga', 'p-visto'];
  if (bs.every((b) => b.etapa === 'visto')) return ['Visto do financeiro', 'p-visto'];
  if (bs.some((b) => b.etapa === 'esperado')) return ['Boleto não chegou', 'p-breve'];
  return ['Com o financeiro', 'p-breve'];
}

async function carregarServicos() {
  estado.svCarregando = true;
  try { estado.servicos = await estado.api.listarServicos(); }
  catch (e) { avisar(e.message, true); estado.servicos = estado.servicos || []; }
  estado.svCarregando = false;
  desenhar();
}

function secaoNotas() {
  const todas = estado.servicos;
  if (!todas) return '<section class="secao"><p style="padding:20px;margin:0">Carregando…</p></section>';
  const loja = estado.loja && estado.loja !== 'todas' ? estado.loja : null;
  const lista = todas.filter((n) => !loja || n.filial_id === loja);
  const meses = new Map();
  for (const n of lista) { const k = (n.emissao || '').slice(0, 7); if (!meses.has(k)) meses.set(k, []); meses.get(k).push(n); }
  const nomeMes = (k) => { const t = new Date(k + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
  const blocos = [...meses.entries()].map(([k, ns]) => `<div class="secao-h" style="border-top:1px solid var(--linha)"><h3 style="margin:0;font-size:15px">${esc(nomeMes(k))}</h3>
      <span class="num" style="font-size:13px;color:var(--terra)">${plural(ns.length, 'nota', 'notas')} · <b>${brl(ns.reduce((s, n) => s + Number(n.valor || 0), 0))}</b></span></div>
    ${ns.map((n) => { const [t, c] = situacao(n); const venc = (n.boletos || []).map((b) => b.vencimento).filter(Boolean).sort()[0];
      return `<div class="u-linha" style="min-width:720px">
        <span class="av num" aria-hidden="true" title="dia da emissão">${esc((n.emissao || '').slice(8, 10))}</span>
        <div class="u-info"><b>${esc(n.fornecedor || '')}</b><small>${n.tipo === 'recorrente' ? 'Recorrente' : 'NFS'} ${esc(n.numero || '')}${n.descricao ? ' · ' + esc(n.descricao) : ''} · ${esc(filialDe(n.filial_id)?.nome || '')}${venc ? ' · vence ' + dataBR(venc) : ''}</small></div>
        <b class="num" style="width:120px">${brl(n.valor)}</b>
        <span class="pill ${c}" style="width:170px;text-align:center">${t}</span></div>`; }).join('')}`).join('');
  return `<section class="secao"><div class="secao-h"><div><h2>${plural(lista.length, 'nota de serviço', 'notas de serviço')}</h2>
      <small style="color:var(--terra)">Últimos 6 meses, inclusive as que já foram lançadas sem boleto.</small></div>
      <div style="display:flex;gap:8px"><button class="bp" type="button" data-acao="abrir-avulso">Lançar nota de serviço</button>
      <button class="bg" type="button" data-acao="sv-atualizar">Atualizar</button></div></div>
    ${blocos ? `<div class="rolagem">${blocos}</div>` : vazio('Nenhuma nota de serviço nos últimos 6 meses.')}</section>`;
}

export const telaContasFixas = {
  id: 'contas-fixas',
  rotulo: () => 'Serviços',
  visivel: (p) => p.papel === 'gerente' || ['Fiscal', 'Financeiro'].includes(p.setor),

  render() {
    if (!estado.servicos && !estado.svCarregando) setTimeout(carregarServicos, 0);
    const lista = [...(estado.recorrencias || [])].sort((a, b) => (a.ativa === b.ativa ? a.dia - b.dia : a.ativa ? -1 : 1));
    const ed = estado.editandoConta ? lista.find((r) => r.id === estado.editandoConta) : null;
    const erro = estado.erroForm.conta;
    const ativas = lista.filter((r) => r.ativa);
    const totalMes = ativas.reduce((s, r) => s + Number(r.valor), 0);

    const linhas = lista.map((r) => `<div class="u-linha${r.ativa ? '' : ' off'}" style="min-width:720px">
        <span class="av num" aria-hidden="true" title="dia do vencimento">${r.dia}</span>
        <div class="u-info"><b>${esc(r.descricao)}</b><small>${esc(r.fornecedor)}${r.fornecedor_cnpj ? ' · ' + cnpjFormatado(r.fornecedor_cnpj) : ''} · ${esc(filialDe(r.filial_id)?.nome || '')}</small></div>
        <b class="num" style="width:120px">${brl(r.valor)}</b>
        <span class="pill ${r.ativa ? 'p-visto' : 'p-vencido'}">${r.ativa ? `Todo dia ${r.dia === 31 ? 'último' : r.dia}` : 'Pausada'}</span>
        <button class="bg" type="button" data-acao="editar-conta" data-id="${r.id}" style="width:80px">Editar</button>
        <button class="bg" type="button" data-acao="pausar-conta" data-id="${r.id}" style="width:96px">${r.ativa ? 'Pausar' : 'Reativar'}</button>
      </div>`).join('');

    const filiais = estado.filiais.map((f) => `<option value="${f.id}"${ed?.filial_id === f.id ? ' selected' : ''}>${esc(f.nome)}</option>`).join('');

    return cabecalho('Fiscal e Financeiro', 'Serviços') + toastHtml() + secaoNotas()
      + `<div class="users" style="margin-top:16px"><section class="secao"><div class="secao-h"><h2>${plural(ativas.length, 'serviço recorrente', 'serviços recorrentes')}</h2>
          <span style="font-size:13px;color:var(--terra);font-weight:600">por mês: <b class="num">${brl(totalMes)}</b></span></div>
          <p style="margin:0;padding:14px 20px;font-size:13px;line-height:1.5;color:var(--terra);border-bottom:1px solid var(--linha)">O boleto de cada mês aparece sozinho no Fiscal como “Não chegou” quando o mês começa (só o do mês corrente; o do mês que vem aparece quando o mês virar). Pausar não apaga os boletos já criados.</p>
          ${linhas ? `<div class="rolagem">${linhas}</div>` : vazio('Nenhum serviço recorrente ainda. Cadastre ao lado o primeiro (ex.: internet, sistema).')}</section>
        <form class="form-u" id="form-conta" novalidate><h2>${ed ? 'Editar serviço recorrente' : 'Novo serviço recorrente'}</h2>
          <div class="field"><label for="cf-desc">Descrição</label><input class="inp" id="cf-desc" placeholder="ex.: Internet da Matriz" value="${esc(ed?.descricao || '')}"></div>
          <div class="field"><label for="cf-forn">Fornecedor</label><input class="inp" id="cf-forn" placeholder="ex.: Net Telecom" value="${esc(ed?.fornecedor || '')}"></div>
          <div class="field"><label for="cf-cnpj">CNPJ do fornecedor (opcional)</label><input class="inp num" id="cf-cnpj" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00" value="${esc(ed?.fornecedor_cnpj ? cnpjFormatado(ed.fornecedor_cnpj) : '')}"></div>
          <div class="field"><label for="cf-filial">Filial</label><select class="inp" id="cf-filial"><option value="">Escolha…</option>${filiais}</select></div>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
            <div class="field"><label for="cf-valor">Valor (R$)</label><input class="inp num" id="cf-valor" inputmode="decimal" placeholder="0,00" value="${ed ? valorBR(ed.valor) : ''}"></div>
            <div class="field"><label for="cf-dia">Dia do vencimento</label><input class="inp num" id="cf-dia" type="number" min="1" max="31" placeholder="ex.: 10" value="${ed?.dia || ''}"></div>
          </div>
          <p style="margin:0;font-size:12px;color:var(--terra)">Dia 31 = último dia de cada mês. Se o valor mudar, edite aqui: vale para os próximos meses.</p>
          ${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bp" type="submit" style="flex:1">${ed ? 'Salvar alterações' : 'Cadastrar serviço recorrente'}</button>
            ${ed ? '<button class="bg" type="button" data-acao="cancelar-conta" style="height:46px">Cancelar</button>' : ''}</div>
        </form></div>`;
  },
};

registrarAcoes({
  'sv-atualizar': () => executar(carregarServicos),
  'editar-conta': (el) => { estado.editandoConta = el.dataset.id; estado.erroForm.conta = ''; desenhar(); document.getElementById('cf-desc')?.focus(); },
  'cancelar-conta': () => { estado.editandoConta = null; estado.erroForm.conta = ''; desenhar(); },
  'pausar-conta': (el) => executar(async () => {
    const r = estado.recorrencias.find((x) => x.id === el.dataset.id);
    await estado.api.salvarRecorrencia({ ...r, ativa: !r.ativa });
    await recarregar();
    avisar(r.ativa ? `“${r.descricao}” pausada. Não cria mais boletos novos.` : `“${r.descricao}” reativada.`);
  }),
});

registrarCampo('cf-cnpj', (el) => { el.value = mascaraCnpj(el.value); });

registrarFormulario('form-conta', () => executar(async () => {
  const v = (id) => document.getElementById(id).value.trim();
  const dados = { id: estado.editandoConta || null, descricao: v('cf-desc'), fornecedor: v('cf-forn'), fornecedor_cnpj: v('cf-cnpj'),
    filial_id: v('cf-filial'), valor: numero(v('cf-valor')), dia: Number(v('cf-dia')) };
  const erro = !dados.descricao ? 'Informe a descrição (ex.: Internet).' : !dados.fornecedor ? 'Informe o fornecedor.'
    : !dados.filial_id ? 'Escolha a filial.' : !(dados.valor > 0) ? 'Informe o valor (ex.: 199,90).'
    : !(dados.dia >= 1 && dados.dia <= 31) ? 'Dia do vencimento: de 1 a 31.' : '';
  if (erro) { estado.erroForm.conta = erro; desenhar(); return; }
  try { await estado.api.salvarRecorrencia(dados); } catch (e) { estado.erroForm.conta = e.message; desenhar(); return; }
  const novo = !estado.editandoConta;
  estado.erroForm.conta = ''; estado.editandoConta = null;
  const criados = novo ? await estado.api.gerarRecorrentes() : 0;
  await recarregar();
  avisar(novo ? `Serviço recorrente “${dados.descricao}” cadastrado.${criados ? ` ${plural(criados, 'boleto já foi criado', 'boletos já foram criados')} no Fiscal.` : ' O boleto aparece no Fiscal quando chegar o mês do vencimento.'}`
    : `“${dados.descricao}” atualizada.`);
}));
