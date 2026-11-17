'use client';

import { ArrowDown, ArrowUp, CheckmarkFilled, ChevronDown, ChevronUp, Information, WarningAlt } from '@carbon/icons-react';
import { useState } from 'react';
import type { Semaforo } from '@/lib/regras/indicadores';
import { fmtNum } from '@/lib/dados/agregacoes';
import s from './dashboard.module.css';

export const COR_SEMAFORO: Record<Semaforo, { cor: string; bg: string }> = {
  VERDE: { cor: 'var(--verde)', bg: 'var(--verde-bg)' },
  AMARELO: { cor: 'var(--amarelo)', bg: 'var(--amarelo-bg)' },
  VERMELHO: { cor: 'var(--vermelho)', bg: 'var(--vermelho-bg)' },
};

export function Kpis({ children }: { children: React.ReactNode }) {
  return <div className={s.kpis}>{children}</div>;
}

export function Kpi(props: { rotulo: string; valor: React.ReactNode; contexto?: React.ReactNode; semaforo?: Semaforo | null; menor?: boolean }) {
  const faixa = props.semaforo ? COR_SEMAFORO[props.semaforo].cor : undefined;
  return (
    <div className={s.kpi} style={faixa ? { borderTopColor: faixa } : undefined}>
      <div className="rotulo">{props.rotulo}</div>
      <div className={`${s.kpiValor} ${props.menor ? s.kpiValorMenor : ''}`} title={typeof props.valor === 'string' ? props.valor : undefined}>
        {props.valor}
      </div>
      {props.contexto && <div className={s.kpiCtx}>{props.contexto}</div>}
    </div>
  );
}

export function Painel(props: { titulo: string; sub?: React.ReactNode; acao?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={s.painel}>
      <div className={s.painelCab}>
        <div>
          <h2 className="rotulo">{props.titulo}</h2>
          {props.sub && <div className={s.painelSub}>{props.sub}</div>}
        </div>
        {props.acao}
      </div>
      {props.children}
    </section>
  );
}

export function Sinal({ semaforo }: { semaforo: Semaforo | null }) {
  if (!semaforo) return <span>—</span>;
  return (
    <span className={s.sinal} style={{ color: COR_SEMAFORO[semaforo].cor }}>
      {semaforo}
    </span>
  );
}

/** Barras horizontais simples (ranking). Cor padrão: teal-700. */
/**
 * Ranking em barras com ordenação (crescente/decrescente) e lista expansível.
 * Mostra `inicial` itens; "Ver todos" expande. No PDF (impressao) mostra todos.
 */
export function Ranking(props: {
  titulo: string;
  sub?: React.ReactNode;
  dados: [string, number][];
  formatar?: (n: number) => string;
  cor?: (v: number) => string;
  min?: number;
  max?: number;
  ordemPadrao?: 'asc' | 'desc';
  inicial?: number;
  rotuloLargo?: boolean;
  impressao?: boolean;
}) {
  const [ordem, setOrdem] = useState(props.ordemPadrao ?? 'desc');
  const [aberto, setAberto] = useState(false);
  const inicial = props.inicial ?? 12;
  const ordenados = [...props.dados].sort((a, b) => (ordem === 'asc' ? a[1] - b[1] : b[1] - a[1]) || a[0].localeCompare(b[0], 'pt-BR'));
  const visiveis = props.impressao || aberto ? ordenados : ordenados.slice(0, inicial);
  const max = props.max ?? Math.max(...props.dados.map((d) => d[1]), 1);
  return (
    <Painel
      titulo={props.titulo}
      sub={props.sub}
      acao={
        !props.impressao && (
          <div className={s.ordem} role="group" aria-label="Ordenar">
            <button aria-pressed={ordem === 'desc'} onClick={() => setOrdem('desc')} title="Do maior para o menor">
              <ArrowDown size={16} /> Maior
            </button>
            <button aria-pressed={ordem === 'asc'} onClick={() => setOrdem('asc')} title="Do menor para o maior">
              <ArrowUp size={16} /> Menor
            </button>
          </div>
        )
      }
    >
      <Barras dados={visiveis} formatar={props.formatar} cor={props.cor} min={props.min} max={max} rotuloLargo={props.rotuloLargo} />
      {!props.impressao && ordenados.length > inicial && (
        <button className={s.expandir} onClick={() => setAberto(!aberto)}>
          {aberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {aberto ? 'Recolher' : `Ver todos (${ordenados.length})`}
        </button>
      )}
    </Painel>
  );
}

/** `min` define onde a barra começa (ex.: 80 para eficiência, deixando visíveis diferenças de poucos pontos). */
export function Barras(props: { dados: [string, number][]; formatar?: (n: number) => string; cor?: (v: number) => string; max?: number; min?: number; rotuloLargo?: boolean }) {
  if (!props.dados.length) return <div className={s.vazio}>Sem dados no filtro atual.</div>;
  const min = props.min ?? 0;
  const max = (props.max ?? Math.max(...props.dados.map((d) => d[1]), 1)) - min;
  const f = props.formatar ?? fmtNum;
  return (
    <div>
      {props.dados.map(([rotulo, v]) => (
        <div className={`${s.barra} ${props.rotuloLargo ? s.barraLarga : ''}`} key={rotulo}>
          <span className={s.barraRotulo} title={rotulo}>{rotulo}</span>
          <span className={s.barraTrilho}>
            <span className={s.barraPreench} style={{ display: 'block', width: `${Math.min(100, Math.max(0, ((v - min) / (max || 1)) * 100))}%`, background: props.cor?.(v) ?? 'var(--teal-700)' }} />
          </span>
          <span className={s.barraValor}>{f(v)}</span>
        </div>
      ))}
    </div>
  );
}

export type TipoAlerta = 'erro' | 'aviso' | 'ok' | 'info';
const ALERTA: Record<TipoAlerta, { cor: string; bg: string; Icone: typeof WarningAlt }> = {
  erro: { cor: 'var(--vermelho)', bg: 'var(--vermelho-bg)', Icone: WarningAlt },
  aviso: { cor: 'var(--amarelo)', bg: 'var(--amarelo-bg)', Icone: WarningAlt },
  ok: { cor: 'var(--verde)', bg: 'var(--verde-bg)', Icone: CheckmarkFilled },
  info: { cor: 'var(--teal-700)', bg: 'var(--teal-50)', Icone: Information },
};

export function Alerta({ tipo, children }: { tipo: TipoAlerta; children: React.ReactNode }) {
  const a = ALERTA[tipo];
  return (
    <div className={s.alerta} style={{ borderLeftColor: a.cor, background: a.bg }}>
      <a.Icone size={16} style={{ color: a.cor, flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </div>
  );
}
