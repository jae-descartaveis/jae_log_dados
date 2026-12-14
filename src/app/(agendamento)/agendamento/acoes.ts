'use server';

import { revalidatePath } from 'next/cache';
import { TIPOS_CADASTRO } from '@/lib/agendamento/banco';
import { limparObrigatorios } from '@/lib/agendamento/obrigatorios';
import { estadoCargaDe, hojeSP, opcoesDigitadas } from '@/lib/agendamento/regras';
import { normalizarNF } from '@/lib/agendamento/wms';
import type { Agendamento, Cadastros, CampoCadastro, Conferente, JanelaRecebimento, StatusEquipe } from '@/lib/agendamento/tipos';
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

const CAMPOS_HORA = { horaChegada: 'hora_chegada', horaEntradaDescarga: 'hora_entrada_descarga', horaSaida: 'hora_saida' } as const;

/**
 * Grava UM horário do recebimento direto no banco (27/11/2026: os horários da tabela do Recebimento se
 * perdiam porque cada um regravava o agendamento inteiro a partir da cópia da tela, que podia estar
 * desatualizada). Só a coluna mudada é escrita; cria o recebimento se ainda não existir.
 * Devolve o recebimento como ficou no banco (com os horários que outras pessoas já lançaram).
 */
export async function salvarHorario(
  agendamentoId: number,
  campo: keyof typeof CAMPOS_HORA,
  valor: string,
): Promise<{ ok: true; horas: Record<'horaChegada' | 'horaEntradaDescarga' | 'horaInicioContagem' | 'horaFimContagem' | 'horaSaida', string>; existia: boolean } | { erro: string }> {
  try {
    await podeGravar();
    const coluna = CAMPOS_HORA[campo];
    if (!coluna) throw new Error('Horário inválido.');
    const v = valor.trim();
    if (v && !/^\d{2}:\d{2}$/.test(v)) throw new Error('Use o formato HH:MM.');
    const sb = await supabaseServidor();
    const { data: atual } = await sb.from('ag_recebimentos').select('agendamento_id').eq('agendamento_id', agendamentoId).maybeSingle();
    if (atual) {
      const { error } = await sb.from('ag_recebimentos').update({ [coluna]: v }).eq('agendamento_id', agendamentoId);
      if (error) throw new Error(error.message);
    } else {
      const { data: ag, error: e1 } = await sb.from('ag_agendamentos').select('data_agenda, tipo_carga, local').eq('id', agendamentoId).single();
      if (e1) throw new Error(e1.message);
      const { error } = await sb.from('ag_recebimentos').insert({ agendamento_id: agendamentoId, data: ag.data_agenda, tipo_carga: ag.tipo_carga, local: ag.local, [coluna]: v });
      if (error) throw new Error(error.message);
    }
    const { data: r, error: e2 } = await sb.from('ag_recebimentos').select('hora_chegada, hora_entrada_descarga, hora_inicio_contagem, hora_fim_contagem, hora_saida').eq('agendamento_id', agendamentoId).single();
    if (e2) throw new Error(e2.message);
    // Situação da carga gravada no banco acompanha o horário (mesma regra de estadoCargaDe).
    const { data: ag } = await sb.from('ag_agendamentos').select('estado, data_agenda').eq('id', agendamentoId).single();
    if (ag) {
      const horas = { horaChegada: r.hora_chegada, horaEntradaDescarga: r.hora_entrada_descarga, horaInicioContagem: r.hora_inicio_contagem, horaFimContagem: r.hora_fim_contagem, horaSaida: r.hora_saida };
      const estado_carga = estadoCargaDe({ estado: ag.estado, dataAgenda: ag.data_agenda, recebimento: horas } as unknown as Agendamento);
      await sb.from('ag_agendamentos').update({ estado_carga }).eq('id', agendamentoId);
    }
    return {
      ok: true,
      existia: Boolean(atual),
      horas: { horaChegada: r.hora_chegada, horaEntradaDescarga: r.hora_entrada_descarga, horaInicioContagem: r.hora_inicio_contagem, horaFimContagem: r.hora_fim_contagem, horaSaida: r.hora_saida },
    };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao gravar o horário.' };
  }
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
      estado_carga: estadoCargaDe(a),
      motivo_cancelamento: a.motivoCancelamento ?? null,
      reagendamentos: a.reagendamentos,
    };
    // Contagem de cada NF vem só do WMS (26/11/2026): guarda o que já está no banco, pela NF, para regravar
    // igual depois de recriar as notas (a cópia da tela pode estar desatualizada).
    const wmsPorNF = new Map<string, { hora_inicio_contagem: string; hora_fim_contagem: string; wms_em: string | null; wms_andamento_em: string | null; hora_fim_wms: string }>();
    // Baixa por nota (valor da NF-e, conferente): quem salva sem esses campos (formulário do agendamento) não os apaga.
    const baixaPorNF = new Map<string, { valor_nfe: number | null; conferente: string }>();
    const baixaPorOrdem = new Map<number, { valor_nfe: number | null; conferente: string }>();
    let idsNotasAntigas: number[] = [];
    if (!novo) {
      const { data: atuais } = await sb.from('ag_notas').select('id, ordem, nf_numero, hora_inicio_contagem, hora_fim_contagem, wms_em, wms_andamento_em, hora_fim_wms, valor_nfe, conferente').eq('agendamento_id', a.id);
      idsNotasAntigas = (atuais ?? []).map((n) => Number(n.id));
      for (const n of atuais ?? []) {
        const b = { valor_nfe: n.valor_nfe === null ? null : Number(n.valor_nfe), conferente: n.conferente ?? '' };
        baixaPorOrdem.set(Number(n.ordem), b);
        if (normalizarNF(n.nf_numero)) baixaPorNF.set(normalizarNF(n.nf_numero), b);
      }
      for (const n of atuais ?? []) if (n.wms_em) wmsPorNF.set(normalizarNF(n.nf_numero), { hora_inicio_contagem: n.hora_inicio_contagem, hora_fim_contagem: n.hora_fim_contagem, wms_em: n.wms_em, wms_andamento_em: n.wms_andamento_em, hora_fim_wms: n.hora_fim_wms });
    }
    // Como está no banco agora: para não apagar horários lançados por outra pessoa (a cópia da tela pode estar
    // desatualizada) e para registrar a troca de data feita direto no formulário como reagendamento (27/11/2026).
    let horasBanco: { hora_chegada: string; hora_entrada_descarga: string; hora_saida: string } | null = null;
    if (!novo) {
      const [{ data: atualAg }, { data: atualRec }] = await Promise.all([
        sb.from('ag_agendamentos').select('data_agenda, reagendamentos').eq('id', a.id).maybeSingle(),
        sb.from('ag_recebimentos').select('hora_chegada, hora_entrada_descarga, hora_saida').eq('agendamento_id', a.id).maybeSingle(),
      ]);
      horasBanco = atualRec;
      // Data mudada no formulário, saindo de um dia que já chegou (hoje ou antes): a carga não veio naquele dia.
      const antiga = atualAg?.data_agenda as string | undefined;
      const historico = (linha.reagendamentos ?? []) as string[];
      if (antiga && antiga !== a.dataAgenda && antiga <= hojeSP() && !historico.includes(antiga)) linha.reagendamentos = [...historico, antiga];
    }
    // Todo agendamento tem pelo menos uma nota. Cópia da tela sem notas (ex.: lida no instante em que o agendamento
    // acabava de ser criado, antes das notas) NUNCA apaga as notas do banco (30/11/2026, Unilider 90164 perdeu as 2 NFs).
    const trocarNotas = a.notas.length > 0;
    if (novo && !trocarNotas) throw new Error('Informe pelo menos uma nota.');
    let id = a.id;
    if (novo) {
      const { data, error } = await sb.from('ag_agendamentos').insert(linha).select('id').single();
      if (error) throw new Error(error.message);
      id = Number(data.id);
    } else {
      const { error } = await sb.from('ag_agendamentos').update(linha).eq('id', id);
      if (error) throw new Error(error.message);
    }
    // Grava as notas novas ANTES de apagar as antigas: se a gravação falhar, as antigas continuam lá.
    const { error: e3 } = !trocarNotas ? { error: null } : await sb.from('ag_notas').insert(
      a.notas.map((n, i) => ({
        agendamento_id: id,
        ordem: i,
        ordem_compra: n.ordemCompra,
        nf_numero: n.nfNumero,
        tipo_produto: n.tipoProduto,
        quantidade: n.quantidade,
        peso_kg: n.pesoKg,
        xml: n.xml,
        previsao_min: n.previsaoMin ?? null,
        valor_nfe: n.valorNfe !== undefined ? n.valorNfe : (baixaPorNF.get(normalizarNF(n.nfNumero)) ?? baixaPorOrdem.get(i))?.valor_nfe ?? null,
        conferente: n.conferente !== undefined ? n.conferente : (baixaPorNF.get(normalizarNF(n.nfNumero)) ?? baixaPorOrdem.get(i))?.conferente ?? '',
        // Sempre com todos os campos (03/12/2026): numa gravação em lote, campo ausente em uma linha vira null nas
        // outras (não usa o padrão do banco) e quebrava ao misturar nota já contada no WMS com nota nova/trocada.
        ...(wmsPorNF.get(normalizarNF(n.nfNumero)) ?? { hora_inicio_contagem: '', hora_fim_contagem: '', wms_em: null, wms_andamento_em: null, hora_fim_wms: '' }),
      })),
    );
    if (e3) throw new Error(e3.message);
    if (trocarNotas && idsNotasAntigas.length) {
      const { error: e2 } = await sb.from('ag_notas').delete().in('id', idsNotasAntigas);
      if (e2) throw new Error(e2.message);
    }
    if (a.recebimento) {
      const r = a.recebimento;
      // Sem hora_inicio_contagem / hora_fim_contagem: esses dois vêm só do WMS (sincronização), nunca da tela.
      const { error } = await sb.from('ag_recebimentos').upsert({
        agendamento_id: id,
        data: r.data,
        tipo_carga: r.tipoCarga,
        local: r.local,
        tipo_recebimento: r.tipoRecebimento,
        conferente: r.conferente,
        // Vazio na cópia da tela não apaga horário que já está no banco (apagar um horário é pela tabela, salvarHorario).
        hora_chegada: r.horaChegada || horasBanco?.hora_chegada || '',
        hora_entrada_descarga: r.horaEntradaDescarga || horasBanco?.hora_entrada_descarga || '',
        hora_saida: r.horaSaida || horasBanco?.hora_saida || '',
        baixa_em: r.baixaEm,
        nfe_valor_total: r.nfeValorTotal,
      });
      if (error) throw new Error(error.message);
    } else if (!novo) {
      await sb.from('ag_recebimentos').delete().eq('agendamento_id', id);
    }
    // Valor novo digitado no formulário (fornecedor, comprador, portão, veículo, carga, produto, solicitante)
    // entra sozinho nos Parâmetros (26/11/2026). Um valor que tinha sido tirado da lista volta a aparecer.
    const digitados = opcoesDigitadas(a);
    const { data: existentes } = digitados.length
      ? await sb.from('ag_cadastros').select('tipo,valor').eq('ativo', true).in('valor', digitados.map(([, v]) => v))
      : { data: [] };
    const ja = new Set((existentes ?? []).map((x) => `${x.tipo}|${x.valor}`));
    const novos = digitados.filter(([campo, valor]) => !ja.has(`${TIPOS_CADASTRO[campo]}|${valor}`));
    if (novos.length) {
      const { error: e4 } = await sb.from('ag_cadastros').upsert(novos.map(([campo, valor]) => ({ tipo: TIPOS_CADASTRO[campo], valor, ativo: true })), { onConflict: 'tipo,valor' });
      if (e4) throw new Error(e4.message);
    }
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

