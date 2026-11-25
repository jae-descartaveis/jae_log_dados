'use server';

import { revalidatePath } from 'next/cache';
import { TIPOS_CADASTRO } from '@/lib/agendamento/banco';
import type { Agendamento, Cadastros, JanelaRecebimento } from '@/lib/agendamento/tipos';
import { supabaseServidor, usuarioAgendamento } from '@/lib/supabase/servidor';

/**
 * Gravação do Agendamento (tabelas ag_*). O RLS confere o papel (operador/admin grava, leitor não);
 * aqui só há a checagem de sessão para dar uma mensagem clara.
 */

async function podeGravar() {
  const u = await usuarioAgendamento();
  if (!u) throw new Error('Sessão expirada. Entre de novo.');
  if (u.papel === 'leitor') throw new Error('Seu acesso ao Agendamento é só de leitura.');
  return u;
}

/** Cria ou atualiza um agendamento com as notas e o recebimento. Devolve o id gravado. */
export async function salvarAgendamento(a: Agendamento, novo: boolean): Promise<{ id: number } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    const linha = {
      senha: a.senha,
      data_agenda: a.dataAgenda,
      data_contato: a.dataContato,
      fornecedor: a.fornecedor,
      comprador: a.comprador,
      tipo_veiculo: a.tipoVeiculo,
      tipo_carga: a.tipoCarga,
      local: a.local,
      previsao_min: a.previsaoMin,
      solicitante: a.solicitante || 'Vazio',
      estado: a.estado,
      estado_carga: a.estadoCarga,
      reagendamentos: a.reagendamentos,
    };
    let id = a.id;
    if (novo) {
      const { data, error } = await sb.from('ag_agendamentos').insert(linha).select('id').single();
      if (error) throw new Error(error.message);
      id = Number(data.id);
    } else {
      const { error } = await sb.from('ag_agendamentos').update(linha).eq('id', id);
      if (error) throw new Error(error.message);
      const { error: e2 } = await sb.from('ag_notas').delete().eq('agendamento_id', id);
      if (e2) throw new Error(e2.message);
    }
    const { error: e3 } = await sb.from('ag_notas').insert(
      a.notas.map((n, i) => ({
        agendamento_id: id,
        ordem: i,
        ordem_compra: n.ordemCompra,
        nf_numero: n.nfNumero,
        tipo_produto: n.tipoProduto,
        quantidade: n.quantidade,
        peso_kg: n.pesoKg,
        xml: n.xml,
      })),
    );
    if (e3) throw new Error(e3.message);
    if (a.recebimento) {
      const r = a.recebimento;
      const { error } = await sb.from('ag_recebimentos').upsert({
        agendamento_id: id,
        data: r.data,
        tipo_carga: r.tipoCarga,
        local: r.local,
        tipo_recebimento: r.tipoRecebimento,
        conferente: r.conferente,
        hora_entrada: r.horaEntrada,
        hora_inicio_descarga: r.horaInicioDescarga,
        hora_fim_descarga: r.horaFimDescarga,
        nfe_valor_total: r.nfeValorTotal,
      });
      if (error) throw new Error(error.message);
    } else if (!novo) {
      await sb.from('ag_recebimentos').delete().eq('agendamento_id', id);
    }
    // Solicitante novo digitado no formulário entra automaticamente na lista de opções.
    if (a.solicitante) await sb.from('ag_cadastros').upsert({ tipo: 'solicitante', valor: a.solicitante }, { onConflict: 'tipo,valor', ignoreDuplicates: true });
    revalidatePath('/agendamento', 'layout');
    return { id };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao salvar.' };
  }
}

export async function excluirAgendamento(id: number): Promise<{ ok: true } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    const { error } = await sb.from('ag_agendamentos').delete().eq('id', id);
    if (error) throw new Error(error.message);
    revalidatePath('/agendamento', 'layout');
    return { ok: true };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao excluir.' };
  }
}

/** Parâmetros (só admin): janela de recebimento e listas de opção. Itens tirados da lista ficam inativos. */
export async function salvarParametros(janela: JanelaRecebimento, cadastros: Cadastros): Promise<{ ok: true } | { erro: string }> {
  try {
    const u = await podeGravar();
    if (u.papel !== 'admin') throw new Error('Só o administrador do Agendamento altera os parâmetros.');
    const sb = await supabaseServidor();
    const { error } = await sb
      .from('ag_parametros')
      .update({
        horario_inicial: janela.horarioInicial,
        horario_final: janela.horarioFinal,
        almoco_min: janela.almocoMin,
        margem_min: janela.margemSegurancaMin,
        boxes: janela.boxes,
        tempo_box_min: janela.tempoPorBoxMin,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', 1);
    if (error) throw new Error(error.message);
    for (const [campo, tipo] of Object.entries(TIPOS_CADASTRO) as [keyof Cadastros, string][]) {
      const itens = cadastros[campo] ?? [];
      const { data: atuais, error: e1 } = await sb.from('ag_cadastros').select('valor').eq('tipo', tipo);
      if (e1) throw new Error(e1.message);
      if (itens.length) {
        const { error: e2 } = await sb.from('ag_cadastros').upsert(itens.map((valor) => ({ tipo, valor, ativo: true })), { onConflict: 'tipo,valor' });
        if (e2) throw new Error(e2.message);
      }
      const removidos = (atuais ?? []).map((x) => x.valor as string).filter((v) => !itens.includes(v));
      if (removidos.length) {
        const { error: e3 } = await sb.from('ag_cadastros').update({ ativo: false }).eq('tipo', tipo).in('valor', removidos);
        if (e3) throw new Error(e3.message);
      }
    }
    revalidatePath('/agendamento', 'layout');
    return { ok: true };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao salvar os parâmetros.' };
  }
}
