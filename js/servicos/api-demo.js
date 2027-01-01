// =====================================================================
// DUPLICA · servicos/api-demo.js
// MODO DEMONSTRAÇÃO: imita o banco usando o navegador (localStorage).
// Serve para testar as telas sem Supabase. Os dados são de exemplo.
// As regras de permissão aqui são as MESMAS do banco (sql/02_funcoes.sql).
//
// Lista de funções da API (a versão Supabase tem as mesmas):
//   entrar(empresa, usuario, senha)   sair()          sessao()
//   trocarSenha(nova)                 carregarTudo()  historico(boletoId)
//   importarNota(dados)               avancar(ids, pessoa)            receberDireto(ids, origem, pessoa)
//   corrigir(id, motivo)              salvarAnotacao(id, texto)       cancelar(ids, motivo)
//   enviarFoto(id, arquivo)           urlFoto(caminho)
//   criarUsuario(dados)               atualizarPessoa(id, mudancas)     editarUsuario(dados)
//   salvarFilial(nome, cnpj)          renomearFilial(id, novoNome)
//   lancarAvulso(dados)               salvarRecorrencia(dados)        gerarRecorrentes()   listarServicos()
// =====================================================================
import { soDigitos, normalizarLogin } from '../util/formato.js?v=508b1dc';
import { dvChave } from '../util/chave.js?v=508b1dc';

const CHAVE = 'duplica-demo-v2';
const SESSAO = 'duplica-demo-sessao';
const id = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

/** Data daqui a N dias (para os exemplos ficarem sempre "atuais") */
function emDias(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const agora = () => new Date().toISOString();
const fotosDemo = new Map();   // fotos de boleto (só na memória)

// ------------------------- dados de exemplo -------------------------
function dadosIniciais() {
  const emp = { id: 'emp1', nome: 'Mercado Bom Preço (exemplo)', codigo: 'demo', cidade: 'Sua cidade', recebimento_desde: emDias(-12), situacao: 'ativo', loja_cd: 3 };
  const filiais = [
    ['Loja 1 · Centro', '11222333000181'], ['Loja 2 · Bairro Novo', '11222333000262'], ['Loja 3 · Matriz', '11222333000343'],
    ['Loja 4 · Jardim', '11222333000424'], ['Loja 5 · Popular', '11222333000505'], ['Loja 6 · Avenida', null],
  ].map(([nome, cnpj], i) => ({ id: 'f' + (i + 1), nome, cnpj, ordem: i + 1 }));

  const perfis = [
    ['gerente', 'Ana (gerente)', 'Fiscal', 'gerente', false],
    ['financeiro', 'Rafaela (financeiro)', 'Financeiro', 'admin_setor', false],
    ['lucia', 'Lúcia (exemplo)', 'Financeiro', 'usuario', false],
    ['fiscal', 'Maria (fiscal)', 'Fiscal', 'usuario', false],
    ['joao', 'João (exemplo)', 'Fiscal', 'usuario', true],
    ['cd', 'Carlos (CD)', 'Recebimento', 'usuario', false],
  ].map(([usuario, nome, setor, papel, pendente]) =>
    ({ id: 'u-' + usuario, usuario, nome, setor, papel, pendente, ativo: true, senha: '123456' }));

  const notas = [], boletos = [], historico = [];
  // [numero, fornecedor, filial, [ [diasParaVencer, valor, etapa], ... ]]
  const exemplo = [
    ['48213', 'Laticínios Serra Azul', 'f3', [[-2, 1620, 'visto'], [12, 1620, 'chegou'], [26, 1620, 'esperado']]],
    ['9921', 'Distribuidora Vale Verde', 'f2', [[-1, 1159.2, 'esperado'], [13, 1159.2, 'esperado']]],
    ['157430', 'Bebidas Rio Pará', 'f1', [[2, 3235, 'enviado'], [16, 3235, 'chegou'], [30, 3235, 'chegou'], [44, 3235, 'chegou']]],
    ['3307', 'Panificadora Trigo Bom', 'f5', [[3, 845.9, 'esperado']]],
    ['77102', 'Higiene Total Atacado', 'f4', [[4, 1575, 'enviado'], [34, 1575, 'esperado']]],
    ['210554', 'Refrigerantes Vale do Pará', 'f6', [[11, 1800, 'esperado'], [25, 1800, 'esperado'], [39, 1800, 'esperado']]],
    ['210561', 'Refrigerantes Vale do Pará', 'f3', [[11, 2400, 'enviado'], [25, 2400, 'enviado'], [39, 2400, 'enviado']]],
  ];
  exemplo.forEach(([numero, fornecedor, filial_id, parcelas], k) => {
    const base = ('3126' + '11' + String(k + 1).padStart(14, '0') + '55001' + numero.padStart(9, '0') + '1' + '12345678').slice(0, 43);
    const nota = { id: 'n' + k, filial_id, numero, serie: '1', fornecedor, chave: base + dvChave(base),
      emissao: emDias(-4 - k * 3), valor: parcelas.reduce((s, p) => s + p[1], 0) };
    notas.push(nota);
    parcelas.forEach(([dias, valor, etapa], i) => {
      const b = { id: `b${k}-${i}`, nota_id: nota.id, parcela: i + 1, total_parcelas: parcelas.length,
        vencimento: emDias(dias), valor, etapa, anotacao: null, foto_path: null };
      if (etapa !== 'esperado') Object.assign(b, { recebido_por: 'Maria (exemplo)', chegou_marcado_por: 'Ana (gerente)', chegou_em: agora() });
      if (etapa === 'enviado' || etapa === 'visto') Object.assign(b, { enviado_por: 'Ana (gerente)', enviado_em: agora() });
      if (etapa === 'visto') Object.assign(b, { entregue_por: 'Ana (gerente)', visto_por: 'Rafaela (financeiro)', visto_em: agora() });
      boletos.push(b);
      if (b.chegou_em) historico.push({ boleto_id: b.id, acao: 'Chegou', detalhe: 'recebido por Maria (exemplo)', feito_por_nome: 'Ana (gerente)', feito_em: agora() });
      if (b.enviado_em) historico.push({ boleto_id: b.id, acao: 'Enviado ao financeiro', detalhe: null, feito_por_nome: 'Ana (gerente)', feito_em: agora() });
      if (b.visto_em) historico.push({ boleto_id: b.id, acao: 'Visto do financeiro', detalhe: 'entregue por Ana (gerente)', feito_por_nome: 'Rafaela (financeiro)', feito_em: agora() });
    });
  });
  // ---- CD: cadastro, estoque das lojas, validades, perdas e uma transferência ----
  const prods = [
    ['26604', 'DETERG YPE NEUTRO 500ML', 'UN', '7896098900208', 'CX', 24, 4.39, 2.61],
    ['76791', 'AGUA SANIT Q BOA 1LT', 'LT', '7896094900011', 'CX', 12, 4.99, 2.95],
    ['43656', 'ARROZ CODIL PLUS T1 5KG', 'UN', '7896259410133', 'FD', 6, 27.9, 21.4],
    ['17770', 'DESINF STA CLARA HERBAL 2L', 'UN', '7898054260127', 'CX', 6, 9.98, 6.1],
    ['239', 'SC JILO', 'KG', null, null, null, 9.99, 6.43],
    ['581', 'SC BANANA PRATA', 'KG', null, null, null, 2.98, 2.1],
    ['154', 'SC CENOURA', 'KG', null, null, null, 4.98, 3.73],
    ['31877', 'IOGURTE NATURAL 170G', 'UN', '7891000100103', 'CX', 24, 3.49, 2.05],
  ];
  const produtos = {}, produtoEans = {};
  prods.forEach(([item, descricao, unidade, ean, un_compra, fator]) => { produtos[item] = { descricao, unidade, un_compra, fator, min_validade: null }; if (ean) produtoEans[ean] = item; });
  const estq = { 26604: [30, 63, 162, 496, 24, 137], 76791: [31, 82, 1049, 474, 6, 63], 43656: [2, 9, 178, 135, 2, 64], 17770: [6, 0, -3, 79, 0, 0],
    239: [12, 8, 21, 15, 4, -2], 581: [40, 33, 120, 88, 25, 17], 154: [9, 6, -4, 11, 3, 5], 31877: [0, 12, -6, 48, 10, -1] };
  const estoque = [];
  prods.forEach(([item, descricao, unidade, ean, , , pv, custo]) => estq[item].forEach((q, k) => estoque.push({ loja: k + 1, item, descricao, ean: ean || null, unidade, quantidade: q, custo, pr_venda: pv, ult_venda: emDias(-1), ult_compra: emDias(-9), atualizado_em: agora() })));
  const validades = [
    { id: 1, filial_id: 'f3', codigo: '7891000100103', item: '31877', descricao: 'IOGURTE NATURAL 170G', validade: emDias(4), lote: 'L2311', quantidade: 48, situacao: 'ativo', criado_por: 'Carlos (CD)', criado_em: agora(), fornecedor: 'Laticínios Serra Azul' },
    { id: 2, filial_id: 'f3', codigo: '7896098900208', item: '26604', descricao: 'DETERG YPE NEUTRO 500ML', validade: emDias(160), lote: 'A45', quantidade: 96, situacao: 'ativo', criado_por: 'Carlos (CD)', criado_em: agora() },
    { id: 3, filial_id: 'f4', codigo: '7891000100103', item: '31877', descricao: 'IOGURTE NATURAL 170G', validade: emDias(-1), lote: 'L2290', quantidade: 6, situacao: 'ativo', criado_por: 'Carlos (CD)', criado_em: agora() },
  ];
  const perdas = [
    { id: 1, filial_id: 'f4', codigo: '239', item: '239', descricao: 'SC JILO', quantidade: 3.182, motivo: 'deterioracao', custo_unit: 6.43, criado_por: 'Carlos (CD)', criado_em: agora(), etiqueta: '2000023031799', valor_etiqueta: 31.79 },
    { id: 2, filial_id: 'f4', codigo: '581', item: '581', descricao: 'SC BANANA PRATA', quantidade: 9.435, motivo: 'deterioracao', custo_unit: 2.1, criado_por: 'Carlos (CD)', criado_em: agora(), etiqueta: '2000058028122', valor_etiqueta: 28.12 },
    { id: 3, filial_id: 'f3', codigo: '7891000100103', item: '31877', descricao: 'IOGURTE NATURAL 170G', quantidade: 6, motivo: 'vencido', custo_unit: 2.05, criado_por: 'Carlos (CD)', criado_em: agora() },
  ];
  const transferencias = [{ id: 1, destino_id: 'f5', situacao: 'enviada', criado_perfil: 'u-cd', criado_por: 'Carlos (CD)', criado_em: agora(), enviado_em: agora() }];
  const transfItens = [
    { id: 1, transferencia_id: 1, codigo: '7896098900208', item: '26604', descricao: 'DETERG YPE NEUTRO 500ML', quantidade: 24 },
    { id: 2, transferencia_id: 1, codigo: '7896094900011', item: '76791', descricao: 'AGUA SANIT Q BOA 1LT', quantidade: 24 },
  ];
  return { empresa: emp, filiais, perfis, notas, boletos, historico, recorrencias: [], geradas: {},
    produtos, produtoEans, estoque, validades, perdas, transferencias, transfItens, seqVal: 3, seqTransf: 1, seqPerda: 3, seqTI: 2 };
}

// ------------------------- guardar / ler ----------------------------
let db = null;
function carregar() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(CHAVE)); } catch { db = null; }
  if (!db) { db = dadosIniciais(); salvar(); }
  return db;
}
function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(db)); } catch { /* sem storage: fica só na memória */ } }
function eu() {
  let uid = null;
  try { uid = sessionStorage.getItem(SESSAO); } catch { /* ignore */ }
  const p = carregar().perfis.find((x) => x.id === uid);
  if (!p) throw new Error('Faça login novamente.');
  if (!p.ativo) throw new Error('Seu acesso foi desativado. Fale com o gerente.');
  return p;
}
const semSenha = ({ senha, ...resto }) => resto;
let ouvintes = [];           // demo: avisos de "nota bipada" (no Supabase é o Realtime)
const fotosNaMemoria = {}; // no modo demo a foto não é salva de verdade

