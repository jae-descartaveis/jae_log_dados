import { FIXOS_SIG, TIPO_SAIDA_PADRAO, TIPO_TELEFONE_SIG, tarifaBancaria } from './opcoesSig';

/**
 * Plano de preenchimento da tela Clientes 1/11 do SIG2000 (robô, docs/clientes/ROBO_SIG.md). Puro: usado pelo
 * portal (rota /api/clientes/robo-sig, que entrega o plano ao robô no computador de quem acionou) e pelo script
 * de manutenção scripts/clientes/robo-sig.ts.
 */

export type Linha = Record<string, unknown>;

export interface ItemPlano {
  campo: string;
  valor: string;
}

/** Endereço de cliente do SIG, agrupado (tabela cli_sig_enderecos, migração 0061). qtd = quantos clientes. */
export interface EnderecoSig {
  cep: string; // só números
  bairro: string; // nome normalizado
  bai: number;
  cid: number;
  uf: string;
  rota: string;
  qtd: number;
}

export interface CodigosEndereco {
  bairroCodigo: number | null;
  cidadeCodigo: number | null;
  roteiro: string;
  /** De onde veio a decisão, para o relatório. */
  fonte: string;
}

export const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

/** Sem acento, maiúscula, espaços simples. */
export const normal = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** O valor mais frequente (somando qtd), se tiver pelo menos `folga` dos casos. */
function maioria<T>(itens: { v: T; n: number }[], folga = 0.7): T | null {
  const total = itens.reduce((a, x) => a + x.n, 0);
  if (!total) return null;
  const soma = new Map<T, number>();
  for (const { v, n } of itens) soma.set(v, (soma.get(v) ?? 0) + n);
  const [v, q] = [...soma.entries()].sort((a, b) => b[1] - a[1])[0];
  return q / total >= folga ? v : null;
}
const contar = (l: EnderecoSig[]) => l.reduce((a, x) => a + x.qtd, 0);

/**
 * Códigos de bairro e cidade pelos endereços dos clientes do SIG. `tabela` precisa ter pelo menos as linhas do mesmo
 * CEP, da mesma região (5 primeiros números) e do mesmo nome de bairro. A primeira regra que decidir vale:
 *   1. CEP exato: bairro e cidade mais frequentes.
 *   2. Cidade pela região do CEP; bairro pelo nome dentro dessa cidade.
 * Só decide com folga (70%). Sem decisão = o campo fica para a lupa.
 */
export function codigosDoEndereco(tabela: EnderecoSig[], cep: string, bairro: string, uf: string): CodigosEndereco {
  const c = cep.replace(/\D/g, '');
  const b = normal(bairro);
  const vazio: CodigosEndereco = { bairroCodigo: null, cidadeCodigo: null, roteiro: '', fonte: 'sem referência no SIG' };
  if (c.length !== 8) return { ...vazio, fonte: 'sem CEP' };
  const rotas = (l: EnderecoSig[]) => maioria(l.filter((x) => x.rota).map((x) => ({ v: x.rota, n: x.qtd }))) ?? '';

  const mesmoCep = tabela.filter((x) => x.cep === c && (!uf || x.uf === uf));
  if (mesmoCep.length) {
    const par = maioria(mesmoCep.map((x) => ({ v: `${x.bai}|${x.cid}`, n: x.qtd })));
    if (par) {
      const [bai, cid] = par.split('|').map(Number);
      return { bairroCodigo: bai, cidadeCodigo: cid, roteiro: rotas(mesmoCep), fonte: `CEP igual em ${contar(mesmoCep)} cliente(s)` };
    }
  }

  const regiao = tabela.filter((x) => x.cep.slice(0, 5) === c.slice(0, 5) && (!uf || x.uf === uf));
  const cid = contar(regiao) >= 3 ? maioria(regiao.map((x) => ({ v: x.cid, n: x.qtd }))) : null;
  if (!cid) return vazio;
  if (!b) return { ...vazio, cidadeCodigo: cid, fonte: 'cidade pela região do CEP; bairro em branco' };
  const doBairro = tabela.filter((x) => x.cid === cid && x.bairro === b);
  const bai = maioria(doBairro.map((x) => ({ v: x.bai, n: x.qtd })));
  return {
    bairroCodigo: bai,
    cidadeCodigo: cid,
    roteiro: bai ? rotas(doBairro) : '',
    fonte: bai ? `cidade pela região do CEP; bairro pelo nome (${contar(doBairro)} cliente(s))` : 'cidade pela região do CEP; bairro não achado pelo nome',
  };
}