/** Parâmetros (administrador e operador, desde 08/12/2026; leitor não grava): janela de recebimento e listas de opção. Itens tirados da lista ficam inativos. */
export async function salvarParametros(janela: JanelaRecebimento, cadastros: Cadastros, conferentes: Conferente[]): Promise<{ ok: true } | { erro: string }> {
  try {
    await podeGravar();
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
        campos_obrigatorios: limparObrigatorios(janela.obrigatorios),
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', 1);
    if (error) throw new Error(error.message);
    for (const [campo, tipo] of Object.entries(TIPOS_CADASTRO) as [CampoCadastro, string][]) {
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
    // Conferentes (tabela própria, migrações 0024 e 0026): nome, usuário no WMS, equipe padrão e almoço. Tirados da lista ficam inativos.
    const ativos = conferentes.filter((c) => c.nome.trim());
    const hhmm = (v: string) => (/^\d{2}:\d{2}$/.test(v.trim()) ? v.trim() : '');
    for (const c of ativos) {
      const [ini, fim] = [hhmm(c.almocoInicio), hhmm(c.almocoFim)];
      if ((ini || fim) && !(ini && fim && ini < fim)) throw new Error(`Almoço de ${c.nome}: informe início e fim, com o início antes do fim.`);
    }
    if (ativos.length) {
      const { error: e4 } = await sb.from('ag_conferentes').upsert(
        ativos.map((c) => ({ nome: c.nome.trim(), usuario_wms: c.usuarioWms.trim().toLowerCase(), ativo: true, padrao: c.padrao, almoco_inicio: hhmm(c.almocoInicio), almoco_fim: hhmm(c.almocoFim) })),
        { onConflict: 'nome' },
      );
      if (e4) throw new Error(e4.message);
    }
    const { data: todos } = await sb.from('ag_conferentes').select('nome').eq('ativo', true);
    const saem = (todos ?? []).map((x) => x.nome as string).filter((n) => !ativos.some((c) => c.nome.trim() === n));
    if (saem.length) {
      const { error: e5 } = await sb.from('ag_conferentes').update({ ativo: false }).in('nome', saem);
      if (e5) throw new Error(e5.message);
    }
    revalidatePath('/agendamento', 'layout');
    return { ok: true };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao salvar os parâmetros.' };
  }
}

/**
 * Extra na equipe de hoje (26/11/2026): adicionar cria a linha do dia (livre); retirar apaga a linha.
 * Só para quem não é da equipe padrão (o padrão aparece sempre).
 */
export async function equipeExtra(conferente: string, adicionar: boolean): Promise<{ ok: true } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    const dia = hojeSP();
    if (adicionar) {
      const { error } = await sb.from('ag_equipe_dia').upsert({ dia, conferente, status: 'livre', agendamento_id: null, fornecedor: '', nf: '', origem: 'manual', atualizado_em: new Date().toISOString() });
      if (error) throw new Error(error.message);
    } else {
      const { data: c } = await sb.from('ag_conferentes').select('padrao').eq('nome', conferente).maybeSingle();
      if (c?.padrao !== false) throw new Error(`${conferente} é da equipe padrão. Para tirar, desmarque em Parâmetros → Conferentes.`);
      const { error } = await sb.from('ag_equipe_dia').delete().eq('dia', dia).eq('conferente', conferente);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao salvar a equipe.' };
  }
}

