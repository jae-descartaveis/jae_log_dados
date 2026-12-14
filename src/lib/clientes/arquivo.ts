import 'server-only';
import { supabaseServidor } from '@/lib/supabase/servidor';
import type { Etapa } from './tipos';

/** Arquivo do Cadastro de Clientes (0062): leitura pela função cli_arquivo(), que só responde a cadastro e administradores. */

export interface LinhaArquivo {
  id: string;
  numero: number;
  tipo: 'PJ' | 'PF';
  doc: string;
  razao: string;
  fantasia: string;
  cidade: string;
  uf: string;
  etapa: Etapa;
  vendedor: string;
  criadaEm: string;
  concluidaEm: string | null;
  codigoSig: string;
  limiteAprovado: number | null;
  motivoRecusa: string;
  qtdArquivos: number;
  bytes: number;
  arquivosDescartadosEm: string | null;
  arquivosAte: string | null;
  registroAte: string | null;
  guardarMotivo: string;
  guardarPor: string;
  guardarEm: string | null;
}

export interface Descarte {
  em: string;
  oQue: 'arquivos' | 'registro' | 'orfaos';
  numero: number | null;
  etapa: Etapa | null;
  qtdArquivos: number;
  bytes: number;
}

type Linha = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const dataOuNulo = (v: unknown) => (v ? String(v) : null);

export async function carregarArquivo(): Promise<{ linhas: LinhaArquivo[]; descartes: Descarte[] }> {
  const sb = await supabaseServidor();
  const linhas: LinhaArquivo[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.rpc('cli_arquivo').range(de, de + 999);
    if (error) throw new Error(`Não foi possível ler o Arquivo: ${error.message}`);
    const lote = (data ?? []) as Linha[];
    linhas.push(
      ...lote.map((l) => ({
        id: txt(l.id),
        numero: Number(l.numero),
        tipo: l.tipo as 'PJ' | 'PF',
        doc: txt(l.doc),
        razao: txt(l.razao),
        fantasia: txt(l.fantasia),
        cidade: txt(l.cidade),
        uf: txt(l.uf),
        etapa: l.etapa as Etapa,
        vendedor: txt(l.vendedor),
        criadaEm: txt(l.criada_em),
        concluidaEm: dataOuNulo(l.concluida_em),
        codigoSig: txt(l.codigo_sig),
        limiteAprovado: l.limite_aprovado === null || l.limite_aprovado === undefined ? null : Number(l.limite_aprovado),
        motivoRecusa: txt(l.motivo_recusa),
        qtdArquivos: Number(l.qtd_arquivos) || 0,
        bytes: Number(l.bytes) || 0,
        arquivosDescartadosEm: dataOuNulo(l.arquivos_descartados_em),
        arquivosAte: dataOuNulo(l.arquivos_ate),
        registroAte: dataOuNulo(l.registro_ate),
        guardarMotivo: txt(l.guardar_motivo),
        guardarPor: txt(l.guardar_por),
        guardarEm: dataOuNulo(l.guardar_em),
      })),
    );
    if (lote.length < 1000) break;
  }
  const d = await sb.from('cli_descartes').select('em, o_que, numero, etapa, qtd_arquivos, bytes').order('em', { ascending: false }).limit(30);
  const descartes = d.error
    ? []
    : ((d.data ?? []) as Linha[]).map((l) => ({
        em: txt(l.em),
        oQue: l.o_que as Descarte['oQue'],
        numero: l.numero === null ? null : Number(l.numero),
        etapa: (l.etapa as Etapa) ?? null,
        qtdArquivos: Number(l.qtd_arquivos) || 0,
        bytes: Number(l.bytes) || 0,
      }));
  return { linhas, descartes };
}