/** "2016-09-22" → "22092016" (o campo de data do SIG recebe só os números). */
const dataSig = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}` : '');
/** 2000 → "2000,00". */
const valorSig = (n: unknown) => (n === null || n === undefined || n === '' ? '' : Number(n).toFixed(2).replace('.', ','));
/** Aba Vendas → Conta/Faturamento: a do cliente modelo (31077). Fica só no servidor (não vai para a página nem para public/). */
const CONTA_FATURAMENTO = '0012568-7';
const hojeSP = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/**
 * Plano na ordem das abas: cabeçalho (Pessoa antes do CNPJ/CPF, que muda a máscara), Endereços, Ficha Financeira,
 * Parâmetros, Observações, Vendas. Campo vazio fica de fora (o robô não apaga o que o SIG já sugere).
 * Tudo o que o cliente modelo (31077) tem preenchido nessas abas entra (pedido de 15/12/2026): o que é igual para
 * todo cliente vem de FIXOS_SIG; o que muda, da aprovação (sig_ficha, migração 0069).
 */
export function montarPlano(s: Linha, parecer: string, end: CodigosEndereco): { plano: ItemPlano[]; pendentes: string[] } {
  const pj = s.tipo !== 'PF';
  const emailNfe = txt(s.email_nfe) || txt(s.email_cliente);
  const condicao = txt(s.condicao_aprovada);
  const fi = (s.sig_ficha && typeof s.sig_ficha === 'object' ? s.sig_ficha : {}) as Record<string, string | undefined>;
  const modo = txt(s.sig_modo_cobranca);
  // Aba Observações = o parecer escrito na aprovação (decisão de 14/12). Sem parecer, a linha de liberação no estilo
  // que o cadastro já usa no SIG ("06/1/2025- LIBERADO LIMITE DE R$ 2.000/28DD").
  const observacao = parecer.trim()
    ? parecer.trim().replace(/\r?\n/g, '\r\n')
    : `${hojeSP()}- LIBERADO LIMITE DE R$ ${Number(s.limite_aprovado ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}${condicao ? `/${condicao.toUpperCase()}` : ''}`;

  // Telefones com etiqueta (0078): até 6 linhas, na ordem da solicitação. Solicitação antiga: telefone e WhatsApp.
  const lista = (Array.isArray(s.telefones) ? (s.telefones as { numero?: string; tipo?: string }[]) : []).filter((x) => txt(x.numero));
  const tels = lista.length
    ? lista.slice(0, 6).map((x) => ({ numero: txt(x.numero), tipo: TIPO_TELEFONE_SIG[txt(x.tipo)] ?? 'Comercial' }))
    : [
        { numero: txt(s.telefone), tipo: FIXOS_SIG.fone1Tipo },
        { numero: txt(s.whatsapp), tipo: FIXOS_SIG.fone2Tipo },
      ].filter((x) => x.numero);
  const fones: ItemPlano[] = tels.flatMap((x, i) => [
    { campo: `fone${i + 1}_tipo`, valor: x.tipo },
    { campo: `fone${i + 1}`, valor: x.numero },
  ]);
  // Pessoa e Tipo de contribuinte: o que o Fiscal respondeu (0078). O CST o SIG preenche sozinho pelo tipo de
  // contribuinte; o grau de risco também fica como o SIG põe (pedido de 17/12/2026).
  const pessoa = txt(s.fiscal_pessoa) || (pj ? 'Jurídica' : 'Física');
  const contribuinte = txt(s.fiscal_contribuinte) || txt(fi.tipo_contribuinte);
  const ent = s.entrega && typeof s.entrega === 'object' ? (s.entrega as Record<string, string>) : null;

  const todos: ItemPlano[] = [
    { campo: 'pessoa', valor: pessoa },
    { campo: 'status', valor: FIXOS_SIG.status },
    { campo: 'doc', valor: txt(s.doc) },
    { campo: 'fundacao', valor: dataSig(txt(s.fundacao)) },
    { campo: 'razao', valor: txt(s.razao).toUpperCase() },
    { campo: 'fantasia', valor: txt(s.fantasia).toUpperCase() },
    { campo: 'inscricao_estadual', valor: txt(s.inscricao_estadual) },
    { campo: 'inscricao_municipal', valor: txt(s.inscricao_municipal) },
    { campo: 'email', valor: txt(s.email_cliente) },
    { campo: 'email_nfe', valor: emailNfe },
    // Aba Endereços.
    { campo: 'titulo_endereco', valor: FIXOS_SIG.tituloEndereco },
    { campo: 'cep', valor: txt(s.cep) },
    { campo: 'logradouro', valor: txt(s.logradouro).toUpperCase() },
    { campo: 'numero', valor: txt(s.endereco_numero).toUpperCase() },
    { campo: 'complemento', valor: txt(s.complemento).toUpperCase() },
    { campo: 'estado', valor: txt(s.uf).toUpperCase() },
    // Cidade antes do bairro; o nome que o SIG mostra ao lado é conferido depois.
    { campo: 'cidade_codigo', valor: end.cidadeCodigo ? String(end.cidadeCodigo) : '' },
    { campo: 'bairro_codigo', valor: end.bairroCodigo ? String(end.bairroCodigo) : '' },
    // Roteiro: o mais usado pelos clientes do SIG do mesmo CEP ou bairro.
    { campo: 'roteiro', valor: end.roteiro },
    { campo: 'pais', valor: FIXOS_SIG.pais },
    { campo: 'pessoa_contato', valor: txt(s.contato).toUpperCase() },
    ...fones,
    // Ficha Financeira: valores da aprovação (0060 e 0069); as caixas que o cadastro deixa marcadas, marcadas.
    { campo: 'limite_credito', valor: valorSig(s.limite_aprovado) },
    { campo: 'caixa_limite', valor: 'marcada' },
    { campo: 'vencimento_limite', valor: dataSig(txt(fi.vencimento_limite)) },
    { campo: 'modo_cobranca', valor: modo },
    { campo: 'caixa_modo_cobranca', valor: 'marcada' },
    { campo: 'prazo_pagamento', valor: txt(s.sig_prazo_pagamento) },
    { campo: 'caixa_prazo', valor: 'marcada' },
    { campo: 'flag_orcamento', valor: FIXOS_SIG.flagOrcamento },
    { campo: 'tipo_contribuinte', valor: contribuinte },
    { campo: 'vendedor', valor: s.sig_vendedor ? String(s.sig_vendedor) : '' },
    { campo: 'transportadora', valor: FIXOS_SIG.transportadora },
    // Aba Parâmetros: atividade.
    { campo: 'parametro1', valor: txt(fi.atividade) },
    { campo: 'observacoes', valor: observacao },
    // Aba Vendas: tipo de saída padrão sempre 512; caixa da tabela de preços marcada; tarifa 1,90 no boleto e no FAT.
    { campo: 'tabela_precos', valor: FIXOS_SIG.tabelaPrecos },
    { campo: 'caixa_tabela_precos', valor: 'marcada' },
    { campo: 'grupo_clientes', valor: txt(fi.grupo_clientes) || FIXOS_SIG.grupoClientes },
    { campo: 'conta_faturamento', valor: CONTA_FATURAMENTO },
    { campo: 'tipo_saida', valor: TIPO_SAIDA_PADRAO },
    { campo: 'tarifa_bancaria', valor: tarifaBancaria(modo) },
    { campo: 'pedido_web', valor: FIXOS_SIG.pedidoWeb },
    { campo: 'isento_pis_cofins', valor: txt(fi.isento_pis_cofins) },
    { campo: 'aceitar_troca', valor: FIXOS_SIG.aceitarTroca },
    { campo: 'depositar_comissao', valor: FIXOS_SIG.depositarComissao },
  ];
  // O que fica para a pessoa no SIG.
  const pendentes = [
    ...(end.cidadeCodigo ? [] : ['Cidade: pela lupa (código não achado no SIG)']),
    ...(end.bairroCodigo ? [] : ['Bairro: pela lupa (código não achado no SIG)']),
    ...(end.roteiro ? [] : ['Roteiro: pela lupa (sem vizinhos no SIG)']),
    ...(modo ? [] : ['Modo de cobrança (aprovada antes da migração 0060)']),
    ...(txt(s.sig_prazo_pagamento) ? [] : ['Prazo de pagamento (aprovada antes da migração 0060)']),
    ...(s.sig_vendedor ? [] : ['Vendedor (código do SIG)']),
    ...(txt(fi.atividade) ? [] : ['Atividade, vencimento do limite e isento PIS/COFINS (aprovada antes de 15/12/2026)']),
    ...(contribuinte ? [] : ['Tipo de contribuinte (o Fiscal não respondeu)']),
    ...(lista.length > 6 ? ['Telefones além do 6º: o SIG só tem 6 linhas'] : []),
    // Aba Entrega: o + da grade grava o cadastro no SIG (teste de 16/12), por isso o robô ainda não cria a linha.
    ...(ent
      ? [`Aba Entrega: clicar no + da barra de baixo e preencher o endereço de entrega: ${[[ent.logradouro, ent.numero].filter(Boolean).join(', '), ent.complemento, ent.bairro, ent.cidade && ent.uf ? `${ent.cidade}/${ent.uf}` : ent.cidade, ent.cep ? `CEP ${ent.cep}` : ''].filter(Boolean).join(' · ')}`]
      : ['Aba Entrega: sem endereço de entrega; o SIG usa o endereço principal ao salvar']),
    `Aba Vendedores: conferir o vendedor ${s.sig_vendedor ? String(s.sig_vendedor) : '(código do SIG)'} depois de salvar`,
  ];
  return { plano: todos.filter((i) => i.valor), pendentes };
}
