// Testes da parte determinística do agente de crédito (regras, casos parecidos e decisão), sem banco, portais nem IA.
//   npx tsx scripts/clientes/testar-agente.ts
// As regras são as iniciais da migração 0071.

import { avaliarRegras, casosSemelhantes, decidir, semelhanca, type CasoBase, type Config, type ParecerIa } from '../../src/lib/clientes/credito/regras';
import type { Fatores, Regra } from '../../src/lib/clientes/credito/tipos';

let total = 0;
const falhas: string[] = [];
const ok = (c: boolean, nome: string) => {
  total++;
  if (!c) falhas.push(nome);
};
const igual = (a: unknown, b: unknown, nome: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${nome} (esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)})`);

let id = 0;
const r = (tipoCliente: Regra['tipoCliente'], nome: string, fator: string, operador: Regra['operador'], valor: string, efeito: Regra['efeito'], parametro: number | null = null): Regra => ({
  id: ++id, ordem: id, ativo: true, tipoCliente, nome, fator, operador, valor, efeito, parametro, explicacao: '',
});
const REGRAS: Regra[] = [
  r('PJ', 'CNPJ não está ativo na Receita', 'receita.situacao', '<>', 'ATIVA', 'recusar'),
  r('PJ', 'Inscrição estadual não habilitada', 'sintegra.situacao', '=', 'nao_habilitada', 'analista'),
  r('todos', 'Recuperação judicial ou falência', 'serasa.recuperacao_judicial', '=', 'sim', 'recusar'),
  r('todos', 'Score Serasa baixo', 'serasa.score', '<', '400', 'analista'),
  r('todos', 'Protestos', 'serasa.protestos_qtd', '>', '0', 'analista'),
  r('todos', 'Pendências financeiras acima de R$ 5.000', 'serasa.pendencias_valor', '>', '5000', 'analista'),
  r('todos', 'Já tem título vencido com a JAE', 'sig.titulos_vencidos_valor', '>', '0', 'analista'),
  r('todos', 'Atrasou mais de 30 dias nos últimos 12 meses', 'sig.maior_atraso_dias', '>', '30', 'analista'),
  r('todos', 'Título em cobrança judicial', 'sig.judicial', '=', 'sim', 'recusar'),
  r('PJ', 'Empresa com menos de 6 meses', 'receita.idade_meses', '<', '6', 'limite_maximo', 1000),
  r('PJ', 'Empresa com menos de 2 anos', 'receita.idade_meses', '<', '24', 'limite_maximo', 5000),
  r('todos', 'Documento obrigatório sem arquivo', 'documentos.obrigatorios_faltando', '>', '0', 'analista'),
  r('todos', 'Bom pagador na JAE', 'sig.pago_em_dia_pct', '>=', '95', 'pontos', 20),
];

const BOM: Fatores = {
  'receita.situacao': 'ATIVA', 'receita.idade_meses': 60, 'sintegra.situacao': 'habilitada',
  'serasa.score': 780, 'serasa.protestos_qtd': 0, 'serasa.pendencias_valor': 0, 'serasa.recuperacao_judicial': 'nao',
  'sig.ja_cliente': 'nao', 'sig.titulos_vencidos_valor': 0, 'sig.judicial': 'nao', 'documentos.obrigatorios_faltando': 0,
};
const acionadas = (f: Fatores, tipo: 'PJ' | 'PF' = 'PJ') => avaliarRegras(REGRAS, f, tipo).filter((x) => x.resultado === 'acionada').map((x) => x.nome);

// --- Regras
igual(acionadas(BOM), [], 'cliente bom não aciona regra');
igual(acionadas({ ...BOM, 'receita.situacao': 'baixada' }), ['CNPJ não está ativo na Receita'], 'situação compara sem maiúsculas');
igual(acionadas({ ...BOM, 'serasa.score': 350 }), ['Score Serasa baixo'], 'score baixo');
igual(acionadas({ ...BOM, 'receita.idade_meses': 4 }), ['Empresa com menos de 6 meses', 'Empresa com menos de 2 anos'], 'empresa nova aciona os dois tetos');
igual(acionadas({ ...BOM, 'receita.situacao': 'BAIXADA' }, 'PF'), [], 'regra só de PJ não vale para PF');
const semSerasa = avaliarRegras(REGRAS, { ...BOM, 'serasa.score': null }, 'PJ');
igual(semSerasa.find((x) => x.fator === 'serasa.score')?.resultado, 'sem_dado', 'fator ausente = sem dado (não aciona)');
igual(avaliarRegras([{ ...REGRAS[3], ativo: false }], { 'serasa.score': 100 }, 'PJ').length, 0, 'regra desligada não é avaliada');
igual(avaliarRegras([r('todos', 'x', 'serasa.score', '<', '400,5', 'analista')], { 'serasa.score': 400 }, 'PJ')[0].resultado, 'acionada', 'aceita vírgula decimal');

// --- Decisão
const CFG: Config = { modo: 'automatico', alcada: 5000, confiancaMinima: 0.8, fontesObrigatorias: ['receita', 'sintegra', 'serasa', 'sig'], modoCobranca: 'BLT', prazoPagamento: '029' };
const IA: ParecerIa = { recomendacao: 'aprovar', limite: 3000, condicao: '28 dias', confianca: 0.9, parecer: 'ok', atividade: 'COMERCIO VAREJISTA' };
const TODAS = ['receita', 'sintegra', 'serasa', 'sig'];
const dec = (f: Fatores, mud: Partial<Parameters<typeof decidir>[0]> = {}) =>
  decidir({ regras: avaliarRegras(REGRAS, f, 'PJ'), ia: IA, limiteSolicitado: 3000, cfg: CFG, fontesOk: TODAS, etapa: 'recebida', vendedorSig: 242, ...mud });

let d = dec(BOM);
ok(d.automatica && d.recomendacao === 'aprovar' && d.limite === 3000, 'cliente bom dentro da alçada: aprova sozinho');
d = dec(BOM, { limiteSolicitado: 8000, ia: { ...IA, limite: 8000 } });
ok(!d.automatica && d.motivos.some((m) => /alçada/.test(m)), 'acima da alçada: vai para o setor');
d = dec({ ...BOM, 'serasa.score': 300 });
ok(!d.automatica && d.recomendacao === 'analista', 'regra de análise derruba a aprovação da IA');
d = dec({ ...BOM, 'receita.situacao': 'INAPTA' });
ok(!d.automatica && d.recomendacao === 'recusar', 'regra de recusa vira recomendação de recusa (sem recusar sozinho)');
d = dec({ ...BOM, 'receita.idade_meses': 4 });
ok(d.limite === 1000 && !d.automatica && d.motivos.some((m) => /menor que o pedido/.test(m)), 'teto da empresa nova corta o limite e não aprova sozinho');
d = dec(BOM, { fontesOk: ['receita', 'sintegra', 'sig'] });
ok(!d.automatica && d.motivos.some((m) => /serasa/.test(m)), 'Serasa sem resposta: não aprova sozinho');
d = dec(BOM, { cfg: { ...CFG, modo: 'sugestao' } });
ok(!d.automatica && d.recomendacao === 'aprovar', 'modo sugestão: recomenda, mas não aprova');
d = dec(BOM, { ia: { ...IA, confianca: 0.6 } });
ok(!d.automatica, 'confiança baixa: não aprova sozinho');
d = dec(BOM, { vendedorSig: null });
ok(!d.automatica && d.motivos.some((m) => /vendedor/.test(m)), 'sem código do vendedor no SIG: não aprova sozinho');
d = dec(BOM, { ia: { ...IA, atividade: '' } });
ok(!d.automatica && d.motivos.some((m) => /Atividade/.test(m)), 'sem atividade do SIG: não aprova sozinho');
d = dec(BOM, { grupoRede: true });
ok(!d.automatica && d.motivos.some((m) => /grupo/.test(m)), 'CNPJ de rede: vai para o setor');
d = dec(BOM, { etapa: 'em_analise' });
ok(!d.automatica, 'solicitação já pega por uma pessoa: não aprova sozinho');
d = dec(BOM, { ia: { ...IA, limite: 9000 } });
igual(d.limite, 3000, 'IA nunca sugere acima do pedido');
d = dec(BOM, { ia: { ...IA, recomendacao: 'recusar' } });
ok(!d.automatica && d.recomendacao === 'recusar', 'IA recomenda recusa: vai para uma pessoa');

// --- Casos parecidos
const caso = (numero: number, mud: Partial<CasoBase>): CasoBase => ({
  numero, decisao: 'aprovada', tipo: 'PJ', uf: 'RJ', cnae: '4729699', ramo: '', limiteSolicitado: 3000, limiteAprovado: 3000, compraMensal: null,
  condicao: '', motivo: '', parecer: '', decididaEm: `2026-12-${String(numero).padStart(2, '0')}`, ...mud,
});
const alvo = { tipo: 'PJ' as const, uf: 'RJ', cnae: '4729699', ramo: '', limiteSolicitado: 3000, compraMensal: null };
ok(semelhanca(alvo, caso(1, {})) === 1, 'caso idêntico = 100%');
ok(semelhanca(alvo, caso(2, { limiteSolicitado: 30000, cnae: '1091101', uf: 'SP', tipo: 'PF' })) < 0.3, 'caso muito diferente fica baixo');
const base = [caso(1, { limiteSolicitado: 3200 }), caso(2, { limiteSolicitado: 50000, cnae: '1091101' }), caso(3, { decisao: 'recusada', motivo: 'Score baixo', limiteSolicitado: 90000, cnae: '0111301' }), caso(4, {})];
const escolhidos = casosSemelhantes(alvo, base, 2);
igual(escolhidos[0].numero, 4, 'mais parecido primeiro (empate: mais recente)');
ok(escolhidos.some((c) => c.decisao === 'recusada'), 'sempre leva ao menos uma recusa para comparação');
igual(casosSemelhantes(alvo, [], 8).length, 0, 'sem histórico, sem casos');

console.log(`Testes do agente: ${total - falhas.length} de ${total} passaram.` + (falhas.length ? '\nFALHAS:\n- ' + falhas.join('\n- ') : ''));
process.exit(falhas.length ? 1 : 0);
