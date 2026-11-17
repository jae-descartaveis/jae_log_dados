'use client';

import { Calendar, Dashboard as IcoResumo, Delivery, DocumentPdf, Download, Renew, Reset, Table, Ticket, UserMultiple } from '@carbon/icons-react';
import { useMemo, useState } from 'react';
import { Topo } from '@/components/Topo';
import { CHAVE_VISAO, FMT_PERIODO, fmtData, type Visao } from '@/lib/dados/agregacoes';
import { aplicarFiltros, FILTROS_VAZIOS, type Filtros } from '@/lib/dados/filtros';
import type { BaseDados, Entrega } from '@/lib/dados/tipos';
import { rotuloPessoa } from '@/lib/regras/normalizacao';
import type { Usuario } from '@/lib/supabase/servidor';
import { ABAS, LAYOUT, Linhas, type Aba } from './blocos';
import { MontarRelatorio } from './MontarRelatorio';
import type { Detalhe } from './DetalheOperacoes';
import { PopupDetalhe } from './PopupDetalhe';
import { SelecaoMultipla } from './SelecaoMultipla';
import s from './dashboard.module.css';

const ICONE: Record<Aba, typeof IcoResumo> = {
  resumo: IcoResumo,
  dia: Calendar,
  rotas: Delivery,
  equipe: UserMultiple,
  devolucoes: Renew,
  vales: Ticket,
  registros: Table,
};

const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

