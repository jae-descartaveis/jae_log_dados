'use client';

import { Calendar, Dashboard as IcoResumo, Delivery, Download, Renew, Reset, Table, UserMultiple } from '@carbon/icons-react';
import { useMemo, useState } from 'react';
import { CHAVE_VISAO, FMT_PERIODO, fmtData, type Visao } from '@/lib/dados/agregacoes';
import type { BaseDados, Entrega } from '@/lib/dados/tipos';
import { AbaDevolucoes, AbaEquipe, AbaPorDia, AbaRegistros, AbaResumo, AbaRotas } from './abas';
import s from './dashboard.module.css';

const ABAS = [
  { id: 'resumo', rotulo: 'Resumo', Icone: IcoResumo },
  { id: 'dia', rotulo: 'Por dia', Icone: Calendar },
  { id: 'rotas', rotulo: 'Rotas', Icone: Delivery },
  { id: 'equipe', rotulo: 'Equipe', Icone: UserMultiple },
  { id: 'devolucoes', rotulo: 'Devoluções', Icone: Renew },
  { id: 'registros', rotulo: 'Registros', Icone: Table },
] as const;
type IdAba = (typeof ABAS)[number]['id'];

const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

export function Dashboard({ base }: { base: BaseDados }) {
  const { entregas, devolucoes } = base;
  const datas = useMemo(() => unicos(entregas.map((e) => e.data)), [entregas]);
  const dataPainel = datas[datas.length - 1] ?? '';

  const [aba, setAba] = useState<IdAba>('resumo');
  const [visao, setVisao] = useState<Visao>('dia');
  const [periodo, setPeriodo] = useState<string>(dataPainel);
  const [rota, setRota] = useState('');
  const [ajudante, setAjudante] = useState('');
  const [recebido, setRecebido] = useState('');
  const [sem, setSem] = useState('');

  const chaveP = CHAVE_VISAO[visao];
  const opcoes = useMemo(
    () => ({
      periodos: unicos([...entregas, ...devolucoes].map((e) => e[chaveP])).reverse(),
      rotas: unicos(entregas.map((e) => e.rota)),
      ajudantes: unicos(entregas.flatMap((e) => [e.ajudante, e.ajudante2])),
      recebidos: unicos(entregas.map((e) => e.recebidoPor)),
    }),
    [entregas, devolucoes, chaveP],
  );

  const fe = useMemo(
    () =>
      entregas.filter(
        (e) =>
          (!periodo || e[chaveP] === periodo) &&
          (!rota || e.rota === rota) &&
          (!ajudante || e.ajudante === ajudante || e.ajudante2 === ajudante) &&
          (!recebido || e.recebidoPor === recebido) &&
          (!sem || e.semaforo === sem),
      ),
    [entregas, periodo, chaveP, rota, ajudante, recebido, sem],
  );
  // Devoluções: só o período filtra. Rota/ajudante da base de devoluções não batem com a
  // base de entregas (ver REGRAS_DE_NEGOCIO §2.2, pendência sobre ROTA).
  const fd = useMemo(() => devolucoes.filter((d) => !periodo || d[chaveP] === periodo), [devolucoes, periodo, chaveP]);

  const trocarVisao = (v: Visao) => {
    setVisao(v);
    const k = CHAVE_VISAO[v];
    const ult = entregas[entregas.length - 1];
    setPeriodo(ult ? ult[k] : '');
  };
  const limpar = () => {
    setPeriodo('');
    setRota('');
    setAjudante('');
    setRecebido('');
    setSem('');
  };

  const fmtP = FMT_PERIODO[visao];
  const rotuloPeriodo = periodo ? fmtP(periodo) : 'Todo o histórico';

  return (
    <>
      <header className={s.topo}>
        <div className={s.marca}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" />
          <div className={s.marcaTitulo}>
            Indicadores de Entregas
            <span className={s.marcaSub}>Data do painel: {fmtData(dataPainel)}</span>
          </div>
        </div>
        <div className={s.topoDir}>
          <span title={`Lido em ${new Date(base.origem.lidoEm).toLocaleString('pt-BR')}`}>Fonte: {base.origem.nome}</span>
          <span className={s.tag}>Modo local</span>
        </div>
      </header>

      <div className={s.avisoModo}>
        Visualização parcial: dados lidos direto da planilha local, sem banco e sem login. {entregas.length} operações ·{' '}
        {devolucoes.length} devoluções · {base.avisos.length} aviso(s) de qualidade do dado.
      </div>

      <div className={s.filtros}>
        <div className={s.campo}>
          <span className="rotulo">Visão</span>
          <div className={s.segmentado} role="group">
            {(['dia', 'semana', 'mes'] as Visao[]).map((v) => (
              <button key={v} aria-pressed={visao === v} onClick={() => trocarVisao(v)}>
                {{ dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[v]}
              </button>
            ))}
          </div>
        </div>
        <Seletor rotulo={{ dia: 'Data', semana: 'Semana', mes: 'Mês' }[visao]} valor={periodo} mudar={setPeriodo} opcoes={opcoes.periodos} formatar={fmtP} todos="Todo o histórico" />
        <span className={s.sep} />
        <Seletor rotulo="Rota" valor={rota} mudar={setRota} opcoes={opcoes.rotas} />
        <Seletor rotulo="Ajudante" valor={ajudante} mudar={setAjudante} opcoes={opcoes.ajudantes} />
        <Seletor rotulo="Recebido por" valor={recebido} mudar={setRecebido} opcoes={opcoes.recebidos} />
        <Seletor rotulo="Semáforo" valor={sem} mudar={setSem} opcoes={['VERDE', 'AMARELO', 'VERMELHO']} manterOrdem />
        <div className={s.acoes}>
          <button className={s.botao} onClick={limpar}>
            <Reset size={16} /> Limpar
          </button>
          <button className={s.botaoPrim} onClick={() => exportarCsv(fe, rotuloPeriodo)}>
            <Download size={16} /> Exportar CSV
          </button>
        </div>
      </div>

      <nav className={s.abas} role="tablist">
        {ABAS.map((a) => (
          <button key={a.id} role="tab" className={s.aba} aria-selected={aba === a.id} onClick={() => setAba(a.id)}>
            <a.Icone size={16} /> {a.rotulo}
          </button>
        ))}
      </nav>

      <main className={s.conteudo}>
        {aba === 'resumo' && <AbaResumo fe={fe} fd={fd} visao={visao} />}
        {aba === 'dia' && <AbaPorDia fe={fe} />}
        {aba === 'rotas' && <AbaRotas fe={fe} />}
        {aba === 'equipe' && <AbaEquipe fe={fe} />}
        {aba === 'devolucoes' && <AbaDevolucoes fd={fd} />}
        {aba === 'registros' && <AbaRegistros fe={fe} avisos={base.avisos} />}
      </main>
    </>
  );
}

function Seletor(props: {
  rotulo: string;
  valor: string;
  mudar: (v: string) => void;
  opcoes: string[];
  formatar?: (v: string) => string;
  todos?: string;
  manterOrdem?: boolean;
}) {
  return (
    <label className={s.campo}>
      <span className="rotulo">{props.rotulo}</span>
      <select value={props.valor} onChange={(e) => props.mudar(e.target.value)}>
        <option value="">{props.todos ?? 'Todos'}</option>
        {props.opcoes.map((o) => (
          <option key={o} value={o}>
            {props.formatar ? props.formatar(o) : o}
          </option>
        ))}
      </select>
    </label>
  );
}

function exportarCsv(linhas: Entrega[], periodo: string) {
  const cab = ['Data', 'ID', 'Veículo', 'Motorista', 'Ajudante', 'Ajudante 2', 'Rota', 'Pedidos', 'Realizadas', 'Cancelamento', 'Reentrega', 'Pendentes', 'Eficiência', 'Semáforo', 'Recebido por', 'Status'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const corpo = linhas.map((e) =>
    [fmtData(e.data), e.idCarga, e.veiculo, e.motorista, e.ajudante, e.ajudante2, e.rota, e.pedidos, e.realizadas, e.cancelamento, e.reentrega, e.pendentes,
      e.eficiencia === null ? '' : (e.eficiencia * 100).toFixed(2).replace('.', ','), e.semaforo ?? '', e.recebidoPor, e.status]
      .map(esc)
      .join(';'),
  );
  const csv = '﻿' + [cab.map(esc).join(';'), ...corpo].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `jae-operacoes-${periodo.replace(/[^\w-]+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
