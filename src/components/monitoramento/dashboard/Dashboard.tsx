'use client';

import { Calendar, CurrencyDollar, DeliveryTruck, Dashboard as IcoResumo, Delivery, DocumentPdf, Download, Filter, Renew, Reset, Table, TaskComplete, Ticket, UserMultiple, WarningAlt } from '@carbon/icons-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Topo } from '@/components/comum/Topo';
import { chavesPeriodo, chaveDoPeriodo, FMT_PERIODO, fmtData, fmtPeriodo, juntarPeriodo, type Visao } from '@/lib/monitoramento/dados/agregacoes';
import { SelecaoPeriodo } from '@/components/comum/SelecaoPeriodo';
import { aplicarFiltros, FILTROS_VAZIOS, type Filtros } from '@/lib/monitoramento/dados/filtros';
import type { BaseDados, Entrega } from '@/lib/monitoramento/dados/tipos';
import { rotuloPessoa } from '@/lib/monitoramento/regras/normalizacao';
import type { Usuario } from '@/lib/supabase/servidor';
import { ABAS, LAYOUT, Linhas, type Aba } from './blocos';
import { MontarRelatorio } from './MontarRelatorio';
import type { Detalhe } from './DetalheOperacoes';
import { PopupDetalhe } from './PopupDetalhe';
import { SelecaoMultipla } from './SelecaoMultipla';
import s from './dashboard.module.css';

const ICONE: Record<Aba, typeof IcoResumo> = {
  resumo: IcoResumo,
  alertas: WarningAlt,
  dia: Calendar,
  rotas: Delivery,
  transportadoras: DeliveryTruck,
  eficiencia: TaskComplete,
  equipe: UserMultiple,
  devolucoes: Renew,
  vales: Ticket,
  financeiro: CurrencyDollar,
  registros: Table,
};

const unicos = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/**
 * Visão e período vêm do endereço da página: trocar faz o servidor carregar só aquele período
 * (otimização, item 51). Os outros filtros (rota, motorista...) agem na hora sobre o que já veio.
 */
