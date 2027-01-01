// =====================================================================
// DUPLICA · servicos/api-supabase.js
// A API de verdade: fala com o Supabase. Mesmas funções do api-demo.js.
//
// Leitura  → supabase.from('tabela').select(...)  (protegida pelas regras RLS)
// Gravação → supabase.rpc('funcao', {...})         (sql/02_funcoes.sql)
// Usuários → função "usuarios" no servidor          (supabase/functions/usuarios)
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { CONFIG } from '../config.js?v=508b1dc';
import { normalizarLogin } from '../util/formato.js?v=508b1dc';

// login guardado só nesta aba (sessionStorage): fechou a aba ou o navegador, pede usuário e senha de novo
let guarda;
try { sessionStorage.setItem('duplica-teste', '1'); sessionStorage.removeItem('duplica-teste'); guarda = sessionStorage; } catch { guarda = undefined; }
try { Object.keys(localStorage).filter((k) => /^sb-.*-auth-token/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* sem storage */ }
// lock próprio (sem navigator.locks): com a aba aberta dias seguidos, a renovação do login
// ficava presa na trava do navegador e toda consulta esperava para sempre ("Carregando…").
const semTrava = async (_nome, _espera, fn) => fn();
const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { storage: guarda, persistSession: true, lock: semTrava } });

/** Monta o e-mail interno do login: paulo + saoluiz → paulo@saoluiz.duplica.app */
const emailDe = (empresa, usuario) =>
  `${normalizarLogin(usuario)}@${normalizarLogin(empresa).replace(/[._-]/g, '')}.${CONFIG.DOMINIO_LOGIN}`;

/** Transforma o erro do Supabase numa mensagem que a pessoa entende */
function falha(error) {
  if (!error) return;
  const msg = error.message || String(error);
  if (/Invalid login credentials/i.test(msg)) throw new Error('Empresa, usuário ou senha incorretos.');
  throw new Error(msg);
}

/** O Supabase devolve no máximo 1000 linhas por vez: busca em páginas */
async function buscarTodas(montarConsulta) {
  const todas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montarConsulta().range(de, de + 999);
    falha(error);
    todas.push(...data);
    if (data.length < 1000) return todas;
  }
}

async function meuPerfil() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data, error } = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
  falha(error);
  return data;
}