/**
 * Equipe de hoje (Recebimento → Equipe): muda à mão a situação de um conferente.
 * conferindo exige o agendamento (recebimento) em que ele foi alocado; livre/ocupado/faltou limpam a alocação.
 */
export async function salvarEquipe(conferente: string, status: StatusEquipe, agendamentoId: number | null = null): Promise<{ ok: true } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    let fornecedor = '';
    let nf = '';
    if (status === 'conferindo') {
      if (!agendamentoId) throw new Error('Escolha o recebimento em que ele vai conferir.');
      const { data, error } = await sb.from('ag_agendamentos').select('fornecedor, ag_notas(nf_numero, ordem)').eq('id', agendamentoId).single();
      if (error) throw new Error(error.message);
      fornecedor = data.fornecedor as string;
      const notas = ((data.ag_notas ?? []) as { nf_numero: string | null; ordem: number }[]).sort((a, b) => a.ordem - b.ordem);
      nf = notas.map((n) => n.nf_numero).filter(Boolean).join(', ');
    }
    const { error } = await sb.from('ag_equipe_dia').upsert({
      dia: hojeSP(),
      conferente,
      status,
      agendamento_id: status === 'conferindo' ? agendamentoId : null,
      fornecedor,
      nf,
      origem: 'manual',
      atualizado_em: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao salvar a equipe.' };
  }
}

