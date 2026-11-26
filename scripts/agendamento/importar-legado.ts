/**
 * Importa o histórico do sistema antigo de agendamento (RM Business Solutions, arquivo SQLite) para as
 * tabelas ag_* (migração 0019). Roda uma vez; pode repetir sem duplicar (chave = índice do sistema antigo).
 *
 *   npx tsx --env-file=.env.local scripts/agendamento/importar-legado.ts [caminho.sqlite] [--previa]
 *
 * Decisões de 25/11/2026:
 *  - agendamentos sem data agendada (342, dez/2024–jan/2025) ficam de fora;
 *  - valor da nota, pallets e placa não são trazidos;
 *  - "solicita" (texto livre) vira uma das opções: Whatsapp, Whatsapp Fornecedor, Whatsapp JAE,
 *    Whatsapp Transportadora, Fora de Agendamento, Coleta, nome de comprador ou Vazio. O texto original fica guardado;
 *  - cada linha do sistema antigo é um agendamento com uma nota (lá não havia várias notas por carro);
 *  - sem baixa com data anterior à importação (908): a carga chegou, a baixa é que não foi lançada pelos
 *    usuários da época. Entram como RECEBIDOS, sem dados de chegada e fora dos indicadores;
 *  - senhas e e-mails de fornecedores e a tabela de usuários do sistema antigo NÃO são lidos.
 */
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const previa = args.includes('--previa');
const arquivo = args.find((a) => !a.startsWith('--')) ?? 'AgendamentoRM.sqlite';
const db = new DatabaseSync(arquivo, { readOnly: true });
const q = <T>(sql: string) => db.prepare(sql).all() as T[];

