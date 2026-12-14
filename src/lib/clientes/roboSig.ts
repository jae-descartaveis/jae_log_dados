import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { codigosDoEndereco, montarPlano, normal, txt, type EnderecoSig, type ItemPlano } from './planoSig';

/**
 * Robô do SIG no computador de quem aciona (docs/clientes/ROBO_SIG.md).
 *
 * O botão "Preencher no SIG" gera uma senha de uso curto (15 minutos) amarrada à solicitação e a quem clicou, e abre
 * jae-sig://preencher/<senha>. O robô instalado no computador troca a senha pelo plano em /api/clientes/robo-sig.
 * Assim o computador da usuária não guarda chave nenhuma do banco.
 */

const VALIDADE_MS = 15 * 60_000;

function chave(): Buffer {
  const segredo = process.env.SUPABASE_SECRET_KEY;
  if (!segredo) throw new Error('Servidor sem SUPABASE_SECRET_KEY.');
  // Chave própria, derivada da secreta: a senha do robô não serve para mais nada.
  return createHmac('sha256', segredo).update('jae-robo-sig-v1').digest();
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const assinatura = (corpo: string) => b64(createHmac('sha256', chave()).update(corpo).digest());

export function senhaRobo(solicitacaoId: string, usuarioId: string): string {
  const corpo = b64(JSON.stringify({ s: solicitacaoId, u: usuarioId, e: Date.now() + VALIDADE_MS }));
  return `${corpo}.${assinatura(corpo)}`;
}

/** Confere a senha; devolve a solicitação e o usuário, ou null (inválida ou vencida). */
export function lerSenhaRobo(senha: string): { solicitacaoId: string; usuarioId: string } | null {
  const [corpo, sig] = senha.split('.');
  if (!corpo || !sig) return null;
  const esperada = Buffer.from(assinatura(corpo));
  const recebida = Buffer.from(sig);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  try {
    const p = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8')) as { s: string; u: string; e: number };
    if (typeof p.s !== 'string' || typeof p.u !== 'string' || !(p.e > Date.now())) return null;
    return { solicitacaoId: p.s, usuarioId: p.u };
  } catch {
    return null;
  }
}

export interface PlanoRobo {
  codigo: string;
  razao: string;
  doc: string;
  plano: ItemPlano[];
  pendentes: string[];
  /** Nomes que o SIG deve mostrar ao lado dos códigos de cidade e bairro (o robô relê e compara). */
  conferir: { cidade: string; bairro: string };
  fonteEndereco: string;
}

/** Endereços do SIG que interessam ao CEP e ao bairro da solicitação (mesma região do CEP ou mesmo nome de bairro). */
async function enderecosPara(sb: SupabaseClient, cep: string, bairro: string): Promise<EnderecoSig[]> {
  const c = cep.replace(/\D/g, '');
  if (c.length !== 8) return [];
  const colunas = 'cep, uf, bairro, bai, cid, rota, qtd';
  const b = normal(bairro);
  const [regiao, mesmoNome] = await Promise.all([
    sb.from('cli_sig_enderecos').select(colunas).like('cep', `${c.slice(0, 5)}%`).limit(20000),
    b ? sb.from('cli_sig_enderecos').select(colunas).eq('bairro', b).limit(20000) : Promise.resolve({ data: [], error: null }),
  ]);
  if (regiao.error) throw new Error(`Endereços do SIG: ${regiao.error.message}`);
  const linhas = [...(regiao.data ?? []), ...(mesmoNome.data ?? [])] as EnderecoSig[];
  // A mesma linha pode vir nas duas buscas.
  const vistas = new Set<string>();
  return linhas.filter((x) => {
    const k = `${x.cep}|${x.uf}|${x.bairro}|${x.bai}|${x.cid}|${x.rota}`;
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/** Plano de preenchimento de uma solicitação APROVADA. `sb` com a chave secreta (só no servidor). */
export async function planoDaSolicitacao(sb: SupabaseClient, filtro: { id: string } | { numero: number }, permitirQualquerEtapa = false): Promise<PlanoRobo> {
  const q = sb.from('cli_solicitacoes').select('*');
  const { data: s, error } = await ('id' in filtro ? q.eq('id', filtro.id) : q.eq('numero', filtro.numero)).maybeSingle();
  if (error) throw new Error(error.message);
  if (!s) throw new Error('Solicitação não encontrada.');
  if (s.etapa !== 'aprovada' && !permitirQualquerEtapa) throw new Error('Só solicitação aprovada vai para o SIG.');
  const { data: par } = await sb.from('cli_pareceres').select('texto').eq('solicitacao_id', s.id).maybeSingle();
  const tabela = await enderecosPara(sb, txt(s.cep), txt(s.bairro));
  const end = codigosDoEndereco(tabela, txt(s.cep), txt(s.bairro), txt(s.uf).toUpperCase());
  const { plano, pendentes } = montarPlano(s, txt(par?.texto), end);
  return {
    codigo: `CAD-${String(s.numero).padStart(4, '0')}`,
    razao: txt(s.razao),
    doc: txt(s.doc),
    plano,
    pendentes,
    conferir: { cidade: end.cidadeCodigo ? txt(s.cidade).replace(/\/.*/, '') : '', bairro: end.bairroCodigo ? txt(s.bairro) : '' },
    fonteEndereco: end.fonte,
  };
}