/** Previsão de um grupo de notas: a soma, se todas têm tempo; senão null. */
const somaPrevisao = (l: { previsao_min: number | null }[]) => (l.length && l.every((n) => n.previsao_min !== null) ? l.reduce((t, n) => t + Number(n.previsao_min), 0) : null);

/**
 * Separar notas (03/12/2026, Treinier: duas NFs do mesmo agendamento vieram em caminhões diferentes). As notas
 * escolhidas (posição na lista do agendamento) vão para uma parte nova: mesmo fornecedor, senha e dia, como
 * Agendado, com horários e baixa próprios. A contagem do WMS vai junto com a nota. Com tempo em todas as notas,
 * a previsão é dividida pela soma de cada parte. Opcional: quem não separa continua com tudo junto.
 */
export async function separarNotas(agendamentoId: number, posicoes: number[]): Promise<{ id: number } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    const { data: ag, error: e1 } = await sb.from('ag_agendamentos').select('*').eq('id', agendamentoId).single();
    if (e1) throw new Error(e1.message);
    if (ag.estado === 'cancelado') throw new Error('Agendamento cancelado não é separado.');
    const { data: notas, error: e2 } = await sb.from('ag_notas').select('id, ordem, previsao_min').eq('agendamento_id', agendamentoId).order('ordem').order('id');
    if (e2) throw new Error(e2.message);
    const escolhidas = (notas ?? []).filter((_, i) => posicoes.includes(i));
    const ficam = (notas ?? []).filter((_, i) => !posicoes.includes(i));
    if (!escolhidas.length) throw new Error('Marque pelo menos uma nota para separar.');
    if (!ficam.length) throw new Error('Deixe pelo menos uma nota nesta parte.');
    const comTempo = (notas ?? []).every((n) => n.previsao_min !== null);
    const { data: nova, error: e3 } = await sb
      .from('ag_agendamentos')
      .insert({
        senha: ag.senha,
        data_agenda: ag.data_agenda,
        data_contato: ag.data_contato,
        fornecedor: ag.fornecedor,
        comprador: ag.comprador,
        tipo_veiculo: ag.tipo_veiculo,
        tipo_carga: ag.tipo_carga,
        local: ag.local,
        previsao_min: comTempo ? somaPrevisao(escolhidas) : null,
        solicitante: ag.solicitante,
        solicita_original: ag.solicita_original,
        estado: 'agendado',
        estado_carga: 'aguardando',
        fora_indicadores: ag.fora_indicadores,
        parte_de: ag.parte_de ?? ag.id,
      })
      .select('id')
      .single();
    if (e3) throw new Error(e3.message);
    const { error: e4 } = await sb.from('ag_notas').update({ agendamento_id: nova.id }).in('id', escolhidas.map((n) => n.id));
    if (e4) throw new Error(e4.message);
    if (comTempo) await sb.from('ag_agendamentos').update({ previsao_min: somaPrevisao(ficam) }).eq('id', agendamentoId);
    revalidatePath('/agendamento', 'layout');
    return { id: Number(nova.id) };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao separar as notas.' };
  }
}