// ------------------------------ API ---------------------------------
export const apiDemo = {
  demo: true,

  async entrar(empresa, usuario, senha) {
    const d = carregar();
    if (normalizarLogin(empresa).replace(/[._-]/g, '') !== d.empresa.codigo) throw new Error('Empresa não encontrada. Na demonstração, use "demo".');
    const p = d.perfis.find((x) => x.usuario === normalizarLogin(usuario));
    if (!p || (!p.pendente && p.senha !== senha && senha !== '123456')) throw new Error('Usuário ou senha incorretos.');
    if (!p.ativo) throw new Error('Este acesso foi desativado. Fale com o gerente.');
    try { sessionStorage.setItem(SESSAO, p.id); } catch { /* ignore */ }
    return semSenha(p);
  },

  async sair() { try { sessionStorage.removeItem(SESSAO); } catch { /* ignore */ } },

  async sessao() {
    try { return { perfil: semSenha(eu()), empresa: carregar().empresa }; } catch { return null; }
  },

  async trocarSenha(nova) {
    const p = eu();
    if (nova.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
    p.senha = nova; p.pendente = false; salvar();
  },

  async carregarTudo() {
    eu();
    const d = carregar();
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0); hoje.setDate(hoje.getDate() - 45);
    const recebimentos = (d.recebimentos || []).filter((r) => new Date(r.feito_em) >= hoje).sort((a, b) => (a.feito_em < b.feito_em ? 1 : -1));
    return { empresa: d.empresa, filiais: d.filiais, perfis: d.perfis.map(semSenha), notas: d.notas, boletos: d.boletos, recorrencias: d.recorrencias || [], recebimentos, conferencia: await this.resumoConferencia() };   // (no demo, notas já traz as sem boleto)
  },

  async relatorio(de, ate, campo = 'vencimento') {
    eu();
    const d = carregar();
    return d.boletos.map((b) => ({ ...b, nota: d.notas.find((n) => n.id === b.nota_id) }))
      .filter((b) => { const v = campo === 'emissao' ? b.nota?.emissao : b.vencimento; return v && v >= de && v <= ate; })
      .sort((a, b) => ((a.vencimento || '') < (b.vencimento || '') ? -1 : 1));
  },

  async historico(boletoId) {
    return carregar().historico.filter((h) => h.boleto_id === boletoId).sort((a, b) => (a.feito_em < b.feito_em ? -1 : 1));
  },

  async importarNota({ itens = [], ...dados }) {
    const p = eu(), d = carregar();
    d.itens = d.itens || [];
    const jaTem = d.notas.find((n) => n.chave === dados.chave);
    if (jaTem && itens.length && !d.itens.some((i) => i.nota_id === jaTem.id)) {
      itens.forEach((it) => d.itens.push({ id: id(), nota_id: jaTem.id, ...it, ean: it.ean || null, conferido_em: null }));
      salvar();
    }
    if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal pode adicionar XML.');
    if (d.notas.some((n) => n.chave === dados.chave)) return 'duplicada';
    const filial = d.filiais.find((f) => f.cnpj && f.cnpj === soDigitos(dados.dest_cnpj));
    if (!filial) return 'filial_desconhecida';
    if (d.filiais.some((f) => f.cnpj && f.cnpj.slice(0, 8) === soDigitos(dados.fornecedor_cnpj).slice(0, 8))) return 'transferencia';   // entre as lojas: não entra
    const nota = { id: id(), filial_id: filial.id, numero: dados.numero, serie: dados.serie, fornecedor: dados.fornecedor,
      chave: dados.chave, emissao: dados.emissao, valor: dados.valor };
    d.notas.push(nota);
    itens.forEach((it) => d.itens.push({ id: id(), nota_id: nota.id, ...it, ean: it.ean || null, conferido_em: null }));
    if (!dados.duplicatas.length && !dados.pagamento_boleto) {   // sem boleto: guardada só para o recebimento bipar
      (d.recebimentos || []).filter((r) => r.chave === nota.chave && r.situacao === 'pendente').forEach((r) => Object.assign(r, { situacao: 'casada', nota_id: nota.id }));
      salvar();
      return 'importada_sem_boleto';
    }
    if (!dados.duplicatas.length) {   // paga por boleto, mas o XML não trouxe as parcelas
      d.boletos.push({ id: id(), nota_id: nota.id, parcela: 1, total_parcelas: 1, vencimento: null,
        valor: dados.valor_pagamento || dados.valor, etapa: 'esperado', anotacao: null, foto_path: null });
      salvar();
      return 'importada_sem_vencimento';
    }
    [...dados.duplicatas].sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)).forEach((dup, i, arr) => {
      d.boletos.push({ id: id(), nota_id: nota.id, parcela: i + 1, total_parcelas: arr.length, numero_dup: dup.numero,
        vencimento: dup.vencimento, valor: dup.valor, etapa: 'esperado', anotacao: null, foto_path: null });
    });
    salvar();
    return 'importada';
  },

  async avancar(ids, pessoa) {
    const p = eu(), d = carregar();
    let n = 0;
    for (const b of d.boletos.filter((x) => ids.includes(x.id))) {
      if (b.etapa === 'esperado') {
        if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal marca "Chegou".');
        Object.assign(b, { etapa: 'chegou', recebido_por: pessoa, chegou_marcado_por: p.nome, chegou_em: agora() });
        reg(b.id, 'Chegou', 'recebido por ' + pessoa, p);
      } else if (b.etapa === 'chegou') {
        if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal envia ao financeiro.');
        Object.assign(b, { etapa: 'enviado', enviado_por: p.nome, enviado_em: agora() });
        reg(b.id, 'Enviado ao financeiro', null, p);
      } else if (b.etapa === 'enviado') {
        if (!(p.papel === 'gerente' || p.setor === 'Financeiro')) throw new Error('Só o Financeiro dá o visto.');
        Object.assign(b, { etapa: 'visto', entregue_por: pessoa, visto_por: p.nome, visto_em: agora() });
        reg(b.id, 'Visto do financeiro', 'entregue por ' + pessoa, p);
      } else continue;
      n++;
    }
    salvar();
    return n;
  },

  async receberDireto(ids, origem, pessoa) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || p.setor === 'Financeiro')) throw new Error('Só o Financeiro marca boleto que chegou direto.');
    if (!['E-mail', 'DDA', 'Em mãos'].includes(origem)) throw new Error('Escolha por onde o boleto chegou.');
    if (origem === 'Em mãos' && !pessoa) throw new Error('Informe quem entregou o boleto.');
    const detalhe = origem === 'E-mail' ? 'por e-mail' : origem === 'DDA' ? 'pelo DDA' : 'entregue em mãos por ' + pessoa;
    let n = 0;
    for (const b of d.boletos.filter((x) => ids.includes(x.id) && ['esperado', 'chegou'].includes(x.etapa))) {
      Object.assign(b, { etapa: 'visto', direto_financeiro: origem, entregue_por: origem === 'Em mãos' ? pessoa : null, visto_por: p.nome, visto_em: agora() });
      reg(b.id, 'Recebido direto pelo financeiro', detalhe, p);
      n++;
    }
    salvar();
    return n;
  },

  async receberNota(chave, manual = false) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Recebimento'].includes(p.setor))) throw new Error('Só o Recebimento ou o Fiscal recebem notas.');
    const c = String(chave).replace(/\D/g, '');
    if (c.length !== 44) throw new Error(`Li ${c.length} números. A chave da nota tem 44: bipe o código de barras da DANFE.`);
    d.recebimentos = d.recebimentos || [];
    const n = d.notas.find((x) => x.chave === c);
    const novo = (extra) => { const r = { id: id(), chave: c, perfil_id: p.id, nome: p.nome, boletos: 0, situacao: 'casada', feito_em: agora(), nota_id: null, tem_boleto: null, fotos: [], manual, ...extra }; d.recebimentos.push(r); salvar(); ouvintes.forEach((f) => setTimeout(() => f(r, false), 300)); return r; };
    if (!n) {
      const ja = d.recebimentos.find((r) => r.chave === c && r.situacao === 'pendente');
      if (ja) return { situacao: 'repetida', recebimento_id: ja.id, tem_boleto: ja.tem_boleto, recebido_por: ja.nome, recebido_em: ja.feito_em };
      return { situacao: 'pendente', recebimento_id: novo({ situacao: 'pendente' }).id };
    }
    const f = d.filiais.find((x) => x.id === n.filial_id);
    const base = { nota_id: n.id, fornecedor: n.fornecedor, numero: n.numero, filial: f?.nome, esperados: d.boletos.filter((b) => b.nota_id === n.id && b.etapa === 'esperado').length };
    const ja = d.recebimentos.find((r) => r.nota_id === n.id && r.situacao === 'casada');
    if (ja) return { situacao: 'ja', recebimento_id: ja.id, tem_boleto: ja.tem_boleto, recebido_por: ja.nome, recebido_em: ja.feito_em, ...base };
    return { situacao: 'casada', recebimento_id: novo({ nota_id: n.id }).id, ...base };
  },

  async enviarFotoBoleto(recebimentoId, blob) {
    const caminho = `demo/${recebimentoId}-${Date.now()}.jpg`;
    fotosDemo.set(caminho, URL.createObjectURL(blob));
    return caminho;
  },

  async terminarRecebimento(idRec, terminar = true) {
    const p = eu(), d = carregar();
    const r = (d.recebimentos || []).find((x) => x.id === idRec);
    if (!r) throw new Error('Recebimento não encontrado.');
    Object.assign(r, terminar ? { finalizado_em: agora(), finalizado_por: p.nome, finalizado_perfil: p.id } : { finalizado_em: null, finalizado_por: null, finalizado_perfil: null });
    salvar();
  },

  async recebimentoSemConferencia(idRec, sem = true) {
    const p = eu(), d = carregar();
    const r = (d.recebimentos || []).find((x) => x.id === idRec);
    if (!r) throw new Error('Recebimento não encontrado.');
    Object.assign(r, sem ? { sem_conferencia_em: agora(), sem_conferencia_por: p.nome } : { sem_conferencia_em: null, sem_conferencia_por: null });
    salvar();
  },

  async recebimentoBoleto(idRec, tem, fotos = []) {
    const p = eu(), d = carregar();
    const r = (d.recebimentos || []).find((x) => x.id === idRec);
    if (!r) throw new Error('Recebimento não encontrado.');
    if (!tem) { if (r.tem_boleto == null) r.tem_boleto = false; salvar(); return { marcados: 0 }; }
    let marcados = 0;
    for (const b of d.boletos.filter((x) => r.nota_id && x.nota_id === r.nota_id && x.etapa === 'esperado')) {
      Object.assign(b, { etapa: 'chegou', recebido_por: p.nome, chegou_marcado_por: p.nome, chegou_em: agora() });
      reg(b.id, 'Chegou', 'boleto recebido junto com a nota por ' + p.nome + (fotos.length ? ' (foto anexada)' : ''), p);
      marcados++;
    }
    Object.assign(r, { tem_boleto: true, fotos: [...(r.fotos || []), ...fotos], boletos: (r.boletos || 0) + marcados });
    // a nota não tem boleto no sistema: cria um, já como "Chegou", com o valor da nota
    let criado = false;
    if (r.nota_id && !d.boletos.some((b) => b.nota_id === r.nota_id)) {
      const n = d.notas.find((x) => x.id === r.nota_id);
      const b = { id: id(), nota_id: n.id, parcela: 1, total_parcelas: 1, vencimento: null, valor: n.valor, etapa: 'chegou', recebido_por: p.nome,
        chegou_marcado_por: p.nome, chegou_em: agora(), anotacao: 'Criado pelo recebimento: o boleto chegou junto com a nota, mas o XML não trazia duplicata. Confira valor e vencimento (o valor é o da nota).', foto_path: null };
      d.boletos.push(b); reg(b.id, 'Chegou', `boleto criado pelo recebimento (${p.nome}): não estava no XML da nota`, p);
      r.boleto_id = b.id; criado = true;
    }
    salvar();
    ouvintes.forEach((f) => setTimeout(() => f(r, true), 300));
    return { marcados, criado, precisa_codigo: criado };
  },

  async associarBoletoNota(notaId, { barras, linha, valor, vencimento }) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro', 'Contabilidade'].includes(p.setor))) throw new Error('Seu setor não lança boletos.');
    if (d.boletos.some((b) => b.codigo_barras === barras && b.etapa !== 'cancelado')) throw new Error('Esse boleto já está no sistema.');
    const da = d.boletos.filter((b) => b.nota_id === notaId && b.etapa !== 'cancelado');
    const b = { id: id(), nota_id: notaId, parcela: da.length + 1, total_parcelas: da.length + 1, vencimento, valor, etapa: 'chegou', recebido_por: p.nome,
      chegou_marcado_por: p.nome, chegou_em: agora(), codigo_barras: barras, linha_digitavel: linha, anotacao: null, foto_path: null };
    da.forEach((x) => { x.total_parcelas = da.length + 1; });
    d.boletos.push(b); reg(b.id, 'Código do boleto lido', 'boleto lido e associado à nota por ' + p.nome, p);
    salvar();
    return b.id;
  },

  async recebimentoCodigoBoleto(idRec, { barras, linha, valor, vencimento }) {
    const p = eu(), d = carregar();
    const r = (d.recebimentos || []).find((x) => x.id === idRec);
    if (!r) throw new Error('Recebimento não encontrado.');
    Object.assign(r, { boleto_barras: barras, boleto_linha: linha, boleto_valor: valor, boleto_vencimento: vencimento, tem_boleto: true });
    const b = d.boletos.find((x) => x.id === r.boleto_id);
    if (b && !b.pago_em && ['esperado', 'chegou'].includes(b.etapa)) {
      Object.assign(b, { valor, vencimento, codigo_barras: barras, linha_digitavel: linha, anotacao: 'Criado pelo recebimento a partir do código de barras do boleto.' });
      reg(b.id, 'Código do boleto lido', 'valor e vencimento lidos do código de barras no recebimento por ' + p.nome, p);
    }
    salvar();
    return { ok: true };
  },

  // ---------- conferência de produtos (demonstração: produtos de exemplo) ----------
  async itensDaNota(notaId) {
    const d = carregar();
    d.itens = d.itens || [];
    if (!d.itens.some((i) => i.nota_id === notaId)) {
      const exemplos = [['7894900011517', 'REFRIGERANTE COLA 2L', 'FD', 10, 450, 60, 'UN'], ['7891000100103', 'LEITE CONDENSADO 395G', 'CX', 50, 312.4, 600, 'UN'],
        ['7896004000855', 'ARROZ TIPO 1 5KG', 'FD', 6, 690, 36, 'UN'], [null, 'GELO EM CUBOS 5KG', 'PC', 40, 96, 40, 'PC'], ['7891910000197', 'ACUCAR REFINADO 1KG', 'FD', 5, 250, 50, 'UN']];
      exemplos.forEach(([ean, descricao, unidade, quantidade, valor, quantidade_trib, unidade_trib], i) => d.itens.push({ id: id(), nota_id: notaId, n_item: i + 1, codigo: String(100 + i), ean, descricao, unidade, quantidade, valor, quantidade_trib, unidade_trib, conferido_em: null }));
      salvar();
    }
    return d.itens.filter((i) => i.nota_id === notaId).sort((a, b) => a.n_item - b.n_item);
  },

  async resumoConferencia() {
    const r = new Map();
    for (const i of carregar().itens || []) {
      const x = r.get(i.nota_id) || { nota_id: i.nota_id, total: 0, conferidos: 0 };
      x.total++; if (i.conferido_em) x.conferidos++;
      r.set(i.nota_id, x);
    }
    return [...r.values()];
  },

  async enviarFotoProduto(itemId, blob) {
    const caminho = `demo/p-${itemId}-${Date.now()}.jpg`;
    fotosDemo.set(caminho, URL.createObjectURL(blob));
    return caminho;
  },

  async desconferirItem(itemId) {
    const d = carregar(), i = (d.itens || []).find((x) => x.id === itemId);
    if (!i) throw new Error('Produto não encontrado.');
    Object.assign(i, { conferido_perfil: null, conferido_por: null, conferido_em: null, ean_lido: null, sem_codigo: false, manual: false, foto: null, validade: null, lote: null, sem_validade: false, qtd_contada: null, recontado: false });
    d.validades = (d.validades || []).filter((v) => !(v.nota_item_id === i.id && v.situacao === 'ativo'));
    salvar();
    const da = d.itens.filter((x) => x.nota_id === i.nota_id);
    return { conferidos: da.filter((x) => x.conferido_em).length, total: da.length };
  },

  // ---------- conferência cega (demo) ----------
  async contarItem(itemId, qtd, recontado = false) {
    eu(); const d = carregar(), i = (d.itens || []).find((x) => x.id === itemId);
    if (!i) throw new Error('Produto não encontrado.');
    if (!(Number(qtd) >= 0)) throw new Error('Digite a quantidade contada.');
    Object.assign(i, { qtd_contada: Number(qtd), recontado: Boolean(recontado) }); salvar();
  },
  async extrasDaNota(notaId) { eu(); return (carregar().extras || []).filter((x) => x.nota_id === notaId); },
  async registrarExtra(notaId, codigo, descricao, qtd, unidade, foto) {
    const p = eu(), d = carregar();
    if (!(Number(qtd) > 0)) throw new Error('Digite a quantidade que chegou.');
    const r = { id: id(), nota_id: notaId, codigo: String(codigo || '').replace(/\D/g, '') || null, descricao: descricao || null, quantidade: Number(qtd), unidade: unidade || null, foto: foto || null, criado_por: p.nome, criado_em: agora() };
    (d.extras = d.extras || []).push(r); salvar(); return r;
  },
  async apagarExtra(x) { eu(); const d = carregar(); d.extras = (d.extras || []).filter((e) => e.id !== x); salvar(); },

  async conferirValidade(itemId, validade, lote, semValidade = false) {
    const p = eu(), d = carregar();
    const i = (d.itens || []).find((x) => x.id === itemId);
    if (!i) throw new Error('Produto não encontrado.');
    const c = String(i.ean_lido || i.ean || '').replace(/\D/g, '').replace(/^0+/, '') || (i.codigo ? 'F' + i.codigo : null);
    d.validades = (d.validades || []).filter((v) => !(v.nota_item_id === i.id && v.situacao === 'ativo'));
    d.semValidade = d.semValidade || [];
    if (semValidade) {
      if (c && !d.semValidade.includes(c)) d.semValidade.push(c);
      Object.assign(i, { validade: null, lote: null, sem_validade: true }); salvar(); return { validade_id: null };
    }
    if (!validade) throw new Error('Digite a data de validade.');
    if (!String(lote || '').trim()) throw new Error('Digite o lote (ou marque que a embalagem não tem lote).');
    d.semValidade = d.semValidade.filter((x) => x !== c);
    const n = (d.notas || []).find((x) => x.id === i.nota_id);
    d.seqVal = (d.seqVal || 0) + 1;
    d.validades.push({ id: d.seqVal, filial_id: n?.filial_id, codigo: c || 'NF' + i.id, item: null, descricao: i.descricao, validade, lote: lote.trim(), quantidade: Number(i.quantidade_trib) || Number(i.quantidade), situacao: 'ativo', criado_por: p.nome, criado_perfil: p.id, criado_em: agora(), nota_item_id: i.id, nota_id: i.nota_id, fornecedor: n?.fornecedor || null });
    Object.assign(i, { validade, lote: lote.trim(), sem_validade: false });
    salvar(); return { validade_id: d.seqVal };
  },
  async produtosSemValidade() { eu(); return [...(carregar().semValidade || [])]; },

  async conferirItem(itemId, eanLido, foto, manual = false, divergente = false) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Recebimento'].includes(p.setor))) throw new Error('Só o Recebimento ou o Fiscal conferem produtos.');
    const i = (d.itens || []).find((x) => x.id === itemId);
    if (!i) throw new Error('Produto não encontrado.');
    const lido = String(eanLido || '').replace(/\D/g, '');
    const diverge = Boolean(lido && i.ean && lido.replace(/^0+/, '') !== i.ean.replace(/^0+/, ''));
    if (diverge && (!divergente || !foto)) throw new Error(`O código lido (${lido}) não é o deste produto (${i.ean}).`);
    if (!lido && !foto && !manual) throw new Error('Tire a foto do produto para conferir sem o código.');
    Object.assign(i, { conferido_perfil: p.id, conferido_por: p.nome, conferido_em: agora(), ean_lido: lido || null, sem_codigo: !lido, foto: foto || i.foto, manual: !lido && !foto, ean_divergente: diverge || Boolean(lido && !i.ean) });
    salvar();
    const da = d.itens.filter((x) => x.nota_id === i.nota_id);
    return { conferidos: da.filter((x) => x.conferido_em).length, total: da.length };
  },

  async urlFotoProduto(caminho) {
    if (!fotosDemo.has(caminho)) throw new Error('No modo demonstração a foto some quando a página é recarregada.');
    return fotosDemo.get(caminho);
  },

  async limparFotosAntigas() { return 0; },

  async urlFotoBoleto(caminho) {
    if (!fotosDemo.has(caminho)) throw new Error('No modo demonstração a foto some quando a página é recarregada.');
    return fotosDemo.get(caminho);
  },

  ouvirRecebimentos(aoReceber) { ouvintes.push(aoReceber); return () => { ouvintes = ouvintes.filter((f) => f !== aoReceber); }; },

  async cadastrarEmpresa() {
    throw new Error('No modo demonstração não dá para criar conta. Use o endereço oficial do Lócus Fluxo.');
  },

  async lancarAvulso(dados) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro', 'Contabilidade'].includes(p.setor))) throw new Error('Só Fiscal, Financeiro ou Contabilidade lançam boleto avulso.');
    const nota = { id: id(), filial_id: dados.filial_id, tipo: dados.tipo, numero: dados.numero, fornecedor: dados.fornecedor,
      fornecedor_cnpj: soDigitos(dados.fornecedor_cnpj) || null, descricao: dados.descricao || null, chave: null,
      emissao: dados.emissao || new Date().toISOString().slice(0, 10), valor: dados.parcelas.reduce((s, x) => s + x.valor, 0) };
    d.notas.push(nota);
    [...dados.parcelas].sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)).forEach((x, i, arr) => d.boletos.push({
      id: id(), nota_id: nota.id, parcela: i + 1, total_parcelas: arr.length, vencimento: x.vencimento, valor: x.valor,
      etapa: 'esperado', anotacao: null, foto_path: null }));
    salvar();
    return nota.id;
  },

  async definirParcelas(notaId, parcelas) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro'].includes(p.setor))) throw new Error('Só Fiscal ou Financeiro informam parcelas.');
    if (d.boletos.some((b) => b.nota_id === notaId && b.etapa !== 'esperado')) throw new Error('Algum boleto desta nota já foi marcado. Corrija a marcação antes de mudar as parcelas.');
    d.boletos = d.boletos.filter((b) => b.nota_id !== notaId);
    [...parcelas].sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)).forEach((x, i, arr) => {
      const b = { id: id(), nota_id: notaId, parcela: i + 1, total_parcelas: arr.length, vencimento: x.vencimento, valor: x.valor, etapa: 'esperado', anotacao: null, foto_path: null };
      d.boletos.push(b);
      reg(b.id, 'Parcelas informadas', `pelo boleto em papel: ${arr.length} parcela(s)`, p);
    });
    salvar();
    return parcelas.length;
  },

  async salvarRecorrencia(dados) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro'].includes(p.setor))) throw new Error('Só Fiscal ou Financeiro cuidam dos serviços recorrentes.');
    d.recorrencias = d.recorrencias || [];
    const campos = { filial_id: dados.filial_id, fornecedor: dados.fornecedor, fornecedor_cnpj: soDigitos(dados.fornecedor_cnpj) || null,
      descricao: dados.descricao, valor: Number(dados.valor), dia: Number(dados.dia) };
    if (dados.id) Object.assign(d.recorrencias.find((r) => r.id === dados.id), campos, dados.ativa === undefined ? {} : { ativa: dados.ativa });
    else d.recorrencias.push({ id: id(), ...campos, ativa: true, inicio: new Date().toISOString().slice(0, 10), criado_por: p.nome });
    salvar();
  },

  async listarServicos() {
    const d = carregar();
    return (d.notas || []).filter((n) => ['servico', 'recorrente'].includes(n.tipo))
      .map((n) => ({ ...n, boletos: (d.boletos || []).filter((b) => b.nota_id === n.id) }))
      .sort((a, b) => (a.emissao < b.emissao ? 1 : -1));
  },

  async gerarRecorrentes() {
    eu();
    const d = carregar();
    d.geradas = d.geradas || {};
    const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
    // só o mês corrente: o boleto do mês que vem aparece quando o mês virar
    const limite = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0, 12);
    const iso = (x) => x.toISOString().slice(0, 10);
    let n = 0;
    for (const r of (d.recorrencias || []).filter((x) => x.ativa)) {
      const inicio = new Date(r.inicio + 'T12:00:00');
      let mes = new Date(Math.max(inicio, hoje)); mes.setDate(1);
      while (mes <= limite) {
        const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0, 12).getDate();
        const venc = new Date(mes.getFullYear(), mes.getMonth(), Math.min(r.dia, ultimo), 12);
        const comp = `${r.id}|${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, '0')}`;
        if (venc >= inicio && venc <= limite && !d.geradas[comp]) {
          const nota = { id: id(), filial_id: r.filial_id, tipo: 'recorrente', numero: `${String(mes.getMonth() + 1).padStart(2, '0')}/${mes.getFullYear()}`,
            fornecedor: r.fornecedor, fornecedor_cnpj: r.fornecedor_cnpj, descricao: r.descricao, chave: null, emissao: iso(hoje), valor: r.valor };
          d.notas.push(nota);
          d.boletos.push({ id: id(), nota_id: nota.id, parcela: 1, total_parcelas: 1, vencimento: iso(venc), valor: r.valor, etapa: 'esperado', anotacao: null, foto_path: null });
          d.geradas[comp] = nota.id; n++;
        }
        mes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1, 12);
      }
    }
    salvar();
    return n;
  },

  async cancelar(ids, motivo) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal cancela boletos.');
    if (!motivo || motivo.trim().length < 5) throw new Error('Escreva o motivo do cancelamento.');
    let n = 0;
    for (const b of d.boletos.filter((x) => ids.includes(x.id) && x.etapa !== 'cancelado')) {
      Object.assign(b, { forma_indicada: null, forma_indicada_obs: null, etapa_antes_cancelar: b.etapa, etapa: 'cancelado', cancelado_por: p.nome, cancelado_em: agora(), cancelado_motivo: motivo.trim() });
      reg(b.id, 'Cancelado', motivo.trim(), p);
      n++;
    }
    salvar();
    return n;
  },

  async marcarPago(ids, forma = 'Boleto', obs = null) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || p.setor === 'Financeiro')) throw new Error('Só o Financeiro marca boleto como pago.');
    if (forma === 'Outro' && !(obs || '').trim()) throw new Error('Em "Outro", escreva como foi pago.');
    const det = [forma === 'Boleto' ? null : `pago direto ao fornecedor por ${forma}`, (obs || '').trim() || null].filter(Boolean).join(' · ') || null;
    let n = 0;
    for (const b of d.boletos.filter((x) => ids.includes(x.id) && !x.pago_em && x.etapa !== 'cancelado')) {
      if (forma === 'Boleto' && b.etapa !== 'visto') throw new Error('Dê o visto antes de marcar como pago no boleto. Se foi pago por Pix ou transferência, escolha essa forma.');
      if (b.etapa === 'visto') Object.assign(b, { pago_em: agora(), pago_por: p.nome, pago_forma: forma, etapa_antes_pago: null });
      else Object.assign(b, { pago_em: agora(), pago_por: p.nome, pago_forma: forma, etapa_antes_pago: b.etapa, etapa: 'visto', direto_financeiro: forma, visto_por: p.nome, visto_em: agora() });
      reg(b.id, 'Pago', det, p);
      n++;
    }
    salvar();
    return n;
  },

  async fiscalPago(ids, forma, obs = null) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal usa esta opção.');
    if (!['Cheque', 'Pix', 'Transferência', 'Dinheiro', 'Outro'].includes(forma)) throw new Error('Escolha como foi pago.');
    if (forma === 'Outro' && !(obs || '').trim()) throw new Error('Em "Outro", escreva como foi pago.');
    const det = [`marcado como pago por ${forma} (o Financeiro confirma)`, (obs || '').trim() || null].filter(Boolean).join(' · ');
    let n = 0;
    for (const b of d.boletos.filter((x) => ids.includes(x.id) && !x.pago_em && ['esperado', 'chegou'].includes(x.etapa))) {
      Object.assign(b, { etapa: 'enviado', enviado_por: p.nome, enviado_em: agora(), forma_indicada: forma, forma_indicada_obs: (obs || '').trim() || null });
      reg(b.id, 'Enviado ao financeiro', det, p);
      n++;
    }
    if (!n) throw new Error('Nenhum boleto pôde ser marcado (já foi enviado, pago ou cancelado).');
    salvar();
    return n;
  },

  async desfazerPago(boletoId, motivo) {
    const p = eu(), b = carregar().boletos.find((x) => x.id === boletoId);
    if (!(p.papel === 'gerente' || p.setor === 'Financeiro' || (p.setor === 'Fiscal' && b.etapa === 'enviado'))) throw new Error('Só o Financeiro desfaz o pagamento.');
    if (!motivo || motivo.trim().length < 5) throw new Error('Escreva o motivo da correção.');
    if (b.etapa_antes_pago) {
      const voltaFiscal = ['esperado', 'chegou'].includes(b.etapa_antes_pago);
      Object.assign(b, { etapa: b.etapa_antes_pago, direto_financeiro: null, visto_por: null, visto_em: null, entregue_por: null,
        ...(voltaFiscal ? { enviado_por: null, enviado_em: null } : {}) });
    }
    Object.assign(b, { pago_em: null, pago_por: null, pago_forma: null, etapa_antes_pago: null });
    reg(b.id, 'Corrigido', `desfez "Pago". Motivo: ${motivo.trim()}`, p);
    salvar();
  },

  async corrigir(boletoId, motivo) {
    const p = eu(), b = carregar().boletos.find((x) => x.id === boletoId);
    if (!motivo || motivo.trim().length < 5) throw new Error('Escreva o motivo da correção.');
    const nomes = { chegou: 'Chegou', enviado: 'Enviado ao financeiro', visto: 'Visto do financeiro' };
    if (['chegou', 'enviado'].includes(b.etapa) && !(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal corrige esta etapa.');
    if (b.etapa === 'visto' && !(p.papel === 'gerente' || p.setor === 'Financeiro')) throw new Error('Só o Financeiro corrige o visto.');
    if (b.etapa === 'cancelado') {
      if (!(p.papel === 'gerente' || p.setor === 'Fiscal')) throw new Error('Só o Fiscal desfaz cancelamento.');
      reg(b.id, 'Corrigido', `desfez "Cancelado". Motivo: ${motivo.trim()}`, p);
      Object.assign(b, { etapa: b.etapa_antes_cancelar || 'esperado', etapa_antes_cancelar: null, cancelado_por: null, cancelado_em: null, cancelado_motivo: null });
      salvar();
      return;
    }
    if (b.direto_financeiro) {
      reg(b.id, 'Corrigido', `desfez "Recebido direto pelo financeiro". Motivo: ${motivo.trim()}`, p);
      Object.assign(b, { etapa: b.chegou_em ? 'chegou' : 'esperado', direto_financeiro: null, entregue_por: null, visto_por: null, visto_em: null });
      salvar();
      return;
    }
    reg(b.id, 'Corrigido', `desfez "${nomes[b.etapa]}". Motivo: ${motivo.trim()}`, p);
    if (b.etapa === 'chegou') Object.assign(b, { etapa: 'esperado', recebido_por: null, chegou_marcado_por: null, chegou_em: null });
    else if (b.etapa === 'enviado') Object.assign(b, { etapa: 'chegou', enviado_por: null, enviado_em: null, forma_indicada: null, forma_indicada_obs: null });
    else if (b.etapa === 'visto') Object.assign(b, { etapa: 'enviado', entregue_por: null, visto_por: null, visto_em: null });
    salvar();
  },

  async vincularCodigo(boletoId, barras, linha, venc) {
    const p = eu(), d = carregar(), b = d.boletos.find((x) => x.id === boletoId);
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro'].includes(p.setor))) throw new Error('Só Fiscal ou Financeiro leem o código do boleto.');
    if (b.codigo_barras === barras) return;
    const outro = d.boletos.find((x) => x.codigo_barras === barras && x.id !== b.id);
    if (outro) throw new Error('Esse código já foi lido em outro boleto.');
    const preencheu = !b.vencimento && venc;
    Object.assign(b, { codigo_barras: barras, linha_digitavel: linha, vencimento: b.vencimento || venc || null });
    reg(b.id, 'Código do boleto lido', preencheu ? `vencimento preenchido: ${venc.split('-').reverse().join('/')}` : null, p);
    salvar();
  },

  async alterarVencimento(boletoId, nova, motivo) {
    const p = eu(), b = carregar().boletos.find((x) => x.id === boletoId);
    if (!(p.papel === 'gerente' || ['Fiscal', 'Financeiro'].includes(p.setor))) throw new Error('Só Fiscal ou Financeiro alteram o vencimento.');
    if (!nova) throw new Error('Informe a nova data de vencimento.');
    if (b.etapa === 'cancelado') throw new Error('Boleto cancelado não tem vencimento para alterar.');
    if (b.vencimento === nova) return;
    const br = (d) => (d ? d.split('-').reverse().join('/') : 'sem data');
    reg(b.id, 'Vencimento alterado', `de ${br(b.vencimento)} para ${br(nova)}${motivo && motivo.trim() ? ' · ' + motivo.trim() : ''}`, p);
    b.vencimento = nova;
    salvar();
  },

  async salvarAnotacao(boletoId, texto) {
    const p = eu(), b = carregar().boletos.find((x) => x.id === boletoId);
    b.anotacao = texto.trim() || null;
    reg(b.id, 'Anotação', texto.trim() || '(apagada)', p);
    salvar();
  },

  async enviarFoto(boletoId, arquivo) {
    const p = eu(), b = carregar().boletos.find((x) => x.id === boletoId);
    const caminho = `demo/${boletoId}/${arquivo.name}`;
    fotosNaMemoria[caminho] = URL.createObjectURL(arquivo);
    b.foto_path = caminho;
    reg(b.id, 'Foto do comprovante anexada', arquivo.name, p);
    salvar();
    return caminho;
  },

  async urlFoto(caminho) { return fotosNaMemoria[caminho] || null; },

  async criarUsuario({ nome, usuario, setor, papel, senha }) {
    const p = eu(), d = carregar();
    if (!(p.papel === 'gerente' || p.papel === 'admin_setor')) throw new Error('Sem permissão para cadastrar.');
    if (p.papel === 'admin_setor' && (setor !== p.setor || papel !== 'usuario')) throw new Error('Você só cadastra pessoas no seu setor.');
    if (!/^[a-z0-9._-]{2,30}$/.test(usuario)) throw new Error('Usuário: só letras minúsculas, números, ponto, traço ou _.');
    if (d.perfis.some((x) => x.usuario === usuario)) throw new Error(`Já existe alguém com o usuário "${usuario}".`);
    if (!senha || senha.length < 6) throw new Error('A senha provisória precisa ter pelo menos 6 caracteres.');
    d.perfis.push({ id: 'u-' + usuario, nome, usuario, setor, papel, ativo: true, pendente: true, senha });
    salvar();
  },

  async editarUsuario({ id: alvoId, nome, usuario, setor, senha }) {
    const p = eu(), d = carregar(), a = d.perfis.find((x) => x.id === alvoId);
    if (!a || a.id === p.id || a.papel === 'gerente') throw new Error('Essa pessoa não pode ser editada por aqui.');
    if (p.papel === 'admin_setor') {
      if (a.setor !== p.setor || a.papel !== 'usuario') throw new Error('Você só edita pessoas do seu setor.');
      if (setor !== a.setor) throw new Error('Só o Admin muda o setor.');
    } else if (p.papel !== 'gerente') throw new Error('Sem permissão para editar pessoas.');
    if (d.perfis.some((x) => x.usuario === usuario && x.id !== a.id)) throw new Error(`Já existe alguém com o usuário "${usuario}".`);
    Object.assign(a, { nome, usuario, setor });
    if (senha) Object.assign(a, { senha, pendente: true });
    salvar();
  },

  async atualizarPessoa(alvoId, { ativo, papel }) {
    const p = eu(), a = carregar().perfis.find((x) => x.id === alvoId);
    if (a.id === p.id) throw new Error('Você não pode alterar o seu próprio acesso.');
    if (a.papel === 'gerente') throw new Error('O Admin não pode ser alterado por aqui.');
    if (p.papel === 'admin_setor') {
      if (a.setor !== p.setor || a.papel !== 'usuario') throw new Error('Você só altera pessoas do seu setor.');
      if (papel) throw new Error('Só o Admin define administradores.');
    } else if (p.papel !== 'gerente') throw new Error('Sem permissão para alterar pessoas.');
    if (ativo !== undefined && ativo !== null) a.ativo = ativo;
    if (papel) a.papel = papel;
    salvar();
  },

  async salvarFilial(nome, cnpj) {
    const p = eu(), d = carregar(), c = soDigitos(cnpj);
    if (p.papel !== 'gerente') throw new Error('Só o Admin cadastra filiais.');
    if (d.filiais.some((f) => f.cnpj === c)) throw new Error('Esse CNPJ já está em outra filial.');
    const ex = d.filiais.find((f) => f.nome.toLowerCase() === nome.trim().toLowerCase());
    if (ex && ex.cnpj) throw new Error('Já existe uma filial com esse nome.');
    if (ex) ex.cnpj = c; else d.filiais.push({ id: id(), nome: nome.trim(), cnpj: c, ordem: d.filiais.length + 1 });
    salvar();
    return ex ? 'completada' : 'criada';
  },

  async renomearFilial(filialId, novoNome) {
    const p = eu(), d = carregar(), n = novoNome.trim();
    if (p.papel !== 'gerente') throw new Error('Só o Admin altera filiais.');
    if (!n) throw new Error('Informe o novo nome da filial.');
    if (d.filiais.some((f) => f.id !== filialId && f.nome.toLowerCase() === n.toLowerCase())) throw new Error('Já existe uma filial com esse nome.');
    d.filiais.find((f) => f.id === filialId).nome = n;
    salvar();
  },

  /** Só no modo demo: apaga tudo e volta aos dados de exemplo */
  async reiniciarDemo() { db = dadosIniciais(); salvar(); },

  // ---------------- transferências (demo: tudo no navegador) ----------------
  async transferencias() {
    eu(); const d = carregar();
    return (d.transferencias || []).map((t) => ({ ...t, itens: (d.transfItens || []).filter((i) => i.transferencia_id === t.id) }))
      .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1));
  },
  async importarEstoque(linhas, aoProgresso) {
    eu(); const d = carregar(); const m = new Map((d.estoque || []).map((x) => [`${x.loja}|${x.item}`, x]));
    const limpa = (t) => String(t || '').replace(/\D/g, '').replace(/^0+/, '');
    for (const x of linhas) {
      const item = limpa(x.i); if (!item) continue;
      m.set(`${x.l}|${item}`, { loja: x.l, item, descricao: x.d, ean: limpa(x.e) || null, unidade: x.u || null, quantidade: x.q, custo: x.c, pr_venda: x.pv || null, media_dia: x.mv ?? null, ult_venda: x.v || null, ult_compra: x.p || null, atualizado_em: agora() });
    }
    d.estoque = [...m.values()]; salvar(); aoProgresso?.(1); return linhas.length;
  },
  async etiquetaBalanca(codigo) {
    eu(); const c = String(codigo).replace(/\D/g, ''); if (c.length !== 13 || c[0] !== '2') return null;
    const plu = c.slice(1, 7).replace(/^0+/, ''), valor = Number(c.slice(7, 12)) / 100;
    const d = carregar(); const e = (d.estoque || []).find((x) => x.item.slice(0, -1) === plu && x.item.length === plu.length + 1);
    const ja = (d.perdas || []).find((x) => x.etiqueta === c);
    return { etiqueta: c, plu, item: e?.item || null, descricao: e?.descricao || null, unidade: e?.unidade || null, valor, pr_venda: e?.pr_venda || null, custo: e?.custo || null,
      kg: e?.pr_venda ? Math.round((valor / e.pr_venda) * 1000) / 1000 : null, ja: ja ? { quando: ja.criado_em, por: ja.criado_por } : null };
  },
  async registrarPerdaEtiqueta(filialId, etiqueta, qtd, motivo, obs, forcar = false) {
    const e = await this.etiquetaBalanca(etiqueta); if (!e) throw new Error('Isso não é uma etiqueta de balança.');
    if (e.ja && !forcar) throw new Error(`Essa etiqueta já foi registrada por ${e.ja.por}.`);
    const r = await this.registrarPerda(filialId, e.item || etiqueta, qtd, motivo, obs);
    const d = carregar(); const x = (d.perdas || []).find((y) => y.id === r.id);
    if (x) { Object.assign(x, { etiqueta, valor_etiqueta: e.valor, descricao: e.descricao || x.descricao, custo_unit: e.custo || x.custo_unit }); salvar(); }
    return x || r;
  },
  async estoqueResumo() {
    eu(); const e = carregar().estoque || []; const neg = {};
    for (const x of e) if (x.quantidade < 0) neg[x.loja] = (neg[x.loja] || 0) + 1;
    return { linhas: e.length, atualizado: e.reduce((a, x) => (x.atualizado_em > a ? x.atualizado_em : a), '') || null, negativos: neg };
  },
  async estoqueNegativos(loja) {
    eu(); const e = carregar().estoque || [];
    return e.filter((x) => x.loja === loja && x.quantidade < 0).sort((a, b) => a.quantidade - b.quantidade)
      .map((x) => ({ ...x, outras: e.filter((o) => o.item === x.item && o.loja !== loja && o.quantidade > 0).sort((a, b) => b.quantidade - a.quantidade).map((o) => ({ loja: o.loja, quantidade: o.quantidade })) }));
  },
  async agendaDia(dia) {
    eu(); const d = carregar();
    if (!d.agenda) {
      d.agenda = [
        { id: 1, titulo: 'Subir o relatório de estoque no Lócus Fluxo', detalhe: 'Exportar do Avanço com a coluna MediaV', hora: '07:30', dias: [1, 2, 3, 4, 5, 6], tela: 'estoque', aba: 'diagnostico', auto: 'estoque' },
        { id: 2, titulo: 'Ver a Reposição e criar as transferências do CD', hora: '08:00', dias: [1, 2, 3, 4, 5, 6], tela: 'estoque', aba: 'reposicao', auto: 'transf-criada' },
        { id: 3, titulo: 'Contagem cíclica da curva A', detalhe: 'A lista do dia na planilha de contagem', hora: '10:00', dias: [1, 2, 3, 4, 5] },
        { id: 4, titulo: 'Emitir as notas das transferências do dia', hora: '16:00', dias: [1, 2, 3, 4, 5, 6], tela: 'transferir', auto: 'transf-nota' },
        { id: 5, titulo: 'Revisar os parados há 60 dias', hora: '10:30', dia_mes: 1, tela: 'estoque', aba: 'diagnostico' },
      ];
      d.agendaFeitas = {}; salvar(d);
    }
    const dt = new Date(dia + 'T12:00:00'), dow = dt.getDay(), ult = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    d.agendaFolgas = d.agendaFolgas || {};
    const semTrab = (iso) => { const x = new Date(iso + 'T12:00:00'); return d.agendaFolgas[iso] || (x.getDay() === 0 || x.getDay() === 6 ? 'Fim de semana' : (iso.slice(5) === '12-25' ? 'Feriado: Natal' : null)); };
    if (semTrab(dia)) { let px = new Date(dia + 'T12:00:00'); do { px.setDate(px.getDate() + 1); } while (semTrab(px.toLocaleDateString('sv-SE'))); return { dia, folga: semTrab(dia), proximo: px.toLocaleDateString('sv-SE'), minha_folga: !!d.agendaFolgas[dia], tarefas: [] }; }
    const vale = (t) => t.ativo !== false && (t.data ? t.data === dia : t.dia_mes ? Math.min(t.dia_mes, ult) === dt.getDate() : (t.dias || [0, 1, 2, 3, 4, 5, 6]).includes(dow));
    const tarefas = d.agenda.filter(vale).map((t) => ({ ...t, feito: !!d.agendaFeitas[`${t.id}|${dia}`], auto_ok: false }))
      .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.id - b.id);
    return { dia, tarefas };
  },
  async agendaMarcar(id, dia, feito) {
    eu(); const d = carregar(); d.agendaFeitas = d.agendaFeitas || {};
    if (feito) d.agendaFeitas[`${id}|${dia}`] = new Date().toISOString(); else delete d.agendaFeitas[`${id}|${dia}`];
    salvar(d);
  },
  async agendaSalvar(t) {
    eu(); const d = carregar(); d.agenda = d.agenda || [];
    const reg = { titulo: t.titulo, detalhe: t.detalhe || null, hora: t.hora || null, dias: t.data || t.diaMes ? null : t.dias, dia_mes: t.data ? null : t.diaMes, data: t.data || null, tela: t.tela || null, aba: t.aba || null };
    if (t.id) Object.assign(d.agenda.find((x) => x.id === t.id), reg);
    else d.agenda.push({ id: Math.max(0, ...d.agenda.map((x) => x.id)) + 1, ...reg });
    salvar(d); return t.id;
  },
  async agendaFolga(dia, nome) {
    eu(); const d = carregar(); d.agendaFolgas = d.agendaFolgas || {};
    if (nome) d.agendaFolgas[dia] = nome; else delete d.agendaFolgas[dia]; salvar(d);
  },
  async agendaExcluir(id) {
    eu(); const d = carregar(); const t = (d.agenda || []).find((x) => x.id === id); if (t) t.ativo = false; salvar(d);
  },
  async linhaDoTempo(dia) {
    eu(); const d = carregar(); const ev = [];
    const doDia = (ts) => ts && new Date(ts).toLocaleDateString('sv-SE') === dia;
    const loja = (id) => ((d.filiais || []).find((f) => f.id === id)?.nome || '').replace(/^loja\s*(\d+).*/i, 'Loja $1');
    for (const t of d.transferencias || []) {
      if (doDia(t.criado_em) && t.situacao !== 'cancelada') ev.push({ em: t.criado_em, tipo: 'transf', titulo: `Transferência criada · ${loja(t.destino_id)}`, sub: `Nº ${t.id}`, linhas: [], tela: 'transferir', aba: '' });
      if (doDia(t.enviado_em)) ev.push({ em: t.enviado_em, tipo: 'transf-ok', titulo: `Transferência separada · ${loja(t.destino_id)}`, sub: `Nº ${t.id}`, linhas: [], tela: 'transferir', aba: '' });
    }
    for (const p of d.perdas || []) if (doDia(p.criado_em)) ev.push({ em: p.criado_em, tipo: 'perda', titulo: `Perdas · ${p.motivo} · ${loja(p.filial_id)}`, sub: '1 etiqueta', linhas: [{ a: p.descricao, b: String(p.quantidade).replace('.', ',') }], tela: 'validade', aba: 'perdas' });
    for (const r of d.recebimentos || []) if (doDia(r.feito_em)) ev.push({ em: r.feito_em, tipo: 'recebida', titulo: 'Mercadoria recebida', sub: r.nome || '', linhas: [], tela: 'receber', aba: '' });
    return { dia, eventos: ev.sort((a, b) => String(a.em).localeCompare(String(b.em))) };
  },
  async estoqueReposicao(top = 50, frescos = false) {
    eu(); const d = carregar(); const est = d.estoque || [];
    const n = Math.min(Math.max(top || 50, 10), 200);
    const pv = (x) => Number(x.pr_venda || x.custo || 0);
    const porLoja = {};
    for (const x of est) {
      const mv = Number(x.media_dia || 0);
      if (!(mv > 0 && pv(x) > 0 && pv(x) < 2000) || Math.abs(x.quantidade) >= 100000) continue;
      if (!frescos && /^(AC|SC|PD) /i.test(x.descricao || '')) continue;
      (porLoja[x.loja] = porLoja[x.loja] || []).push(x);
    }
    const topo = {}; const itens = new Set();
    for (const [l, xs] of Object.entries(porLoja)) {
      topo[l] = xs.sort((a, b) => Number(b.media_dia) * pv(b) - Number(a.media_dia) * pv(a)).slice(0, n).map((x) => x.item);
      topo[l].forEach((i) => itens.add(i));
    }
    const prod = new Map((d.produtos || []).map((p) => [p.item, p]));
    return { data: est.reduce((a, x) => (x.atualizado_em > a ? x.atualizado_em : a), '') || null, com_media: est.some((x) => x.media_dia != null),
      cd: d.empresa?.loja_cd ?? 3, top: topo,
      itens: [...itens].map((i) => { const ls = est.filter((x) => x.item === i).sort((a, b) => a.loja - b.loja);
        return { item: i, descricao: ls[0]?.descricao, unidade: ls[0]?.unidade, fator: prod.get(i)?.fator ?? null,
          lojas: ls.map((x) => ({ loja: x.loja, q: Number(x.quantidade), mv: Number(x.media_dia || 0), pv: pv(x) })) }; }) };
  },
  async estoqueDiagnostico() {
    eu(); const d = carregar(); const est = d.estoque || [];
    if (!est.length) return { vazio: true };
    const dia = est.reduce((a, x) => (x.atualizado_em > a ? x.atualizado_em : a), '').slice(0, 10);
    const menos = (n) => new Date(new Date(dia + 'T12:00:00').getTime() - n * 864e5).toISOString().slice(0, 10);
    const med = {}; for (const x of est) if (x.custo > 0) (med[x.item] = med[x.item] || []).push(Number(x.custo));
    const mediana = (l) => { if (!l?.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const e = est.map((x) => { const q = Number(x.quantidade), c = Number(x.custo || 0), cm = mediana(med[x.item]);
      return { loja: x.loja, item: x.item, descricao: x.descricao, unidade: x.unidade, q, c, c_med: cm, ult_venda: x.ult_venda, ult_compra: x.ult_compra,
        erro: cm > 0 && c > 20 * cm && c > 50 ? 'custo' : Math.abs(q) >= 100000 || Math.abs(q * c) > 50000 ? 'quantidade' : null }; });
    const esp = []; for (const n of e) if (n.q <= -10) for (const o of e) if (o.item === n.item && o.loja !== n.loja && o.q > 0 && o.q >= -n.q * 0.8 && o.q <= -n.q * 1.25)
      esp.push({ loja_neg: n.loja, item: n.item, descricao: n.descricao, unidade: n.unidade, q_neg: n.q, loja_pos: o.loja, q_pos: o.q, c: n.c });
    const parado = (x) => x.q > 0 && !x.erro && (!x.ult_venda || x.ult_venda < menos(60));
    const ruptura = (x) => x.q <= 0 && !x.erro && x.ult_venda >= menos(15);
    const lojasN = [...new Set(e.map((x) => x.loja))].sort((a, b) => a - b);
    const lojas = lojasN.map((l) => { const z = e.filter((x) => x.loja === l); const sm = (f, v) => z.filter(f).reduce((a, x) => a + v(x), 0);
      return { data: dia, loja: l, negativos: z.filter((x) => x.q < 0).length, valor_neg: sm((x) => x.q < 0 && !x.erro, (x) => -x.q * x.c),
        parados: z.filter(parado).length, valor_parado: sm(parado, (x) => x.q * x.c), rupturas: z.filter((x) => x.q <= 0 && x.ult_venda >= menos(15)).length,
        erros: z.filter((x) => x.erro).length, espelhos: esp.filter((x) => x.loja_neg === l).length, valor_estoque: sm((x) => x.q > 0 && !x.erro, (x) => x.q * x.c) }; });
    d.estoqueFotos = (d.estoqueFotos || []).filter((f) => f.data !== dia).concat([{ data: dia, ...['negativos', 'valor_neg', 'parados', 'valor_parado', 'rupturas', 'erros', 'espelhos']
      .reduce((o, k) => ({ ...o, [k]: lojas.reduce((a, l) => a + l[k], 0) }), {}) }]).sort((a, b) => (a.data < b.data ? -1 : 1)).slice(-12);
    salvar();
    return { data: dia, lojas, historico: d.estoqueFotos,
      erros: e.filter((x) => x.erro).sort((a, b) => Math.abs(b.q * b.c) - Math.abs(a.q * a.c)).map((x) => ({ ...x, valor: x.q * x.c })),
      espelhos: esp.sort((a, b) => Math.abs(b.q_neg * b.c) - Math.abs(a.q_neg * a.c)),
      rupturas: e.filter(ruptura).map((x) => ({ ...x, outras: e.filter((o) => o.item === x.item && o.loja !== x.loja && o.q > 0 && !o.erro).sort((a, b) => b.q - a.q).map((o) => ({ loja: o.loja, q: o.q })) })),
      parados: e.filter(parado).sort((a, b) => b.q * b.c - a.q * a.c).map((x) => ({ ...x, valor: x.q * x.c })) };
  },
  async estoqueProduto(busca) {
    eu(); const e = carregar().estoque || []; const t = String(busca).trim().toUpperCase(); const c = t.replace(/\D/g, '').replace(/^0+/, '');
    const re = new RegExp(t.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'));
    const itens = [...new Set(e.filter((x) => (/^[0-9 ]+$/.test(t) ? x.item === c || x.ean === c : re.test(x.descricao || ''))).map((x) => x.item))].slice(0, 40);
    return itens.map((i) => { const ls = e.filter((x) => x.item === i).sort((a, b) => a.loja - b.loja); return { item: i, descricao: ls[0].descricao, ean: ls[0].ean, unidade: ls[0].unidade, lojas: ls.map((x) => ({ loja: x.loja, quantidade: x.quantidade, ult_compra: x.ult_compra })) }; });
  },
  async transferenciasDoMes(mes) {
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(a, m - 1, 1).toISOString(), fim = new Date(a, m, 1).toISOString();
    return (await this.transferencias()).filter((t) => t.criado_em >= ini && t.criado_em < fim);
  },
  async novaTransferencia(destinoId) {
    const p = eu(); const d = carregar();
    d.transferencias = d.transferencias || []; d.seqTransf = (d.seqTransf || 0) + 1;
    d.transferencias.push({ id: d.seqTransf, destino_id: destinoId, situacao: 'separando', criado_perfil: p.id, criado_por: p.nome, criado_em: agora() });
    salvar(); return d.seqTransf;
  },
  async buscarProduto(codigo) {
    eu(); const d = carregar(); const c = String(codigo || '').replace(/\D/g, '').replace(/^0+/, '');
    const e = (d.produtoEans || {})[c] || (c.length <= 7 && (d.produtos || {})[c] ? c : null);
    return e && d.produtos?.[e] ? { item: e, ...d.produtos[e] } : null;
  },
  async somarItemTransferencia(id, codigo, qtd) {
    eu(); const d = carregar(); const c = String(codigo || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!c) throw new Error('Bipe ou digite o código do produto.');
    if (!(qtd > 0)) throw new Error('Digite a quantidade (maior que zero).');
    const prod = await this.buscarProduto(c);
    d.transfItens = d.transfItens || [];
    let it = d.transfItens.find((i) => i.transferencia_id === id && i.codigo === c);
    if (it) it.quantidade += qtd;
    else { d.seqTI = (d.seqTI || 0) + 1; it = { id: d.seqTI, transferencia_id: id, codigo: c, item: prod?.item || null, descricao: prod?.descricao || null, quantidade: qtd, criado_em: agora() }; d.transfItens.push(it); }
    salvar(); return it;
  },
  async quantidadeItemTransferencia(itemId, qtd) {
    eu(); const d = carregar();
    if (!(qtd > 0)) d.transfItens = d.transfItens.filter((i) => i.id !== itemId);
    else d.transfItens.find((i) => i.id === itemId).quantidade = qtd;
    salvar();
  },
  async enviarTransferencia(id) {
    eu(); const d = carregar(); const t = d.transferencias.find((x) => x.id === id);
    if (!(d.transfItens || []).some((i) => i.transferencia_id === id)) throw new Error('Bipe pelo menos um produto antes de enviar.');
    t.situacao = 'enviada'; t.enviado_em = agora(); salvar();
  },
  async excluirTransferencia(id) {
    eu(); const d = carregar(); const t = d.transferencias.find((x) => x.id === id);
    if (!t) throw new Error('Transferência não encontrada.');
    if (t.situacao === 'gerada') throw new Error('A nota desta transferência já foi feita: não dá para excluir.');
    d.transferencias = d.transferencias.filter((x) => x.id !== id); d.transfItens = (d.transfItens || []).filter((i) => i.transferencia_id !== id); salvar();
  },
  async cancelarTransferencia(id) { eu(); const d = carregar(); d.transferencias.find((x) => x.id === id).situacao = 'cancelada'; salvar(); },
  async marcarTransferenciasGeradas(ids, nota = null, gerada = true) {
    const p = eu(); const d = carregar(); let n = 0;
    for (const t of d.transferencias) if (ids.includes(t.id) && ['enviada', 'gerada'].includes(t.situacao)) {
      Object.assign(t, gerada ? { situacao: 'gerada', gerado_em: agora(), gerado_por: p.nome, nota_numero: nota || t.nota_numero } : { situacao: 'enviada', gerado_em: null, gerado_por: null }); n++;
    }
    salvar(); return n;
  },
  async importarProdutos(linhas) {
    eu(); const d = carregar(); d.produtos = d.produtos || {}; d.produtoEans = d.produtoEans || {};
    const limpa = (t) => String(t || '').replace(/\D/g, '').replace(/^0+/, '');
    let codigos = 0;
    for (const l of linhas) {
      const item = limpa(l.item); if (!item || !l.descricao) continue;
      d.produtos[item] = { descricao: l.descricao, unidade: l.unidade || null, un_compra: l.un_compra || null, fator: Number(l.fator) || null, min_validade: Number(l.min_validade) || null };
      const e = limpa(l.ean); if (e.length >= 7) { d.produtoEans[e] = item; codigos++; }
    }
    let completados = 0;
    for (const i of d.transfItens || []) {
      const t = (d.transferencias || []).find((x) => x.id === i.transferencia_id);
      const item = d.produtoEans[i.codigo];
      if (!i.item && item && t && ['separando', 'enviada'].includes(t.situacao)) { i.item = item; i.descricao = d.produtos[item].descricao; completados++; }
    }
    salvar(); return { produtos: Object.keys(d.produtos).length, codigos, completados };
  },
  async contarProdutos() { eu(); return { total: Object.keys(carregar().produtos || {}).length, atualizado: null }; },

  // ---------------- entrada no ERP (demo) ----------------
  async notasParaEntrada() {
    eu(); const d = carregar();
    return (d.recebimentos || []).filter((r) => r.finalizado_em && r.nota_id).map((r) => {
      const n = d.notas.find((x) => x.id === r.nota_id) || {};
      const itens = (d.itens || []).filter((i) => i.nota_id === r.nota_id);
      return { recebimento_id: r.id, nota_id: n.id, filial_id: n.filial_id, numero: n.numero, serie: n.serie, fornecedor: n.fornecedor, valor: n.valor,
        emissao: n.emissao, finalizado_em: r.finalizado_em, finalizado_por: r.finalizado_por, entrada_em: r.entrada_em || null, entrada_por: r.entrada_por || null,
        total: itens.length, conferidos: itens.filter((i) => i.conferido_em).length, divergentes: itens.filter((i) => i.ean_divergente).length,
        qtd_diferente: itens.filter((i) => i.qtd_contada != null && Math.abs(Number(i.qtd_contada) - Number(i.quantidade)) > 0.0005).length,
        fora_da_nota: (d.extras || []).filter((x) => x.nota_id === r.nota_id).length };
    });
  },
  async marcarEntrada(ids, feita = true) {
    const p = eu(); const d = carregar(); let n = 0;
    for (const r of d.recebimentos || []) if (ids.includes(r.id) && r.finalizado_em) { r.entrada_em = feita ? agora() : null; r.entrada_por = feita ? p.nome : null; n++; }
    salvar(); return n;
  },

  // ---------------- validade e perdas (demo) ----------------
  async validades() { eu(); return [...(carregar().validades || [])].sort((a, b) => (a.validade < b.validade ? -1 : 1)); },
  async registrarValidade(filialId, codigo, validade, lote, qtd) {
    const p = eu(); const d = carregar(); const c = String(codigo || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!c) throw new Error('Bipe ou digite o código do produto.');
    if (!validade) throw new Error('Digite a data de validade.');
    const prod = await this.buscarProduto(c);
    d.validades = d.validades || []; d.seqVal = (d.seqVal || 0) + 1;
    d.validades.push({ id: d.seqVal, filial_id: filialId, codigo: c, item: prod?.item || null, descricao: prod?.descricao || null, validade, lote: lote || null, quantidade: qtd ?? null, situacao: 'ativo', criado_por: p.nome, criado_perfil: p.id, criado_em: agora() });
    salvar(); return d.seqVal;
  },
  async baixarValidade(id, situacao) {
    const p = eu(); const v = carregar().validades.find((x) => x.id === id);
    Object.assign(v, { situacao, baixa_em: situacao === 'ativo' ? null : agora(), baixa_por: situacao === 'ativo' ? null : p.nome }); salvar();
  },
  async perdas() { eu(); return [...(carregar().perdas || [])].sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1)); },
  async souDono() { return false; },
  async donoCriarEmpresa() { throw new Error('Na demonstração não dá para criar empresas.'); },
  async donoCriarGerencia() { throw new Error('Na demonstração não dá para criar empresas.'); },
  async donoEmpresas() { return []; },
  async donoAtualizarEmpresa() { throw new Error('Não disponível na demonstração.'); },
  async definirLojaCd(loja) { eu(); const d = carregar(); d.empresa.loja_cd = loja; salvar(); },
  async notasParaConferir() {
    eu(); const d = carregar();
    return (d.recebimentos || []).filter((r) => r.situacao === 'casada' && r.nota_id && !r.sem_conferencia_em).map((r) => {
      const n = (d.notas || []).find((x) => x.id === r.nota_id) || {}, it = (d.itens || []).filter((i) => i.nota_id === r.nota_id);
      return { recebimento_id: r.id, nota_id: r.nota_id, filial_id: n.filial_id, numero: n.numero, fornecedor: n.fornecedor, emissao: n.emissao, recebido_em: r.feito_em, total: it.length, conferidos: it.filter((i) => i.conferido_em).length };
    }).filter((x) => x.total && x.conferidos < x.total);
  },
  async perdasDoMes(mes) {
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(a, m - 1, 1).toISOString(), fim = new Date(a, m, 1).toISOString();
    return (await this.perdas()).filter((r) => r.criado_em >= ini && r.criado_em < fim);
  },
  async perdaLote(id, lote) { eu(); const d = carregar(); const x = (d.perdas || []).find((r) => r.id === id); if (x && !x.baixa_em) { x.lote = lote; salvar(); } },
  async registrarPerda(filialId, codigo, qtd, motivo, obs, validadeId) {
    const p = eu(); const d = carregar(); const c = String(codigo || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!c) throw new Error('Bipe ou digite o código do produto.');
    if (!(qtd > 0)) throw new Error('Digite a quantidade perdida (maior que zero).');
    const prod = await this.buscarProduto(c);
    d.perdas = d.perdas || []; d.seqPerda = (d.seqPerda || 0) + 1;
    const r = { id: d.seqPerda, filial_id: filialId, codigo: c, item: prod?.item || null, descricao: prod?.descricao || null, quantidade: qtd, motivo, custo_unit: null, obs: obs || null, validade_id: validadeId || null, criado_por: p.nome, criado_perfil: p.id, criado_em: agora() };
    d.perdas.push(r);
    if (validadeId) { const v = d.validades.find((x) => x.id === validadeId); if (v) Object.assign(v, { situacao: 'perda', baixa_em: agora(), baixa_por: p.nome }); }
    salvar(); return r;
  },
  async apagarPerda(id) { eu(); const d = carregar(); d.perdas = d.perdas.filter((x) => x.id !== id); salvar(); },
  async marcarPerdasBaixadas(ids, baixada = true) {
    const p = eu(); const d = carregar(); let n = 0;
    for (const r of d.perdas || []) if (ids.includes(r.id)) { r.baixa_em = baixada ? agora() : null; r.baixa_por = baixada ? p.nome : null; n++; }
    salvar(); return n;
  },
};
