'use server';

import { ehGalpao, erroEndereco, normalizarCodigo, type NovaPosicao } from '@/lib/estoque/picking';
import type { PosicaoPortaPalete } from '@/lib/estoque/planilha';
import { importarGalpao } from '@/lib/estoque/pickingBanco';
import { supabaseAdmin, usuarioEstoque } from '@/lib/supabase/servidor';

export type RespostaImportacao = { ok: true; posicoes: number; portaPalete: number | null } | { ok: false; erro: string };

/** Confere de novo, no servidor, as posições lidas no navegador. */
function validar(linhas: unknown): NovaPosicao[] {
  if (!Array.isArray(linhas) || !linhas.length) throw new Error('Nenhuma posição para gravar.');
  if (linhas.length > 5000) throw new Error('Planilha grande demais (mais de 5.000 posições).');
  return linhas.map((l, i) => {
    const x = l as Record<string, unknown>;
    const p: NovaPosicao = { rua: Number(x.rua), predio: Number(x.predio), nivel: Number(x.nivel), apto: Number(x.apto), codigo: null };
    const erro = erroEndereco(p);
    if (erro) throw new Error(`Posição ${i + 1}: ${erro}`);
    if (x.codigo !== null && x.codigo !== undefined && x.codigo !== '') {
      p.codigo = normalizarCodigo(String(x.codigo));
      if (!p.codigo) throw new Error(`Posição ${i + 1}: código inválido.`);
    }
    return p;
  });
}

const numOuNulo = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Confere de novo as posições da aba PORTA PALETE (null = a planilha não tem a aba). */
function validarPortaPalete(linhas: unknown): PosicaoPortaPalete[] | null {
  if (linhas === null || linhas === undefined) return null;
  if (!Array.isArray(linhas)) throw new Error('Porta-palete inválido.');
  if (linhas.length > 20000) throw new Error('Aba PORTA PALETE grande demais.');
  return linhas.map((l, i) => {
    const x = l as Record<string, unknown>;
    const p = { rua: Number(x.rua), predio: Number(x.predio), nivel: Number(x.nivel), apto: Number(x.apto) };
    const erro = erroEndereco(p);
    if (erro) throw new Error(`Porta-palete ${i + 1}: ${erro}`);
    const codigo = x.codigo ? normalizarCodigo(String(x.codigo)) : null;
    if (x.codigo && !codigo) throw new Error(`Porta-palete ${i + 1}: código inválido.`);
    return { ...p, codigo, status: x.status ? String(x.status).slice(0, 30) : null, lastro: numOuNulo(x.lastro), altura: numOuNulo(x.altura), plt: numOuNulo(x.plt) };
  });
}

/** Troca todas as posições do galpão pelas da planilha (só o administrador do Estoque). */
export async function salvarPicking(galpao: unknown, linhas: unknown, arquivo: string, avisos: unknown, portaPalete: unknown = null): Promise<RespostaImportacao> {
  const usuario = await usuarioEstoque();
  if (!usuario || usuario.papel !== 'admin') return { ok: false, erro: 'Só o administrador do Estoque importa a planilha do galpão.' };
  try {
    if (!ehGalpao(galpao)) throw new Error('Galpão inválido.');
    const r = await importarGalpao(supabaseAdmin(), Number(galpao) as 85 | 101 | 661, validar(linhas), {
      arquivo: String(arquivo).slice(0, 200),
      usuario: { id: usuario.id, nome: usuario.nome },
      avisos: Array.isArray(avisos) ? avisos.map(String).slice(0, 500) : [],
      portaPalete: validarPortaPalete(portaPalete),
    });
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Erro ao gravar.' };
  }
}