export function Dashboard({ base, usuario }: { base: BaseDados; usuario: Usuario }) {
  const { entregas, devolucoes } = base;
  const datas = useMemo(() => unicos(entregas.map((e) => e.data)), [entregas]);
  const dataPainel = datas[datas.length - 1] ?? '';

  const [aba, setAba] = useState<Aba>('resumo');
  const [f, setF] = useState<Filtros>({ ...FILTROS_VAZIOS, periodo: dataPainel });
  const [montando, setMontando] = useState(false);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const muda = <K extends keyof Filtros>(campo: K) => (v: Filtros[K]) => setF((x) => ({ ...x, [campo]: v }));

  const chaveP = CHAVE_VISAO[f.visao];
  const opcoes = useMemo(
    () => ({
      periodos: unicos([...entregas, ...devolucoes].map((e) => e[chaveP])).reverse(),
      // Rotas das duas bases (o bairro na base de devoluções é a rota).
      rotas: unicos([...entregas.map((e) => e.rota), ...devolucoes.map((d) => d.rota)]),
      // Nome com a transportadora entre parênteses (REGRAS §8, decisão 4).
      motoristas: unicos(entregas.map((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista))),
      ajudantes: unicos(
        entregas.flatMap((e) => [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)]),
      ),
      recebidos: unicos(entregas.map((e) => e.recebidoPor)),
    }),
    [entregas, devolucoes, chaveP],
  );
  const { fe, fd, fdPeriodo } = useMemo(() => aplicarFiltros(base, f), [base, f]);
  const ctx = useMemo(
    () => ({
      fe,
      fd,
      visao: f.visao,
      periodo: f.periodo,
      motivos: base.motivos,
      colaboradores: base.colaboradores,
      devolucoesTodas: base.devolucoes,
      avisos: base.avisos,
      // Data clicável em "Por dia": aplica o filtro daquele dia e abre o Resumo (os demais filtros continuam).
      abrirDetalhe: (d: Detalhe) => setDetalhe(d),
      irParaDia: (data: string) => {
        setF((x) => ({ ...x, visao: 'dia', periodo: data }));
        setAba('resumo');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    }),
    [fe, fd, f.visao, f.periodo, base.motivos, base.colaboradores, base.devolucoes, base.avisos],
  );

  const trocarVisao = (v: Visao) => {
    const ult = entregas[entregas.length - 1];
    setF((x) => ({ ...x, visao: v, periodo: ult ? ult[CHAVE_VISAO[v]] : '' }));
  };

  const fmtP = FMT_PERIODO[f.visao];
  const rotuloPeriodo = f.periodo ? fmtP(f.periodo) : 'Todo o histórico';
  const imp = base.ultimaImportacao;

  if (!entregas.length && !devolucoes.length) {
    return (
      <>
        <Topo usuario={usuario} ativo="dashboard" />
        <main className={s.conteudo}>
          <div className={s.painel}>
            <h2 className="rotulo" style={{ marginBottom: 8 }}>Nenhum dado no banco</h2>
            <p>Importe a primeira planilha para ver os indicadores.</p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Topo usuario={usuario} ativo="dashboard" dataPainel={dataPainel} />

      {imp && (
        <div className={s.faixaInfo}>
          Última importação: {imp.arquivo} em {new Date(imp.em).toLocaleString('pt-BR')} · Dias com operações no banco:{' '}
          <strong>{datas.length <= 8 ? datas.map(fmtData).join(', ') : `${datas.length} dias, de ${fmtData(datas[0])} a ${fmtData(dataPainel)}`}</strong> ·{' '}
          {entregas.length} operações · {devolucoes.length} devoluções · {base.avisos.length} aviso(s) na última importação
        </div>
      )}

      <div className={s.filtros}>
        <div className={s.campo}>
          <span className="rotulo">Visão</span>
          <div className={s.segmentado} role="group">
            {(['dia', 'semana', 'mes'] as Visao[]).map((v) => (
              <button key={v} aria-pressed={f.visao === v} onClick={() => trocarVisao(v)}>
                {{ dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[v]}
              </button>
            ))}
          </div>
        </div>
        <Seletor rotulo={{ dia: 'Data', semana: 'Semana', mes: 'Mês' }[f.visao]} valor={f.periodo} mudar={muda('periodo')} opcoes={opcoes.periodos} formatar={fmtP} todos="Todo o histórico" />
        <span className={s.sep} />
        <SelecaoMultipla rotulo="Rota" valor={f.rota} mudar={muda('rota')} opcoes={opcoes.rotas} />
        <SelecaoMultipla rotulo="Motorista" valor={f.motorista} mudar={muda('motorista')} opcoes={opcoes.motoristas} />
        <SelecaoMultipla rotulo="Ajudante" valor={f.ajudante} mudar={muda('ajudante')} opcoes={opcoes.ajudantes} />
        <SelecaoMultipla rotulo="Recebido por" valor={f.recebido} mudar={muda('recebido')} opcoes={opcoes.recebidos} />
        <SelecaoMultipla rotulo="Semáforo" valor={f.semaforo} mudar={muda('semaforo')} opcoes={['VERDE', 'AMARELO', 'VERMELHO']} />
        <div className={s.acoes}>
          <button className={s.botao} onClick={() => setF((x) => ({ ...FILTROS_VAZIOS, visao: x.visao }))}>
            <Reset size={16} /> Limpar
          </button>
          <button className={s.botao} onClick={() => exportarCsv(fe, rotuloPeriodo)}>
            <Download size={16} /> CSV
          </button>
          <button className={s.botaoPrim} onClick={() => setMontando(true)}>
            <DocumentPdf size={16} /> Gerar PDF
          </button>
        </div>
      </div>

      <nav className={s.abas} role="tablist">
        {ABAS.map((a) => {
          const Icone = ICONE[a.id];
          return (
            <button key={a.id} role="tab" className={s.aba} aria-selected={aba === a.id} onClick={() => setAba(a.id)}>
              <Icone size={16} /> {a.rotulo}
            </button>
          );
        })}
      </nav>

      <main className={s.conteudo}>
        <Linhas linhas={LAYOUT[aba]} c={ctx} />
      </main>

      {montando && (
        <MontarRelatorio filtros={f} abaAtual={aba} dataPainel={dataPainel} rotas={[...new Set(fe.map((e) => e.rota))].sort()} fechar={() => setMontando(false)} />
      )}
      {detalhe && <PopupDetalhe detalhe={detalhe} filtros={f} fe={fe} devolucoes={fdPeriodo} fechar={() => setDetalhe(null)} />}
    </>
  );
}

function Seletor(props: { rotulo: string; valor: string; mudar: (v: string) => void; opcoes: string[]; formatar?: (v: string) => string; todos?: string }) {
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