export const apiSupabase = {
  demo: false,

  async entrar(empresa, usuario, senha) {
    const { error } = await sb.auth.signInWithPassword({ email: emailDe(empresa, usuario), password: senha });
    falha(error);
    const p = await meuPerfil();
    if (!p) { await sb.auth.signOut(); throw new Error('Usuário sem cadastro nesta empresa.'); }
    if (!p.ativo) { await sb.auth.signOut(); throw new Error('Este acesso foi desativado. Fale com o gerente.'); }
    return p;
  },

  async sair() { await sb.auth.signOut(); },

  async sessao() {
    const p = await meuPerfil();
    if (!p || !p.ativo) return null;
    const { data: empresa } = await sb.from('empresas').select('*').eq('id', p.empresa_id).maybeSingle();
    return { perfil: p, empresa };
  },

  async trocarSenha(nova) {
    if (nova.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
    falha((await sb.auth.updateUser({ password: nova })).error);
    falha((await sb.rpc('concluir_primeiro_acesso')).error);
  },

  /**
   * Carrega tudo que as telas usam. Para não pesar com o tempo, traz:
   *  - boletos ainda sem visto (qualquer data) e
   *  - boletos com vencimento nos últimos 120 dias ou no futuro
   */
  async carregarTudo() {
    const corte = new Date(); corte.setDate(corte.getDate() - 120);
    const corteISO = corte.toISOString().slice(0, 10);

    const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0); inicioDia.setDate(inicioDia.getDate() - 45);   // recebimentos e notas dos últimos 45 dias
    const [emp, filiais, perfis, boletos, recorrencias, recebimentos] = await Promise.all([
      sb.from('empresas').select('*').maybeSingle(),
      buscarTodas(() => sb.from('filiais').select('*').order('ordem')),
      buscarTodas(() => sb.from('perfis').select('id,nome,usuario,setor,papel,ativo,pendente').order('nome')),
      buscarTodas(() => sb.from('boletos')
        .select('*, nota:notas(id,filial_id,tipo,numero,serie,valor,fornecedor,fornecedor_cnpj,descricao,chave,emissao)')
        .or(`etapa.not.in.(visto,cancelado),vencimento.gte.${corteISO}`)
        .order('vencimento')),
      buscarTodas(() => sb.from('recorrencias').select('*').order('dia')),
      buscarTodas(() => sb.from('recebimentos').select('*, nota:notas(id,filial_id,tipo,numero,serie,valor,fornecedor,fornecedor_cnpj,descricao,chave,emissao)')
        .gte('feito_em', inicioDia.toISOString()).order('feito_em', { ascending: false })),
    ]);
    falha(emp.error);

    // separa as notas que vieram junto com os boletos
    const notas = new Map();
    for (const b of boletos) { if (b.nota) notas.set(b.nota.id, b.nota); delete b.nota; }
    // notas bipadas hoje (inclui as SEM boleto, que não vêm na lista acima)
    for (const r of recebimentos) { if (r.nota) notas.set(r.nota.id, r.nota); delete r.nota; }
    // Recebimento de mercadoria: toda nota com XML emitida desde empresas.recebimento_desde (no máximo 45 dias)
    if (emp.data?.recebimento_desde) {
      const de = [emp.data.recebimento_desde, inicioDia.toISOString().slice(0, 10)].sort().pop();
      const doXml = await buscarTodas(() => sb.from('notas')
        .select('id,filial_id,tipo,numero,serie,valor,fornecedor,fornecedor_cnpj,descricao,chave,emissao')
        .not('chave', 'is', null).gte('emissao', de).order('emissao', { ascending: false }));
      for (const n of doXml) if (!notas.has(n.id)) notas.set(n.id, n);
    }
    // conferência de produtos: quantos itens de cada nota já foram conferidos
    const conferencia = emp.data?.recebimento_desde ? await this.resumoConferencia(emp.data.recebimento_desde).catch(() => []) : [];
    // Entrada no ERP: notas que o CD terminou (para o número no menu do Fiscal)
    const meuId = (await sb.auth.getUser()).data?.user?.id;
    const eu = perfis.find((x) => x.id === meuId);
    const entNotas = eu && (eu.papel === 'gerente' || eu.setor === 'Fiscal') ? await this.notasParaEntrada().catch(() => undefined) : undefined;
    return { empresa: emp.data, filiais, perfis, notas: [...notas.values()], boletos, recorrencias, recebimentos, conferencia, ...(entNotas ? { entNotas } : {}) };
  },

  /** Relatório: todos os boletos do período (pagos, não pagos, cancelados), com a nota de cada um.
   *  campo = 'vencimento' (data do boleto) ou 'emissao' (data da nota) */
  async relatorio(de, ate, campo = 'vencimento') {
    const cols = 'id,filial_id,tipo,numero,serie,valor,fornecedor,fornecedor_cnpj,descricao,chave,emissao';
    const rel = campo === 'emissao' ? `nota:notas!inner(${cols})` : `nota:notas(${cols})`;
    const filtro = campo === 'emissao' ? 'nota.emissao' : 'vencimento';
    return buscarTodas(() => sb.from('boletos').select(`*, ${rel}`).gte(filtro, de).lte(filtro, ate).order('vencimento'));
  },

  /** Recebimento: bipou a DANFE (chave de 44 números) ou o Fiscal marcou na tela (manual) */
  async receberNota(chave, manual = false) {
    const { data, error } = await sb.rpc('receber_nota', { chave, manual });
    falha(error);
    return data;
  },

  /** Guarda a foto do boleto (Storage, pasta da empresa) e devolve o caminho */
  async enviarFotoBoleto(recebimentoId, blob) {
    const p = await meuPerfil();
    const caminho = `${p.empresa_id}/${recebimentoId}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from('boletos-fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
    falha(error);
    return caminho;
  },

  /** Resposta do "Tem boleto?": com fotos, os boletos da nota viram "Chegou" */
  async recebimentoBoleto(id, tem, fotos = []) {
    const { data, error } = await sb.rpc('recebimento_boleto', { p_id: id, tem, p_fotos: fotos });
    falha(error);
    return data;
  },

  /** Terminar nota (sai de "Chegaram" e vai para "Finalizadas"); terminar=false reabre */
  async terminarRecebimento(id, terminar = true) {
    const { error } = await sb.rpc('terminar_recebimento', { p_id: id, p_terminar: terminar });
    falha(error);
  },

  /** Recebimento sem conferência de produtos; sem=false volta a pedir a conferência */
  async recebimentoSemConferencia(id, sem = true) {
    const { error } = await sb.rpc('recebimento_sem_conferencia', { p_id: id, p_sem: sem });
    falha(error);
  },

  /** Bipou o código de barras do boleto no recebimento: preenche valor, vencimento e linha do boleto criado */
  async recebimentoCodigoBoleto(id, { barras, linha, valor, vencimento }) {
    const { data, error } = await sb.rpc('recebimento_codigo_boleto', { p_id: id, p_barras: barras, p_linha: linha || null, p_valor: valor, p_vencimento: vencimento || null });
    falha(error);
    return data;
  },

  /** Boleto lido que não bateu com nenhum: vira mais uma parcela da nota escolhida */
  async associarBoletoNota(notaId, { barras, linha, valor, vencimento }) {
    const { data, error } = await sb.rpc('associar_boleto_nota', { p_nota: notaId, p_barras: barras, p_linha: linha || null, p_valor: valor, p_vencimento: vencimento || null });
    falha(error);
    return data;
  },

  /** Endereço temporário (10 min) para ver uma foto */
  async urlFotoBoleto(caminho) {
    const { data, error } = await sb.storage.from('boletos-fotos').createSignedUrl(caminho, 600);
    falha(error);
    return data.signedUrl;
  },

  /** Avisa na hora quando alguém da empresa recebe uma nota ou anexa o boleto (Supabase Realtime) */
  ouvirRecebimentos(aoReceber) {
    const canal = sb.channel('recebimentos')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'recebimentos' }, (ev) => aoReceber(ev.new, false))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'recebimentos' }, (ev) => aoReceber(ev.new, true))
      .subscribe();
    return () => sb.removeChannel(canal);
  },

  async historico(boletoId) {
    const { data, error } = await sb.from('historico').select('*').eq('boleto_id', boletoId).order('feito_em');
    falha(error);
    return data;
  },

  async importarNota({ itens = [], ...dados }) {
    const { data, error } = await sb.rpc('importar_nota', { dados });
    falha(error);
    if (itens.length && ['importada', 'importada_sem_vencimento', 'importada_sem_boleto', 'duplicada'].includes(data)) {
      await sb.rpc('salvar_itens_nota', { chave: dados.chave, itens });   // produtos: se falhar, a nota já entrou
    }
    return data;
  },

  // ---------- conferência de produtos ----------
  async itensDaNota(notaId) {
    const { data, error } = await sb.from('nota_itens').select('*').eq('nota_id', notaId).order('n_item');
    falha(error);
    return data;
  },

  async resumoConferencia(desde) {
    const { data, error } = await sb.rpc('resumo_conferencia', { desde });
    falha(error);
    return data || [];
  },

  async enviarFotoProduto(itemId, blob) {
    const p = await meuPerfil();
    const caminho = `${p.empresa_id}/${itemId}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from('produtos-fotos').upload(caminho, blob, { contentType: 'image/jpeg' });
    falha(error);
    return caminho;
  },

  async conferirItem(itemId, eanLido, foto, manual = false, divergente = false) {
    const { data, error } = await sb.rpc('conferir_item', { p_item: itemId, p_ean_lido: eanLido || null, p_foto: foto || null, p_manual: manual, p_divergente: divergente });
    falha(error);
    return data;
  },

  async conferirValidade(itemId, validade, lote, semValidade = false) {
    const { data, error } = await sb.rpc('conferir_validade', { p_item: itemId, p_validade: validade || null, p_lote: lote || null, p_sem_validade: semValidade });
    falha(error);
    return data;
  },

  async produtosSemValidade() {
    const { data, error } = await sb.from('produtos_sem_validade').select('codigo');
    falha(error);
    return (data || []).map((r) => r.codigo);
  },

  async desconferirItem(itemId) {
    const { data, error } = await sb.rpc('desconferir_item', { p_item: itemId });
    falha(error);
    return data;
  },

  // ---------- conferência cega ----------
  async contarItem(itemId, qtd, recontado = false) {
    const { error } = await sb.rpc('contar_item', { p_item: itemId, p_qtd: qtd, p_recontado: recontado });
    falha(error);
  },
  async extrasDaNota(notaId) {
    const { data, error } = await sb.from('nota_extras').select('*').eq('nota_id', notaId).order('criado_em');
    falha(error);
    return data || [];
  },
  async registrarExtra(notaId, codigo, descricao, qtd, unidade, foto) {
    const { data, error } = await sb.rpc('registrar_extra', { p_nota: notaId, p_codigo: codigo || null, p_descricao: descricao || null, p_qtd: qtd, p_unidade: unidade || null, p_foto: foto || null });
    falha(error);
    return data;
  },
  async apagarExtra(id) {
    const { error } = await sb.rpc('apagar_extra', { p_id: id });
    falha(error);
  },

  async urlFotoProduto(caminho) {
    const { data, error } = await sb.storage.from('produtos-fotos').createSignedUrl(caminho, 600);
    falha(error);
    return data.signedUrl;
  },

  /** Apaga as fotos de produto com mais de 3 meses (fica só quem conferiu e quando) */
  async limparFotosAntigas() {
    const { data: caminhos, error } = await sb.rpc('fotos_produto_vencidas');
    falha(error);
    if (!caminhos?.length) return 0;
    falha((await sb.storage.from('produtos-fotos').remove(caminhos)).error);
    const { data } = await sb.rpc('fotos_produto_apagadas', { caminhos });
    return data || 0;
  },

  async avancar(ids, pessoa) {
    const { data, error } = await sb.rpc('avancar_boletos', { ids, pessoa: pessoa || null });
    falha(error);
    return data;
  },

  async receberDireto(ids, origem, pessoa) {
    const { data, error } = await sb.rpc('receber_direto_financeiro', { ids, origem, pessoa: pessoa || null });
    falha(error);
    return data;
  },

  async lancarAvulso(dados) {
    const { data, error } = await sb.rpc('lancar_avulso', { dados });
    falha(error);
    return data;
  },

  async definirParcelas(notaId, parcelas) {
    const { data, error } = await sb.rpc('definir_parcelas', { nota: notaId, parcelas });
    falha(error);
    return data;
  },

  async salvarRecorrencia(dados) {
    const { data, error } = await sb.rpc('salvar_recorrencia', { dados });
    falha(error);
    return data;
  },

  /** Notas de serviço (NFS-e avulsa e as geradas pelos serviços recorrentes) dos últimos 6 meses, com os boletos */
  async listarServicos() {
    const de = new Date(); de.setDate(de.getDate() - 180);
    return buscarTodas(() => sb.from('notas')
      .select('id,filial_id,tipo,numero,valor,fornecedor,descricao,emissao,importado_por,boletos(id,etapa,vencimento,valor,pago_em)')
      .in('tipo', ['servico', 'recorrente']).gte('emissao', de.toISOString().slice(0, 10))
      .order('emissao', { ascending: false }));
  },

  async gerarRecorrentes() {
    const { data, error } = await sb.rpc('gerar_recorrentes');
    falha(error);
    return data;
  },

  async cancelar(ids, motivo) {
    const { data, error } = await sb.rpc('cancelar_boletos', { ids, motivo });
    falha(error);
    return data;
  },

  /** forma: 'Boleto' (só com visto) ou pago direto ao fornecedor: 'Pix', 'Transferência', 'Dinheiro', 'Outro' */
  async marcarPago(ids, forma = 'Boleto', obs = null) {
    const { data, error } = await sb.rpc('marcar_pago', { ids, forma, obs: obs || null });
    falha(error);
    return data;
  },

  async fiscalPago(ids, forma, obs = null) {
    const { data, error } = await sb.rpc('fiscal_pago', { ids, forma, obs: obs || null });
    falha(error);
    return data;
  },
  async desfazerPago(boletoId, motivo) {
    falha((await sb.rpc('desfazer_pago', { boleto: boletoId, motivo })).error);
  },

  async corrigir(boletoId, motivo) {
    falha((await sb.rpc('corrigir_boleto', { boleto: boletoId, motivo })).error);
  },

  async vincularCodigo(boletoId, barras, linha, venc) {
    falha((await sb.rpc('vincular_codigo', { boleto: boletoId, barras, linha, venc: venc || null })).error);
  },

  async alterarVencimento(boletoId, nova, motivo) {
    falha((await sb.rpc('alterar_vencimento', { boleto: boletoId, nova, motivo: motivo || null })).error);
  },

  async salvarAnotacao(boletoId, texto) {
    falha((await sb.rpc('salvar_anotacao', { boleto: boletoId, texto })).error);
  },

  async enviarFoto(boletoId, arquivo) {
    const p = await meuPerfil();
    const nomeLimpo = arquivo.name.normalize('NFD').replace(/[^\w.-]/g, '_');
    const caminho = `${p.empresa_id}/${boletoId}/${Date.now()}-${nomeLimpo}`;
    falha((await sb.storage.from('comprovantes').upload(caminho, arquivo, { upsert: false })).error);
    falha((await sb.rpc('registrar_foto', { boleto: boletoId, caminho })).error);
    return caminho;
  },

  async urlFoto(caminho) {
    const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(caminho, 3600);
    falha(error);
    return data.signedUrl;
  },

  /** Cadastro aberto (página Criar conta): cria a empresa em teste grátis e já entra */
  async cadastrarEmpresa(dados) {
    const { data, error } = await sb.functions.invoke('usuarios', { body: { acao: 'cadastro_publico', ...dados } });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).erro || msg; } catch { /* mantém a mensagem padrão */ }
      throw new Error(msg);
    }
    if (!data?.empresa) throw new Error('Não foi possível concluir o cadastro. Tente de novo.');
    return data;
  },

  async criarUsuario(dados) {
    // pega a sessão atual (o Supabase renova o token se ele já venceu) e manda junto
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Sua sessão expirou. Saia e entre de novo.');
    const { data, error } = await sb.functions.invoke('usuarios', {
      body: { acao: 'criar_usuario', ...dados },
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (error) {
      // a função devolve { erro: "mensagem" } quando recusa
      let msg = error.message;
      try { msg = (await error.context.json()).erro || msg; } catch { /* mantém a mensagem padrão */ }
      throw new Error(msg);
    }
    return data;
  },

  async editarUsuario(dados) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Sua sessão expirou. Saia e entre de novo.');
    const { data, error } = await sb.functions.invoke('usuarios', {
      body: { acao: 'editar_usuario', ...dados },
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).erro || msg; } catch { /* mantém a mensagem padrão */ }
      throw new Error(msg);
    }
    return data;
  },

  /** painel de gerência do dono (função usuarios no servidor) */
  async donoChamar(acao, dados) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Sua sessão expirou. Saia e entre de novo.');
    const { data, error } = await sb.functions.invoke('usuarios', {
      body: { acao, ...dados }, headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).erro || msg; } catch { /* mantém a mensagem padrão */ }
      throw new Error(msg);
    }
    return data;
  },
  donoCriarEmpresa(dados) { return this.donoChamar('dono_criar_empresa', dados); },
  donoCriarGerencia(dados) { return this.donoChamar('dono_criar_gerencia', dados); },
  donoSenhaPessoa(id, senha) { return this.donoChamar('dono_senha_pessoa', { id, senha }); },
  donoApagarEmpresa(id, confirmar) { return this.donoChamar('dono_apagar_empresa', { id, confirmar }); },
  async donoEmpresaDetalhe(id) { const { data, error } = await sb.rpc('dono_empresa_detalhe', { p_id: id }); falha(error); return data; },
  async donoSalvarEmpresa(id, v) {
    falha((await sb.rpc('dono_salvar_empresa', { p_id: id, p_nome: v.nome, p_cidade: v.cidade, p_contato_nome: v.contato_nome, p_contato_email: v.contato_email, p_contato_telefone: v.contato_telefone })).error);
  },
  async donoSalvarFilial(empresa, filial, nome, cnpj) { falha((await sb.rpc('dono_salvar_filial', { p_empresa: empresa, p_filial: filial || null, p_nome: nome, p_cnpj: cnpj })).error); },
  async donoPessoaAtivo(id, ativo) { falha((await sb.rpc('dono_pessoa_ativo', { p_perfil: id, p_ativo: ativo })).error); },
  async donoLicencas() { const { data, error } = await sb.rpc('dono_licencas'); falha(error); return data || []; },
  async donoRevogarLicenca(id, motivo) { falha((await sb.rpc('dono_revogar_licenca', { p_id: id, p_motivo: motivo })).error); },
  /** função licencas no servidor: emitir, renovar, baixar */
  async licenca(acao, dados) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Sua sessão expirou. Saia e entre de novo.');
    const { data, error } = await sb.functions.invoke('licencas', { body: { acao, ...dados }, headers: { Authorization: `Bearer ${session.access_token}` } });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).erro || msg; } catch { /* mantém a mensagem padrão */ }
      throw new Error(msg);
    }
    return data;
  },

  async atualizarPessoa(alvoId, { ativo = null, papel = null }) {
    falha((await sb.rpc('atualizar_pessoa', { alvo: alvoId, novo_ativo: ativo, novo_papel: papel })).error);
  },

  async renomearFilial(filialId, novoNome) {
    falha((await sb.rpc('renomear_filial', { filial: filialId, novo_nome: novoNome })).error);
  },

  async salvarFilial(nome, cnpj) {
    const { data, error } = await sb.rpc('salvar_filial', { nome_filial: nome, cnpj_filial: cnpj });
    falha(error);
    return data;
  },

  // ---------------- transferências do CD (sem caderno) ----------------
  /** Transferências dos últimos 30 dias (e as abertas de qualquer data), com os produtos */
  async transferencias() {
    const corte = new Date(); corte.setDate(corte.getDate() - 30);
    return buscarTodas(() => sb.from('transferencias').select('*, itens:transferencia_itens(*)')
      .or(`situacao.in.(separando,enviada),criado_em.gte.${corte.toISOString()}`)
      .order('criado_em', { ascending: false }));
  },
  async importarEstoque(linhas, aoProgresso) {
    let n = 0;
    for (let k = 0; k < linhas.length; k += 4000) {
      const { data, error } = await sb.rpc('importar_estoque', { lote: linhas.slice(k, k + 4000) });
      falha(error);
      n += data || 0;
      aoProgresso?.(Math.min(1, (k + 4000) / linhas.length));
    }
    return n;
  },
  async etiquetaBalanca(codigo, filialId) {
    const { data, error } = await sb.rpc('etiqueta_balanca', { p_codigo: codigo, p_filial: filialId }); falha(error); return data;
  },
  async registrarPerdaEtiqueta(filialId, etiqueta, qtd, motivo, obs, forcar = false) {
    const { data, error } = await sb.rpc('registrar_perda_etiqueta', { p_filial: filialId, p_etiqueta: etiqueta, p_qtd: qtd, p_motivo: motivo, p_obs: obs || null, p_forcar: forcar });
    falha(error); return data;
  },
  async estoqueResumo() {
    const { data, error } = await sb.rpc('estoque_resumo'); falha(error); return data || { linhas: 0 };
  },
  async estoqueNegativos(loja) {
    const { data, error } = await sb.rpc('estoque_negativos', { p_loja: loja }).range(0, 19999); falha(error); return data || [];
  },
  async estoqueDiagnostico() {
    const { data, error } = await sb.rpc('estoque_diagnostico'); falha(error); return data;
  },
  async agendaDia(dia) {
    const { data, error } = await sb.rpc('agenda_dia', { p_dia: dia }); falha(error); return data;
  },
  async agendaMarcar(id, dia, feito) {
    const { error } = await sb.rpc('agenda_marcar', { p_id: id, p_dia: dia, p_feito: !!feito }); falha(error);
  },
  async agendaSalvar(t) {
    const { data, error } = await sb.rpc('agenda_salvar', { p_id: t.id, p_titulo: t.titulo, p_detalhe: t.detalhe || '', p_hora: t.hora || '',
      p_dias: t.dias, p_dia_mes: t.diaMes, p_data: t.data, p_tela: t.tela || '', p_aba: t.aba || '' }); falha(error); return data;
  },
  async agendaFolga(dia, nome) {
    const { error } = await sb.rpc('agenda_folga', { p_dia: dia, p_nome: nome || '' }); falha(error);
  },
  async agendaExcluir(id) {
    const { error } = await sb.rpc('agenda_excluir', { p_id: id }); falha(error);
  },
  async linhaDoTempo(dia) {
    const { data, error } = await sb.rpc('linha_do_tempo', { p_dia: dia }); falha(error); return data;
  },
  async estoqueReposicao(top, frescos) {
    const { data, error } = await sb.rpc('estoque_reposicao', { p_top: top, p_frescos: !!frescos }); falha(error); return data;
  },
  async estoqueProduto(busca) {
    const { data, error } = await sb.rpc('estoque_produto', { p_busca: busca }); falha(error); return data || [];
  },
  async transferenciasDoMes(mes) {
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(a, m - 1, 1), fim = new Date(a, m, 1);
    return buscarTodas(() => sb.from('transferencias').select('*, itens:transferencia_itens(*)')
      .gte('criado_em', ini.toISOString()).lt('criado_em', fim.toISOString())
      .order('criado_em', { ascending: false }));
  },
  async novaTransferencia(destinoId) {
    const { data, error } = await sb.rpc('nova_transferencia', { p_destino: destinoId });
    falha(error);
    return data;
  },
  async buscarProduto(codigo) {
    const { data, error } = await sb.rpc('buscar_produto', { codigo });
    falha(error);
    return data;
  },
  async somarItemTransferencia(id, codigo, qtd) {
    const { data, error } = await sb.rpc('transferencia_somar', { p_id: id, p_codigo: codigo, p_qtd: qtd });
    falha(error);
    return data;
  },
  async quantidadeItemTransferencia(itemId, qtd) {
    const { error } = await sb.rpc('transferencia_quantidade', { p_item: itemId, p_qtd: qtd });
    falha(error);
  },
  async enviarTransferencia(id) {
    const { error } = await sb.rpc('enviar_transferencia', { p_id: id });
    falha(error);
  },
  async cancelarTransferencia(id) {
    const { error } = await sb.rpc('cancelar_transferencia', { p_id: id });
    falha(error);
  },
  async excluirTransferencia(id) {
    const { error } = await sb.rpc('excluir_transferencia', { p_id: id });
    falha(error);
  },
  async marcarTransferenciasGeradas(ids, nota = null, gerada = true) {
    const { data, error } = await sb.rpc('transferencias_geradas', { p_ids: ids, p_nota: nota, p_gerada: gerada });
    falha(error);
    return data;
  },
  /** Cadastro de produtos (CSV do Avanço): manda em lotes de 2.000 linhas */
  async importarProdutos(linhas, aoAvancar) {
    let produtos = 0, codigos = 0;
    for (let i = 0; i < linhas.length; i += 2000) {
      const { data, error } = await sb.rpc('importar_produtos', { lote: linhas.slice(i, i + 2000) });
      falha(error);
      produtos += data.produtos; codigos += data.codigos;
      aoAvancar?.(Math.min(linhas.length, i + 2000), linhas.length);
    }
    const { data: completados } = await sb.rpc('completar_itens_transferencia');
    return { produtos, codigos, completados: completados || 0 };
  },
  async contarProdutos() {
    const { count, error } = await sb.from('produtos').select('item', { count: 'exact', head: true });
    falha(error);
    const { data } = await sb.from('produtos').select('atualizado_em').order('atualizado_em', { ascending: false }).limit(1);
    return { total: count || 0, atualizado: data?.[0]?.atualizado_em || null };
  },

  // ---------------- entrada no ERP (escritório) ----------------
  async notasParaEntrada() {
    const { data, error } = await sb.rpc('notas_para_entrada');
    falha(error);
    // diferenças da conferência cega (quantidade diferente e produto fora da nota)
    const { data: dif } = await sb.rpc('diferencas_conferencia');
    const m = new Map((dif || []).map((x) => [x.nota_id, x]));
    return (data || []).map((n) => ({ ...n, qtd_diferente: m.get(n.nota_id)?.qtd_diferente || 0, fora_da_nota: m.get(n.nota_id)?.fora_da_nota || 0 }));
  },
  async marcarEntrada(ids, feita = true) {
    const { data, error } = await sb.rpc('marcar_entrada', { p_ids: ids, p_feita: feita });
    falha(error);
    return data;
  },

  // ---------------- validade e perdas ----------------
  async validades() {
    const corte = new Date(); corte.setDate(corte.getDate() - 30);
    return buscarTodas(() => sb.from('validades').select('*')
      .or(`situacao.eq.ativo,baixa_em.gte.${corte.toISOString()}`).order('validade'));
  },
  async registrarValidade(filialId, codigo, validade, lote, qtd) {
    const { data, error } = await sb.rpc('registrar_validade', { p_filial: filialId, p_codigo: codigo, p_validade: validade, p_lote: lote || null, p_qtd: qtd ?? null });
    falha(error);
    return data;
  },
  async baixarValidade(id, situacao) {
    const { error } = await sb.rpc('baixar_validade', { p_id: id, p_situacao: situacao });
    falha(error);
  },
  async perdas() {
    const corte = new Date(); corte.setDate(corte.getDate() - 30);
    return buscarTodas(() => sb.from('perdas').select('*').gte('criado_em', corte.toISOString()).order('criado_em', { ascending: false }));
  },
  async souDono() {
    const { data, error } = await sb.rpc('sou_dono'); if (error) return false; return Boolean(data);
  },
  async donoEmpresas() {
    const { data, error } = await sb.rpc('dono_empresas'); falha(error); return data || [];
  },
  async donoAtualizarEmpresa(id, v) {
    const { error } = await sb.rpc('dono_atualizar_empresa', { p_id: id, p_situacao: v.situacao, p_plano: v.plano, p_lojas: v.lojas, p_valor: v.valor, p_pago_ate: v.pago_ate, p_teste_ate: v.teste_ate });
    falha(error);
  },
  async definirLojaCd(loja) {
    const { error } = await sb.rpc('definir_loja_cd', { p_loja: loja }); falha(error);
  },
  async notasParaConferir() {
    const { data, error } = await sb.rpc('notas_para_conferir'); falha(error); return data || [];
  },
  async perdasDoMes(mes) {
    const [a, m] = mes.split('-').map(Number);
    return buscarTodas(() => sb.from('perdas').select('*').gte('criado_em', new Date(a, m - 1, 1).toISOString())
      .lt('criado_em', new Date(a, m, 1).toISOString()).order('criado_em', { ascending: false }));
  },
  async registrarPerda(filialId, codigo, qtd, motivo, obs, validadeId) {
    const { data, error } = await sb.rpc('registrar_perda', { p_filial: filialId, p_codigo: codigo, p_qtd: qtd, p_motivo: motivo, p_obs: obs || null, p_validade_id: validadeId || null });
    falha(error);
    return data;
  },
  async perdaLote(id, lote) { const { error } = await sb.rpc('perda_lote', { p_id: id, p_lote: lote }); falha(error); },
  async apagarPerda(id) {
    const { error } = await sb.rpc('apagar_perda', { p_id: id });
    falha(error);
  },
  async marcarPerdasBaixadas(ids, baixada = true) {
    const { data, error } = await sb.rpc('perdas_baixadas', { p_ids: ids, p_baixada: baixada });
    falha(error);
    return data;
  },
};
