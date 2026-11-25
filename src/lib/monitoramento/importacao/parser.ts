import * as XLSX from 'xlsx';
import type { Aviso, Devolucao, Entrega } from '@/lib/monitoramento/dados/tipos';
import { TOLERANCIA_PERCENTUAL } from '@/lib/monitoramento/regras/config';
import { eficiencia, fechamentoConfere, retornos, semaforo } from '@/lib/monitoramento/regras/indicadores';
import * as N from '@/lib/monitoramento/regras/normalizacao';
import { ABAS, COLUNAS_DEVOLUCOES, COLUNAS_ENTREGAS, COLUNAS_MOTIVOS, OBRIGATORIAS } from './layout-planilha';

type Linha = unknown[];
type Mapa<K extends string> = Partial<Record<K, number>>;

/** Semana ISO 8601 (segunda a domingo) no formato AAAA-Www. */
export function semanaIso(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const inicioAno = Date.UTC(d.getUTCFullYear(), 0, 1);
  const semana = Math.ceil(((d.getTime() - inicioAno) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(semana).padStart(2, '0')}`;
}

function acharAba(wb: XLSX.WorkBook, apelidos: readonly string[]): string | undefined {
  const alvo = apelidos.map(N.chave);
  return (
    wb.SheetNames.find((n) => alvo.includes(N.chave(n))) ??
    wb.SheetNames.find((n) => alvo.some((a) => N.chave(n).includes(a)))
  );
}

/**
 * Procura, nas primeiras 30 linhas, a que contém as colunas obrigatórias.
 * Correspondência exata do apelido tem prioridade sobre "começa com",
 * para "AJUDANTE" não capturar "AJUDANTE 2".
 */
function acharCabecalho<K extends string>(
  linhas: Linha[],
  colunas: Record<K, readonly string[]>,
  obrigatorias: readonly string[],
): { indice: number; mapa: Mapa<K> } | null {
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const cab = (linhas[i] ?? []).map(N.chave);
    const mapa: Mapa<K> = {};
    const usadas = new Set<number>();
    for (const campo of Object.keys(colunas) as K[]) {
      const apelidos = colunas[campo].map(N.chave);
      let idx = cab.findIndex((c, j) => !usadas.has(j) && apelidos.includes(c));
      if (idx < 0) idx = cab.findIndex((c, j) => !usadas.has(j) && c !== '' && apelidos.some((a) => c.startsWith(a + ' ')));
      if (idx >= 0) {
        mapa[campo] = idx;
        usadas.add(idx);
      }
    }
    if (obrigatorias.every((c) => mapa[c as K] !== undefined)) return { indice: i, mapa };
  }
  return null;
}

const inteiro = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n) : 0;
};
const decimal = (v: unknown) => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[R$\s]/g, '');
  const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : 0;
};

export interface Motivo {
  codigo: number | null;
  descricao: string;
  setor: string;
}

export interface ResultadoLeitura {
  entregas: Entrega[];
  devolucoes: Devolucao[];
  motivos: Motivo[];
  avisos: Aviso[];
  abasEncontradas: { entregas?: string; devolucoes?: string; motivos?: string; porDia?: string[] };
}

export interface OpcoesLeitura {
  /** Status quando a célula está vazia. Importação: FINALIZADO (dia fechado). Ao vivo: "" (em rota). */
  statusVazio?: string;
  /** Mantém a rota como digitada (sem unificar "APOIO X" em X). Usado só no Ao vivo, que repete a planilha. */
  rotaOriginal?: boolean;
}

export function lerPlanilha(buffer: ArrayBuffer | Uint8Array, opcoes: OpcoesLeitura = {}): ResultadoLeitura {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const avisos: Aviso[] = [];
  const abas = {
    entregas: acharAba(wb, ABAS.entregas),
    devolucoes: acharAba(wb, ABAS.devolucoes),
    motivos: acharAba(wb, ABAS.motivos),
  };
  const linhasDe = (nome?: string): Linha[] =>
    nome ? XLSX.utils.sheet_to_json<Linha>(wb.Sheets[nome], { header: 1, raw: true, defval: '' }) : [];

  // ---------- Catálogo de motivos ----------
  const setorPorMotivo = new Map<string, string>();
  const motivos: Motivo[] = [];
  {
    const linhas = linhasDe(abas.motivos);
    const cab = acharCabecalho(linhas, COLUNAS_MOTIVOS, OBRIGATORIAS.motivos);
    if (cab) {
      const usados = new Set<number>();
      linhas.slice(cab.indice + 1).forEach((l, i) => {
        const motivo = N.texto(l[cab.mapa.motivo!]);
        if (!motivo || setorPorMotivo.has(N.chave(motivo))) return;
        const setor = N.setor(l[cab.mapa.setor!]);
        setorPorMotivo.set(N.chave(motivo), setor);
        let cod = cab.mapa.id !== undefined ? inteiro(l[cab.mapa.id]) : 0;
        // Código repetido é erro de digitação: o segundo recebe o próximo número livre
        // (caso real: 29 duplicado, o segundo é o 30 — REGRAS §8, decisão 8).
        if (cod && usados.has(cod)) {
          const original = cod;
          while (usados.has(cod)) cod++;
          avisos.push({ aba: abas.motivos ?? 'MOTIVOS RETORNOS', linha: cab.indice + 2 + i, tipo: 'duplicada', mensagem: `Código ${original} repetido em "${motivo}"; considerado ${cod}.` });
        }
        if (cod) usados.add(cod);
        motivos.push({ codigo: cod || null, descricao: motivo, setor });
      });
    }
  }

  // ---------- Operações ----------
  // Formato 1: aba BASE_DIARIA (planilha "Dashboard de Entregas JAE"), data em coluna.
  // Formato 2: uma aba por dia com nome "dd-mm-aaaa" (planilha "ENTREGAS - ..."), data no nome da aba.
  const entregas: Entrega[] = [];
  const lerOperacoes = (aba: string, linhas: Linha[], obrigatorias: readonly string[], dataFixa?: string) => {
    const cab = acharCabecalho(linhas, COLUNAS_ENTREGAS, obrigatorias);
    if (!cab) {
      avisos.push({ aba, linha: 0, tipo: 'rejeitada', mensagem: 'Cabeçalho de operações não encontrado; aba ignorada.' });
      return;
    }
    const m = cab.mapa;
    const v = (l: Linha, k: keyof typeof COLUNAS_ENTREGAS) => (m[k] !== undefined ? l[m[k]!] : '');
    let ultimoAno: number | undefined;
    linhas.slice(cab.indice + 1).forEach((l, i) => {
      const nLinha = cab.indice + 2 + i;
      const veiculo = N.texto(v(l, 'veiculo'));
      const idCarga = N.texto(v(l, 'id_carga'));
      const pedidos = inteiro(v(l, 'pedidos'));
      // Linha de operação: tem placa OU ID de carga (com número), e pedidos. Rodapé com totais
      // ("TOTAL", "REALIZADAS", "RETORNOS" na coluna ID) e observações é ignorado.
      if ((!veiculo && !/\d/.test(idCarga)) || veiculo === 'VEICULO' || pedidos === 0) return;
      let iso: string;
      if (dataFixa) iso = dataFixa;
      else {
        const d = N.data(v(l, 'data'), ultimoAno);
        if (!d.iso) {
          avisos.push({ aba, linha: nLinha, tipo: 'rejeitada', mensagem: `Data inválida: "${v(l, 'data')}"` });
          return;
        }
        if (d.corrigida) avisos.push({ aba, linha: nLinha, tipo: 'data_corrigida', mensagem: `Ano corrigido para ${d.iso}` });
        else ultimoAno = Number(d.iso.slice(0, 4));
        iso = d.iso;
      }

      const mot = N.pessoa(v(l, 'motorista'));
      const aj1 = N.pessoa(v(l, 'ajudante'));
      const aj2 = N.pessoa(v(l, 'ajudante2'));
      // PENDENTES é CALCULADO, não lido (decisão de 23/11/2026: a equipe não atualiza a coluna ao longo do
      // dia, e o Ao vivo ficava com zero): pendentes = pedidos − (realizadas + cancelamentos + reentregas).
      // Se a soma passar dos pedidos, fica 0 e o aviso de fechamento abaixo aponta a linha.
      const realizadas = inteiro(v(l, 'realizadas'));
      const cancelamento = inteiro(v(l, 'cancelamento'));
      const reentrega = inteiro(v(l, 'reentrega'));
      const op = {
        pedidos,
        realizadas,
        cancelamento,
        reentrega,
        pendentes: Math.max(0, pedidos - (realizadas + cancelamento + reentrega)),
      };
      const ef = eficiencia(op.realizadas, op.pedidos);
      if (!fechamentoConfere(op)) {
        avisos.push({
          aba, linha: nLinha, tipo: 'fechamento',
          mensagem: `Realizadas + cancel. + reentr. + pendentes (${op.realizadas + op.cancelamento + op.reentrega + op.pendentes}) ≠ pedidos (${op.pedidos})`,
        });
      }
      const pctPlanilha = v(l, 'percentual');
      if (typeof pctPlanilha === 'number' && ef !== null && Math.abs(pctPlanilha - ef) > TOLERANCIA_PERCENTUAL) {
        avisos.push({ aba, linha: nLinha, tipo: 'percentual', mensagem: `"%" da planilha (${(pctPlanilha * 100).toFixed(1)}%) difere do calculado (${(ef * 100).toFixed(1)}%)` });
      }

      entregas.push({
        data: iso,
        semana: semanaIso(iso),
        mes: iso.slice(0, 7),
        idCarga,
        veiculo,
        motorista: mot.nome,
        ajudante: aj1.nome,
        ajudante2: aj2.nome,
        transportadoras: { motorista: mot.transportadora, ajudante: aj1.transportadora, ajudante2: aj2.transportadora },
        rota: opcoes.rotaOriginal ? N.texto(v(l, 'rota')) : N.rota(v(l, 'rota')),
        ...op,
        retornos: retornos(op),
        eficiencia: ef,
        semaforo: semaforo(ef),
        recebidoPor: N.texto(v(l, 'recebido_por')),
        status: N.texto(v(l, 'status')) || (opcoes.statusVazio ?? 'FINALIZADO'),
      });
    });
  };

  const abasPorDia: string[] = [];
  if (abas.entregas) {
    lerOperacoes(abas.entregas, linhasDe(abas.entregas), OBRIGATORIAS.entregas);
  } else {
    for (const nome of wb.SheetNames) {
      const dt = nome.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
      if (!dt) continue; // abas sem ano completo (ex.: "13-11" da escala de 2025) ficam de fora
      abasPorDia.push(nome.trim());
      lerOperacoes(nome.trim(), linhasDe(nome), OBRIGATORIAS.escalaPorDia, `${dt[3]}-${dt[2]}-${dt[1]}`);
    }
  }

  // ---------- Devoluções (BASE DEV-REENT) ----------
  const devolucoes: Devolucao[] = [];
  {
    const aba = abas.devolucoes ?? 'BASE DEV-REENT';
    const linhas = linhasDe(abas.devolucoes);
    const cab = acharCabecalho(linhas, COLUNAS_DEVOLUCOES, OBRIGATORIAS.devolucoes);
    if (cab) {
      const m = cab.mapa;
      const v = (l: Linha, k: keyof typeof COLUNAS_DEVOLUCOES) => (m[k] !== undefined ? l[m[k]!] : '');
      let ultimoAno: number | undefined;
      linhas.slice(cab.indice + 1).forEach((l, i) => {
        const nLinha = cab.indice + 2 + i;
        const nf = N.texto(v(l, 'nf'));
        if (!nf) return;
        const d = N.data(v(l, 'data'), ultimoAno);
        if (!d.iso) {
          avisos.push({ aba, linha: nLinha, tipo: 'rejeitada', mensagem: `Data inválida: "${v(l, 'data')}" (NF ${nf})` });
          return;
        }
        if (d.corrigida) avisos.push({ aba, linha: nLinha, tipo: 'data_corrigida', mensagem: `Ano corrigido para ${d.iso} (NF ${nf})` });
        else ultimoAno = Number(d.iso.slice(0, 4));
        const motivo = N.texto(v(l, 'motivo'));
        const setorCatalogo = setorPorMotivo.get(N.chave(motivo));
        if (motivo && setorPorMotivo.size && !setorCatalogo) {
          avisos.push({ aba, linha: nLinha, tipo: 'motivo_fora_catalogo', mensagem: `Motivo fora do catálogo: "${motivo}"` });
        }
        devolucoes.push({
          data: d.iso,
          semana: semanaIso(d.iso),
          mes: d.iso.slice(0, 7),
          nf,
          valor: decimal(v(l, 'valor_nf')),
          cliente: N.texto(v(l, 'cliente')),
          rota: N.rota(v(l, 'rota')),
          ajudantes: N.texto(v(l, 'ajudantes')),
          motorista: N.texto(v(l, 'motorista')),
          veiculo: N.texto(v(l, 'veiculo')),
          conferente: N.texto(v(l, 'conferente')),
          motivo,
          setor: N.setor(v(l, 'setor')) || setorCatalogo || '',
          rca: N.texto(v(l, 'rca')),
          observacao: String(v(l, 'observacao') ?? '').trim().slice(0, 300),
          tratativa: N.tratativa(v(l, 'tratativa')),
        });
      });
    }
  }

  return { entregas, devolucoes, motivos, avisos, abasEncontradas: { ...abas, porDia: abasPorDia } };
}
