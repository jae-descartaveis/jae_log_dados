import type { SupabaseClient } from '@supabase/supabase-js';
import { enviarNexus, getNexus } from '../agendamento/wms';
import type { Galpao } from './picking';

/**
 * Cadastro de endereços no WMS Nexus (08/12/2026, autorizado pelo usuário): cria no WMS um endereço que a planilha
 * tem e o WMS não (divergência "endereço não existe no WMS"). Rota api/wms/v3/enderecos, a mesma da tela de cadastro
 * do Nexus. Formato conferido nos endereços que já existem (ex.: 85.04.22.00.01):
 *   local "01" · codigo "8504220001" (depósito + rua, prédio, nível e apto com 2 dígitos) · descricao "85.04.22.00.01"
 *   · prioridade "200" no nível 0 (picking) e "0" nos demais · deposito "85" · rua "04" · predio "22" · nivel "00" · apartamento "01".
 * Antes de criar, procura o endereço; depois de criar, confere que ele aparece. Nunca altera nem apaga.
 */

type Endereco = { rua: number; predio: number; nivel: number; apto: number };
const d2 = (n: number) => String(n).padStart(2, '0');

export function registroWms(galpao: Galpao, e: Endereco) {
  const partes = [d2(e.rua), d2(e.predio), d2(e.nivel), d2(e.apto)];
  return {
    local: '01',
    codigo: `${galpao}${partes.join('')}`,
    descricao: [String(galpao), ...partes].join('.'),
    prioridade: e.nivel === 0 ? '200' : '0',
    deposito: String(galpao),
    rua: partes[0],
    predio: partes[1],
    nivel: partes[2],
    apartamento: partes[3],
  };
}

async function existe(sb: SupabaseClient, descricao: string): Promise<boolean> {
  const j = (await getNexus(sb, 'api/wms/v3/enderecos', { busca: descricao, page: '1', pageSize: '20' }, { modo: 'tela', limiteMs: 30_000 })) as {
    resultado?: { descricao?: string }[];
    data?: { descricao?: string }[];
  } | null;
  const l = j?.resultado ?? j?.data ?? [];
  return l.some((x) => String(x.descricao ?? '').trim() === descricao);
}

/** Cria o endereço no WMS. Devolve 'criado' ou 'ja_existia'. */
export async function criarEnderecoWms(sb: SupabaseClient, galpao: Galpao, e: Endereco): Promise<'criado' | 'ja_existia'> {
  const r = registroWms(galpao, e);
  if (await existe(sb, r.descricao)) return 'ja_existia';
  await enviarNexus(sb, 'api/wms/v3/enderecos', 'POST', r);
  if (!(await existe(sb, r.descricao))) throw new Error(`O WMS aceitou, mas o endereço ${r.descricao} não apareceu no cadastro.`);
  return 'criado';
}