// ---------- conversões
const iso = (d: string | null) => {
  const m = String(d ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
/**
 * Números do sistema antigo vêm em dois formatos: "4.212,62" (brasileiro) e "2159.9899999999998" (ponto decimal,
 * 197 recebimentos). Com vírgula = brasileiro; só com um ponto e casas ≠ 3 = ponto decimal; "1.500" = milhar.
 */
const num = (t: string | null) => {
  const s = String(t ?? '').trim();
  if (!s) return null;
  const pontoDecimal = !s.includes(',') && /^-?\d+\.\d+$/.test(s) && s.split('.')[1].length !== 3;
  const v = pontoDecimal ? Number(s) : Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
};
const hora = (t: string | null) => {
  const m = String(t ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
};
/**
 * Previsão de tempo: "00:30" (hh:mm) é duração. Valores como "07:30:00" e "15:00:00" (1.183 linhas de 2024–2025)
 * coincidem com horários do dia (abertura/fechamento), não com duração: ficam sem previsão.
 */
const previsao = (t: string | null) => {
  const s = String(t ?? '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})(:\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = h * 60 + Number(m[2]);
  if (m[3] && h >= 5) return null;
  return min > 0 && min <= 8 * 60 ? min : null;
};
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ---------- cadastros do sistema antigo
const nomes = (tabela: string) => new Map(q<{ Indice: number; Descricao: string }>(`select Indice, Descricao from ${tabela}`).map((x) => [Number(x.Indice), String(x.Descricao ?? '').trim()]));
const tipoVeiculo = nomes('TipoVeiculo');
const tipoProduto = nomes('TipoProduto');
const tipoCarga = nomes('TipoCarga');
const local = nomes('LocalRecebimento');
const tipoRecebimento = nomes('TipoRecebimento');
const conferente = nomes('Conferente');
const comprador = nomes('Comprador');
const fornecedor = new Map(q<{ Indice: number; Descricao: string }>('select Indice, Descricao from Fornecedor').map((x) => [Number(x.Indice), String(x.Descricao ?? '').trim()]));
const compradores = [...new Set(comprador.values())].filter(Boolean);

function solicitante(original: string): string {
  const s = sem(original);
  if (!s) return 'Vazio';
  // "fora agend" e variações com erro de digitação (foar, fota, fra...), "sem agend" e "encaixe".
  if (s.includes('fora') || s.includes('agend') || s.includes('encaixe')) return 'Fora de Agendamento';
  if (s === 'emal' || s === 'email') return 'Vazio';
  if (s.includes('coleta')) return 'Coleta';
  if (s.includes('tran')) return 'Whatsapp Transportadora';
  if (s.includes('forn')) return 'Whatsapp Fornecedor';
  if (s.includes('jae')) return 'Whatsapp JAE';
  // whatsapp e erros de digitação comuns (whtasapp, wharsapp, wpp, zap).
  if (/(zap|wpp|^wh|wats|whats)/.test(s)) return 'Whatsapp';
  const c = compradores.find((n) => sem(n) === s || s.startsWith(sem(n)) || sem(n).startsWith(s));
  if (c) return c;
  // Uma palavra só, com letras: nome de pessoa (ex.: quem pediu). Entra como nome, padronizado.
  if (/^[a-z]{3,}$/.test(s) && s !== 'email') return s[0].toUpperCase() + s.slice(1);
  return 'Vazio';
}

// ---------- agendamentos
interface LinhaAntiga {
  indice: number;
  indice_tipo_veiculo: number;
  indice_fornecedor: number;
  indice_comprador: number;
  indice_tipo_produto: number;
  indice_tipo_carga: number;
  indice_local_recebimento: number;
  senha: number | string;
  data_agenda: string;
  data_contato: string;
  quantidade: string;
  peso: string;
  previsao_tempo: string;
  xml: number;
  ordem_compra: string;
  nfs_numero: string;
  estado_carga: string;
  solicita: string;
}
const antigos = q<LinhaAntiga>(
  'select indice, indice_tipo_veiculo, indice_fornecedor, indice_comprador, indice_tipo_produto, indice_tipo_carga, indice_local_recebimento, senha, data_agenda, data_contato, quantidade, peso, previsao_tempo, xml, ordem_compra, nfs_numero, estado_carga, solicita from agendamento order by indice',
);

// Recebimento: o mais recente de cada agendamento (30 agendamentos têm mais de um no sistema antigo).
interface RecAntigo {
  Indice: number;
  Indice_Agendamento: number;
  Indice_Tipo_Carga: number;
  Indice_Local_Recebimento: number;
  Indice_Tipo_Recebimento: number;
  Indice_Conferente: number;
  Data_Recebimento: string;
  NFE_Valor_Total: string;
  NFE_Hora_Entrada: string;
  Hora_Inicio_Descarga: string;
  Hora_Final_Descarga: string;
}
const recs = new Map<number, RecAntigo>();
for (const r of q<RecAntigo>('select Indice, Indice_Agendamento, Indice_Tipo_Carga, Indice_Local_Recebimento, Indice_Tipo_Recebimento, Indice_Conferente, Data_Recebimento, NFE_Valor_Total, NFE_Hora_Entrada, Hora_Inicio_Descarga, Hora_Final_Descarga from Recebimento order by Indice')) {
  recs.set(Number(r.Indice_Agendamento), r);
}

// Nomes com erro de digitação (Zenida, Zemilda, Weslwy...): aproxima do nome frequente mais parecido (até 2 letras de diferença).
const distancia = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const BASE = new Set(['Whatsapp', 'Whatsapp Fornecedor', 'Whatsapp JAE', 'Whatsapp Transportadora', 'Fora de Agendamento', 'Coleta', 'Vazio']);
const freqNomes = new Map<string, number>();
for (const a of antigos) {
  const n = solicitante(String(a.solicita ?? ''));
  if (!BASE.has(n)) freqNomes.set(n, (freqNomes.get(n) ?? 0) + 1);
}
const nomesFortes = [...new Set([...compradores, ...[...freqNomes].filter(([, n]) => n >= 10).map(([k]) => k)])];
const corrigirNome = (n: string) => {
  if (BASE.has(n) || nomesFortes.includes(n)) return n;
  const perto = nomesFortes.find((f) => distancia(sem(f), sem(n)) <= 2);
  return perto ?? n;
};

const fora: { indice: number; motivo: string }[] = [];
// Data de corte: o dia da importação (25/11/2026). O que estava sem baixa antes disso foi recebido sem lançamento.
const DATA_IMPORTACAO = '2026-11-25';
const MOTIVO_SEM_BAIXA = 'Baixa não lançada no sistema antigo; carga considerada recebida (importação de 25/11/2026)';
// Erro de digitação no sistema antigo: agendamento 396 com ano 2024 (recebido em 08/01/2025).
const CORRECOES_DATA: Record<number, string> = { 396: '2025-01-08' };
const contagemSolic = new Map<string, number>();
const agendamentos = antigos.flatMap((a) => {
  const dataAgenda = CORRECOES_DATA[Number(a.indice)] ?? iso(a.data_agenda);
  if (!dataAgenda) {
    fora.push({ indice: a.indice, motivo: 'sem data agendada' });
    return [];
  }
  const rec = recs.get(Number(a.indice));
  const recebido = !!rec || a.estado_carga === 'Recebimento Realizado';
  // Sem baixa antes da importação: recebido sem lançamento, fora dos indicadores (decisão de 25/11/2026).
  const semBaixa = !recebido && dataAgenda < DATA_IMPORTACAO;
  const original = String(a.solicita ?? '').trim();
  const sol = corrigirNome(solicitante(original));
  contagemSolic.set(sol, (contagemSolic.get(sol) ?? 0) + 1);
  return [
    {
      ag: {
        legado_indice: Number(a.indice),
        senha: String(a.senha ?? '').trim() || '00000',
        data_agenda: dataAgenda,
        data_contato: CORRECOES_DATA[Number(a.indice)] ?? iso(a.data_contato) ?? dataAgenda,
        fornecedor: fornecedor.get(Number(a.indice_fornecedor)) || '(não informado)',
        comprador: comprador.get(Number(a.indice_comprador)) ?? '',
        tipo_veiculo: tipoVeiculo.get(Number(a.indice_tipo_veiculo)) ?? '',
        tipo_carga: tipoCarga.get(Number(a.indice_tipo_carga)) ?? '',
        local: local.get(Number(a.indice_local_recebimento)) ?? '',
        previsao_min: previsao(a.previsao_tempo),
        solicitante: sol,
        solicita_original: original || null,
        estado: recebido || semBaixa ? 'recebido' : 'agendado',
        estado_carga: recebido || semBaixa ? 'recebida' : 'aguardando',
        fora_indicadores: semBaixa,
        motivo_cancelamento: semBaixa ? MOTIVO_SEM_BAIXA : null,
      },
      nota: {
        ordem: 0,
        ordem_compra: String(a.ordem_compra ?? '').trim(),
        nf_numero: String(a.nfs_numero ?? '').trim() || null,
        tipo_produto: tipoProduto.get(Number(a.indice_tipo_produto)) ?? '',
        quantidade: num(a.quantidade) ?? 0,
        peso_kg: num(a.peso) ?? 0,
        xml: Number(a.xml) === 1,
      },
      rec: rec
        ? {
            data: iso(rec.Data_Recebimento) ?? dataAgenda,
            tipo_carga: tipoCarga.get(Number(rec.Indice_Tipo_Carga)) ?? '',
            local: local.get(Number(rec.Indice_Local_Recebimento)) ?? '',
            tipo_recebimento: tipoRecebimento.get(Number(rec.Indice_Tipo_Recebimento)) ?? '',
            conferente: conferente.get(Number(rec.Indice_Conferente)) ?? '',
            // Horários antigos nos campos novos (migração 0021): entrada da NF-e = chegada, início da descarga =
            // entrada para descarga, fim da descarga = saída. O sistema antigo não tinha contagem.
            hora_chegada: hora(rec.NFE_Hora_Entrada),
            hora_entrada_descarga: hora(rec.Hora_Inicio_Descarga),
            hora_saida: hora(rec.Hora_Final_Descarga),
            nfe_valor_total: num(rec.NFE_Valor_Total),
            legado_indice: Number(rec.Indice),
          }
        : null,
    },
  ];
});

const SOLICITANTES_BASE = ['Whatsapp', 'Whatsapp Fornecedor', 'Whatsapp JAE', 'Whatsapp Transportadora', 'Fora de Agendamento', 'Coleta', 'Vazio'];
const cadastros: { tipo: string; valor: string }[] = [];
const add = (tipo: string, valores: Iterable<string>) => {
  for (const v of new Set([...valores].map((x) => x.trim()).filter(Boolean))) cadastros.push({ tipo, valor: v });
};
add('tipo_veiculo', tipoVeiculo.values());
add('tipo_produto', tipoProduto.values());
add('tipo_carga', tipoCarga.values());
add('local', local.values());
add('comprador', compradores);
add('conferente', conferente.values());
add('tipo_recebimento', tipoRecebimento.values());
add('fornecedor', fornecedor.values());
add('solicitante', [...SOLICITANTES_BASE, ...compradores, ...agendamentos.map((x) => x.ag.solicitante)]);

// ---------- relatório
const datas = agendamentos.map((x) => x.ag.data_agenda).sort();
const comRec = agendamentos.filter((x) => x.rec).length;
console.log(`Arquivo: ${arquivo}`);
console.log(`Agendamentos no arquivo: ${antigos.length} · a importar: ${agendamentos.length} (${datas[0]} a ${datas[datas.length - 1]}) · fora: ${fora.length}`);
console.log(`  recebidos: ${agendamentos.filter((x) => x.ag.estado === 'recebido').length} (com dados de recebimento: ${comRec}) · aguardando: ${agendamentos.filter((x) => x.ag.estado === 'agendado').length}`);
console.log(`  agendados depois de hoje: ${agendamentos.filter((x) => x.ag.data_agenda > new Date().toISOString().slice(0, 10)).length}`);
console.log(`  com previsão de tempo: ${agendamentos.filter((x) => x.ag.previsao_min !== null).length}`);
console.log('  quem solicitou:', [...contagemSolic].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(' · '));
const vazios = new Map<string, number>();
for (const x of agendamentos) if (x.ag.solicitante === 'Vazio' && x.ag.solicita_original) vazios.set(x.ag.solicita_original, (vazios.get(x.ag.solicita_original) ?? 0) + 1);
console.log('  textos que viraram "Vazio":', [...vazios].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `"${k}" (${n})`).join(', ') || 'nenhum');
console.log(`Cadastros: ${cadastros.length} itens · recebimentos sem agendamento no arquivo: ${[...recs.keys()].filter((k) => !antigos.some((a) => Number(a.indice) === k)).length}`);

if (previa) {
  console.log('\nPRÉVIA: nada foi gravado.');
  process.exit(0);
}

// ---------- gravação
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const falhar = (onde: string, e: { message: string } | null) => {
  if (e) throw new Error(`${onde}: ${e.message}`);
};

async function main() {
  for (let i = 0; i < cadastros.length; i += 500) {
    const { error } = await sb.from('ag_cadastros').upsert(cadastros.slice(i, i + 500), { onConflict: 'tipo,valor', ignoreDuplicates: true });
    falhar('cadastros', error);
  }
  // Janela do sistema antigo: 07:00–15:00, 3 boxes (almoço, margem e tempo por box estavam vazios: ficam os padrões).
  falhar('parametros', (await sb.from('ag_parametros').update({ horario_inicial: '07:00', horario_final: '15:00', boxes: 3 }).eq('id', 1)).error);

  let feitos = 0;
  for (let i = 0; i < agendamentos.length; i += 500) {
    const lote = agendamentos.slice(i, i + 500);
    const { data, error } = await sb.from('ag_agendamentos').upsert(lote.map((x) => x.ag), { onConflict: 'legado_indice' }).select('id, legado_indice');
    falhar('agendamentos', error);
    const idDe = new Map((data ?? []).map((x) => [Number(x.legado_indice), Number(x.id)]));
    const ids = [...idDe.values()];
    falhar('limpar notas', (await sb.from('ag_notas').delete().in('agendamento_id', ids)).error);
    falhar('notas', (await sb.from('ag_notas').insert(lote.map((x) => ({ ...x.nota, agendamento_id: idDe.get(x.ag.legado_indice)! })))).error);
    const recLote = lote.filter((x) => x.rec).map((x) => ({ ...x.rec!, agendamento_id: idDe.get(x.ag.legado_indice)! }));
    if (recLote.length) falhar('recebimentos', (await sb.from('ag_recebimentos').upsert(recLote, { onConflict: 'agendamento_id' })).error);
    feitos += lote.length;
    console.log(`  ${feitos} de ${agendamentos.length}`);
  }
  console.log('Importação concluída.');
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
