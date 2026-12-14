/**
 * Robô do SIG2000 para o Cadastro de Clientes (14/12/2026), fase 1 (assistida). Ver docs/clientes/ROBO_SIG.md.
 *
 * Pega uma solicitação APROVADA, monta o plano de preenchimento da tela Clientes 1/11 (mapa em
 * scripts/clientes/robo-sig/mapa-sig.json) e manda o sig-tela.ps1 preencher. NUNCA salva: a pessoa do cadastro
 * confere a tela e salva. Depois de salvo, a baixa automática (migração 0059) acha o código pelo CNPJ/CPF.
 * A fase 2 (salvar sozinho) só entra quando o cadastro definir quantas solicitações seguidas sem correção bastam.
 *
 * Uso (no computador com o SIG aberto na tela 1/11 e "Inserir" clicado):
 *   npm run robo-sig -- CAD-0012            preenche
 *   npm run robo-sig -- CAD-0012 --ensaio   só mostra o plano, sem mexer no SIG
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { TIPO_SAIDA_PADRAO } from '../../src/lib/clientes/opcoesSig';
import { codigosDoEndereco, normal as semAcento, tabelaEnderecos, type CodigosEndereco } from './robo-sig/enderecos';

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const agora = () => new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

interface ItemPlano {
  campo: string;
  valor: string;
}

/** "2016-09-22" → "22092016" (o campo de data do SIG recebe só os números). */
const dataSig = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}` : '');
/** 2000 → "2000,00". */
const valorSig = (n: unknown) => (n === null || n === undefined || n === '' ? '' : Number(n).toFixed(2).replace('.', ','));
const hojeSP = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/**
 * Plano na ordem da tela: cabeçalho (Pessoa antes do CNPJ/CPF, que muda a máscara), aba Endereços, aba Ficha
 * Financeira, aba Observações. Campo vazio fica de fora (o robô não apaga o que o SIG já sugere).
 */
function montarPlano(s: Linha, parecer: string, end: CodigosEndereco): { plano: ItemPlano[]; pendentes: string[] } {
  const pj = s.tipo !== 'PF';
  const emailNfe = txt(s.email_nfe) || txt(s.email_cliente);
  const limite = valorSig(s.limite_aprovado);
  const condicao = txt(s.condicao_aprovada);
  // Aba Observações = o parecer escrito na aprovação (decisão de 14/12). Sem parecer, a linha de liberação no estilo
  // que o cadastro já usa no SIG ("06/1/2025- LIBERADO LIMITE DE R$ 2.000/28DD").
  const observacao = parecer.trim()
    ? parecer.trim().replace(/\r?\n/g, '\r\n')
    : `${hojeSP()}- LIBERADO LIMITE DE R$ ${Number(s.limite_aprovado ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}${condicao ? `/${condicao.toUpperCase()}` : ''}`;

  const todos: ItemPlano[] = [
    { campo: 'pessoa', valor: pj ? 'Jurídica' : 'Física' },
    { campo: 'doc', valor: txt(s.doc) },
    { campo: 'fundacao', valor: dataSig(txt(s.fundacao)) },
    { campo: 'razao', valor: txt(s.razao).toUpperCase() },
    { campo: 'fantasia', valor: txt(s.fantasia).toUpperCase() },
    { campo: 'inscricao_estadual', valor: txt(s.inscricao_estadual) },
    { campo: 'inscricao_municipal', valor: txt(s.inscricao_municipal) },
    { campo: 'email', valor: txt(s.email_cliente) },
    { campo: 'email_nfe', valor: emailNfe },
    { campo: 'cep', valor: txt(s.cep) },
    { campo: 'logradouro', valor: txt(s.logradouro).toUpperCase() },
    { campo: 'numero', valor: txt(s.endereco_numero).toUpperCase() },
    { campo: 'complemento', valor: txt(s.complemento).toUpperCase() },
    { campo: 'estado', valor: txt(s.uf).toUpperCase() },
    // Cidade antes do bairro; o nome que o SIG mostra ao lado é conferido depois (main).
    { campo: 'cidade_codigo', valor: end.cidadeCodigo ? String(end.cidadeCodigo) : '' },
    { campo: 'bairro_codigo', valor: end.bairroCodigo ? String(end.bairroCodigo) : '' },
    { campo: 'pessoa_contato', valor: txt(s.contato).toUpperCase() },
    { campo: 'fone1', valor: txt(s.telefone) },
    { campo: 'fone2', valor: txt(s.whatsapp) },
    // Ficha Financeira: valores da aprovação (migração 0060); as caixas que o cadastro deixa marcadas, marcadas.
    { campo: 'limite_credito', valor: limite },
    { campo: 'caixa_limite', valor: 'marcada' },
    { campo: 'modo_cobranca', valor: txt(s.sig_modo_cobranca) },
    { campo: 'caixa_modo_cobranca', valor: 'marcada' },
    { campo: 'prazo_pagamento', valor: txt(s.sig_prazo_pagamento) },
    { campo: 'vendedor', valor: s.sig_vendedor ? String(s.sig_vendedor) : '' },
    // Aba Vendas: tipo de saída padrão sempre 512; caixa da tabela de preços marcada.
    { campo: 'tipo_saida', valor: TIPO_SAIDA_PADRAO },
    { campo: 'caixa_tabela_precos', valor: 'marcada' },
    { campo: 'observacoes', valor: observacao },
  ];
  // Regras que ainda dependem de definição do cadastro (docs/clientes/ROBO_SIG.md, "Campos em aberto").
  const pendentes = [
    ...(end.cidadeCodigo ? [] : ['Cidade: pela lupa (código não achado no SIG)']),
    ...(end.bairroCodigo ? [] : ['Bairro: pela lupa (código não achado no SIG)']),
    ...(txt(s.sig_modo_cobranca) ? [] : ['Modo de cobrança (aprovada antes da migração 0060)']),
    ...(txt(s.sig_prazo_pagamento) ? [] : ['Prazo de pagamento (aprovada antes da migração 0060)']),
    ...(s.sig_vendedor ? [] : ['Vendedor (código do SIG)']),
    `Roteiro${end.roteiro ? ` (sugestão pelos vizinhos: ${end.roteiro})` : ''}, vencimento do limite, grau de risco, Parâmetros`,
  ];
  return { plano: todos.filter((i) => i.valor), pendentes };
}

const normal = (v: string) => v.replace(/[^0-9A-Za-zÀ-ÿ@.]/g, '').toUpperCase();

async function main() {
  const args = process.argv.slice(2);
  const ensaio = args.includes('--ensaio');
  const alvo = args.find((a) => !a.startsWith('--')) ?? '';
  const numero = Number(alvo.replace(/\D/g, ''));
  if (!numero) throw new Error('Informe o número da solicitação. Ex.: npm run robo-sig -- CAD-0012');

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: s, error } = await sb.from('cli_solicitacoes').select('*').eq('numero', numero).maybeSingle();
  if (error) throw new Error(`Banco: ${error.message}`);
  if (!s) throw new Error(`CAD-${String(numero).padStart(4, '0')} não existe.`);
  if (s.etapa !== 'aprovada' && !ensaio) throw new Error(`CAD-${String(numero).padStart(4, '0')} está em "${s.etapa}". O robô só preenche solicitação aprovada.`);
  const { data: par } = await sb.from('cli_pareceres').select('texto').eq('solicitacao_id', s.id).maybeSingle();
  const tabela = await tabelaEnderecos(args.includes('--atualizar-enderecos'), (t) => console.log(t));
  const end = codigosDoEndereco(tabela, txt(s.cep), txt(s.bairro), txt(s.uf).toUpperCase());

  const { plano, pendentes } = montarPlano(s as Linha, txt(par?.texto), end);
  const pasta = join(process.cwd(), 'dados-locais', 'clientes', 'robo');
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, `plano-CAD-${String(numero).padStart(4, '0')}.json`);
  writeFileSync(arquivo, JSON.stringify(plano, null, 2), 'utf8');

  console.log(`[${agora()}] CAD-${String(numero).padStart(4, '0')} · ${s.razao} · ${plano.length} campo(s) no plano.`);
  console.log(`  Bairro/cidade: ${end.fonte}.`);
  if (s.etapa !== 'aprovada') console.log(`  (etapa "${s.etapa}": só o ensaio mostra; o preenchimento exige aprovada)`);
  if (ensaio) {
    for (const i of plano) console.log(`  ${i.campo.padEnd(20)} ${i.valor.replace(/\r\n/g, ' | ')}`);
    console.log('Ensaio: nada foi digitado no SIG.');
    return;
  }

  const ps = join(process.cwd(), 'scripts', 'clientes', 'robo-sig', 'sig-tela.ps1');
  let saida: string;
  try {
    saida = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, '-Modo', 'preencher', '-Plano', arquivo], { encoding: 'utf8', timeout: 180_000 });
  } catch (e) {
    const out = (e as { stdout?: string }).stdout ?? '';
    const erro = (() => {
      try {
        return JSON.parse(out).erro as string;
      } catch {
        return out || (e instanceof Error ? e.message : String(e));
      }
    })();
    throw new Error(`SIG: ${erro}`);
  }
  const r = JSON.parse(saida) as { preenchidos: { campo: string; ok: boolean; enviado?: string; lido?: string; erro?: string }[] };
  const problemas = r.preenchidos.filter((x) => !x.ok || (x.campo !== 'observacoes' && normal(x.lido ?? '') !== normal(x.enviado ?? '')));
  // Confere o nome que o SIG mostra ao lado dos códigos de cidade e bairro.
  try {
    const tela = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, '-Modo', 'inspecionar'], { encoding: 'utf8', timeout: 60_000 })) as { campos: Record<string, string> };
    const confere = (campo: string, esperado: string, rotulo: string) => {
      if (!plano.some((i) => i.campo === campo)) return;
      const lido = tela.campos[campo.replace('_codigo', '_nome')] ?? '';
      if (semAcento(lido) !== semAcento(esperado)) problemas.push({ campo, ok: false, erro: `${rotulo}: o SIG mostra "${lido}", a solicitação diz "${esperado}". Confira pela lupa.` });
    };
    confere('cidade_codigo', txt(s.cidade).replace(/\/.*/, ''), 'Cidade');
    confere('bairro_codigo', txt(s.bairro), 'Bairro');
  } catch {
    problemas.push({ campo: 'bairro_codigo', ok: false, erro: 'não consegui reler bairro e cidade; confira na tela' });
  }
  console.log(`Preenchidos ${r.preenchidos.length - problemas.length} de ${r.preenchidos.length}.`);
  for (const x of problemas) console.log(`  CONFERIR ${x.campo}: ${x.erro ?? `enviado "${x.enviado}", na tela "${x.lido}"`}`);
  console.log('Falta preencher à mão:');
  for (const x of pendentes) console.log(`  - ${x}`);
  console.log('Confira a tela e SALVE no SIG. A solicitação vira "Cadastrada no SIG" sozinha quando o sistema achar o CNPJ/CPF.');
}

main().catch((e) => {
  console.error(`[${agora()}] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