export function Dashboard({ base, usuario }: { base: BaseDados; usuario: Usuario }) {
  const { entregas, devolucoes } = base;
  const { visao, periodo } = base.periodo;
  const router = useRouter();
  const [carregando, iniciar] = useTransition();

  const diasComOperacao = useMemo(() => base.datas.filter((x) => x.operacoes > 0).map((x) => x.data), [base.datas]);
  const dataPainel = diasComOperacao[diasComOperacao.length - 1] ?? '';

  const [aba, setAba] = useState<Aba>('resumo');
  const [lista, setLista] = useState<Filtros>(FILTROS_VAZIOS);
  const [montando, setMontando] = useState(false);
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  // Celular: os filtros de pessoa/rota ficam recolhidos atrás do botão "Filtros".
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const nFiltros = [lista.rota, lista.motorista, lista.ajudante, lista.recebido, lista.semaforo].filter((x) => x.length).length;
  const f: Filtros = useMemo(() => ({ ...lista, visao, periodo }), [lista, visao, periodo]);
  const muda = <K extends keyof Filtros>(campo: K) => (v: Filtros[K]) => setLista((x) => ({ ...x, [campo]: v }));

  const irPara = (v: Visao, p: string) =>
    iniciar(() => router.push(`/dashboard?visao=${v}&periodo=${encodeURIComponent(p || 'todos')}`, { scroll: false }));

  const opcoes = useMemo(
    () => ({
      // Períodos com dado no banco inteiro (consulta leve), não só no período carregado.
      periodos: unicos(base.datas.map((x) => chaveDoPeriodo(visao, x.data))).reverse(),
      // Rotas das duas bases (o bairro na base de devoluções é a rota).
      rotas: unicos([...entregas.map((e) => e.rota), ...devolucoes.map((d) => d.rota)]),
      // Nome com a transportadora entre parênteses (REGRAS §8, decisão 4).
      motoristas: unicos(entregas.map((e) => rotuloPessoa(e.motorista, e.transportadoras.motorista))),
      ajudantes: unicos(
        entregas.flatMap((e) => [rotuloPessoa(e.ajudante, e.transportadoras.ajudante), rotuloPessoa(e.ajudante2, e.transportadoras.ajudante2)]),
      ),
      recebidos: unicos(entregas.map((e) => e.recebidoPor)),
    }),
    [base.datas, entregas, devolucoes, visao],
  );
  const { fe, fd, fdPeriodo } = useMemo(() => aplicarFiltros(base, f), [base, f]);
  const ctx = useMemo(
    () => ({
      fe,
      fd,
      visao,
      periodo,
      motivos: base.motivos,
      colaboradores: base.colaboradores,
      devolucoesTodas: base.devolucoesCiclo,
      saidasNF: base.saidasNF,
      ultimaDataDevolucoes: base.ultimaDataDevolucoes,
      financeiro: base.financeiro,
      transportadoras: base.transportadoras,
      vales: base.vales,
      ocorrencias: base.ocorrencias,
      avisos: base.avisos,
      filtros: f,
      abrirDetalhe: (d: Detalhe) => setDetalhe(d),
      // Data clicável em "Por dia": abre o Resumo daquele dia (os demais filtros continuam).
      irParaDia: (data: string) => {
        setAba('resumo');
        irPara('dia', data);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fe, fd, visao, periodo, base.motivos, base.colaboradores, base.devolucoesCiclo, base.saidasNF, base.ultimaDataDevolucoes, base.financeiro, base.transportadoras, base.vales, base.ocorrencias, base.avisos, f],
  );

  // Ao trocar a visão, abre o período (dia/semana/mês) do último dia com operação.
  const trocarVisao = (v: Visao) => irPara(v, dataPainel ? chaveDoPeriodo(v, dataPainel) : '');

  const fmtP = FMT_PERIODO[visao];
  const rotuloPeriodo = fmtPeriodo(visao, periodo);
  const imp = base.ultimaImportacao;

  if (!base.datas.length) {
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

      <div className={s.faixaInfo}>
        {carregando ? (
          <strong>Carregando o período...</strong>
        ) : (
          <>
            {imp && <>Última importação: {imp.arquivo} em {new Date(imp.em).toLocaleString('pt-BR')} · </>}
            Dias com operações no banco:{' '}
            <strong>
              {diasComOperacao.length <= 8
                ? diasComOperacao.map(fmtData).join(', ')
                : `${diasComOperacao.length} dias, de ${fmtData(diasComOperacao[0])} a ${fmtData(dataPainel)}`}
            </strong>{' '}
            · Neste período: {entregas.length} operações · {devolucoes.length} devoluções · {base.avisos.length} aviso(s) na última importação
          </>
        )}
      </div>

      <div className={s.filtros}>
        <div className={s.campo}>
          <span className="rotulo">Visão</span>
          <div className={s.segmentado} role="group">
            {(['dia', 'semana', 'mes'] as Visao[]).map((v) => (
              <button key={v} aria-pressed={visao === v} onClick={() => trocarVisao(v)} disabled={carregando}>
                {{ dia: 'Diária', semana: 'Semanal', mes: 'Mensal' }[v]}
              </button>
            ))}
          </div>
        </div>
        <SelecaoPeriodo
          rotulo={{ dia: 'Dias', semana: 'Semanas', mes: 'Meses' }[visao]}
          tipo={visao}
          valor={chavesPeriodo(periodo)}
          aplicar={(l) => irPara(visao, juntarPeriodo(l))}
          opcoes={opcoes.periodos}
          formatar={fmtP}
          resumo={rotuloPeriodo}
          todos="Todo o histórico"
          desabilitado={carregando}
        />
        <span className={s.sep} />
        <button type="button" className={`${s.botao} ${s.botaoFiltros}`} aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(!filtrosAbertos)}>
          <Filter size={16} /> Filtros{nFiltros ? ` (${nFiltros})` : ''}
        </button>
        <div className={s.filtrosExtras} data-aberto={filtrosAbertos}>
          <SelecaoMultipla rotulo="Rota" valor={f.rota} mudar={muda('rota')} opcoes={opcoes.rotas} />
          <SelecaoMultipla rotulo="Motorista" valor={f.motorista} mudar={muda('motorista')} opcoes={opcoes.motoristas} />
          <SelecaoMultipla rotulo="Ajudante" valor={f.ajudante} mudar={muda('ajudante')} opcoes={opcoes.ajudantes} />
          <SelecaoMultipla rotulo="Recebido por" valor={f.recebido} mudar={muda('recebido')} opcoes={opcoes.recebidos} />
          <SelecaoMultipla rotulo="Semáforo" valor={f.semaforo} mudar={muda('semaforo')} opcoes={['VERDE', 'AMARELO', 'VERMELHO']} />
        </div>
        <div className={s.acoes}>
          <button className={s.botao} onClick={() => setLista(FILTROS_VAZIOS)}>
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

      <main className={s.conteudo} style={carregando ? { opacity: 0.5, pointerEvents: 'none' } : undefined} aria-busy={carregando}>
        <Linhas linhas={LAYOUT[aba]} c={ctx} />
      </main>

      {montando && (
        <MontarRelatorio filtros={f} abaAtual={aba} dataPainel={dataPainel} rotas={[...new Set(fe.map((e) => e.rota))].sort()} fechar={() => setMontando(false)} />
      )}
      {detalhe && <PopupDetalhe detalhe={detalhe} filtros={f} fe={fe} devolucoes={fdPeriodo} saidas={base.saidasNF} vales={base.vales} fechar={() => setDetalhe(null)} />}
    </>
  );
}


function exportarCsv(linhas: Entrega[], periodo: string) {
  const cab = ['Data', 'ID', 'Veículo', 'Motorista', 'Ajudante', 'Ajudante 2', 'Rota', 'Pedidos', 'Realizadas', 'Cancelamento', 'Reentrega', 'Pendentes', 'Pontualidade & Entrega', 'Semáforo', 'Recebido por', 'Status'];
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