/**
 * Juntar de novo (03/12/2026): devolve as notas de uma parte ao agendamento original e apaga a parte (com os
 * horários e a baixa dela). Para desfazer uma separação feita por engano.
 */
export async function juntarParte(parteId: number): Promise<{ id: number } | { erro: string }> {
  try {
    await podeGravar();
    const sb = await supabaseServidor();
    const { data: parte, error: e1 } = await sb.from('ag_agendamentos').select('id, parte_de').eq('id', parteId).single();
    if (e1) throw new Error(e1.message);
    if (!parte.parte_de) throw new Error('Este agendamento não é uma parte separada.');
    const raiz = Number(parte.parte_de);
    const [{ data: daRaiz, error: e2 }, { data: daParte, error: e3 }] = await Promise.all([
      sb.from('ag_notas').select('ordem').eq('agendamento_id', raiz).order('ordem', { ascending: false }).limit(1),
      sb.from('ag_notas').select('id').eq('agendamento_id', parteId).order('ordem').order('id'),
    ]);
    if (e2) throw new Error(e2.message);
    if (e3) throw new Error(e3.message);
    const base = (daRaiz?.[0]?.ordem ?? -1) + 1;
    for (const [i, n] of (daParte ?? []).entries()) {
      const { error } = await sb.from('ag_notas').update({ agendamento_id: raiz, ordem: base + i }).eq('id', n.id);
      if (error) throw new Error(error.message);
    }
    const { error: e4 } = await sb.from('ag_agendamentos').delete().eq('id', parteId);
    if (e4) throw new Error(e4.message);
    const { data: todas } = await sb.from('ag_notas').select('previsao_min').eq('agendamento_id', raiz);
    const soma = somaPrevisao(todas ?? []);
    if (soma !== null) await sb.from('ag_agendamentos').update({ previsao_min: soma }).eq('id', raiz);
    revalidatePath('/agendamento', 'layout');
    return { id: raiz };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : 'Erro ao juntar as notas.' };
  }
}
