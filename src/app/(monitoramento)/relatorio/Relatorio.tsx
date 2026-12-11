'use client';

import { useEffect } from 'react';
import { ABAS, idsDaAba, LAYOUT, Linhas } from '@/components/monitoramento/dashboard/blocos';
import { DetalheOperacoes } from '@/components/monitoramento/dashboard/DetalheOperacoes';
import type { Aviso, BaseDados, Devolucao, Entrega, MotivoCatalogo } from '@/lib/monitoramento/dados/tipos';
import type { SaidaNF } from '@/lib/monitoramento/dados/reentregas';
import type { ConfigRelatorio } from '@/lib/monitoramento/relatorios/config';
import type { Colaborador } from '@/lib/monitoramento/regras/vinculo';
import s from './relatorio.module.css';

declare global {
  interface Window {
    __relatorioPronto?: boolean;
  }
}

interface Props {
  cfg: ConfigRelatorio;
  fe: Entrega[];
  fd: Devolucao[];
  devolucoesPeriodo: Devolucao[];
  avisos: Aviso[];
  motivos: MotivoCatalogo[];
  colaboradores: Colaborador[];
  devolucoesTodas: Devolucao[];
  saidasNF: SaidaNF[];
  ultimaDataDevolucoes: string;
  financeiro: BaseDados['financeiro'];
  transportadoras: BaseDados['transportadoras'];
  vales: BaseDados['vales'];
  ocorrencias: BaseDados['ocorrencias'];
  filtrosTexto: string[];
  geradoEm: string;
  geradoPor: string;
  limiteLinhas: number | null;
}

export function Relatorio({ cfg, fe, fd, devolucoesPeriodo, devolucoesTodas, saidasNF, ultimaDataDevolucoes, financeiro, transportadoras, vales, ocorrencias, avisos, motivos, colaboradores, filtrosTexto, geradoEm, geradoPor, limiteLinhas }: Props) {
  const incluir = new Set(cfg.blocos);
  const ctx = { fe, fd, visao: cfg.filtros.visao, periodo: cfg.filtros.periodo, motivos, colaboradores, devolucoesTodas, saidasNF, ultimaDataDevolucoes, financeiro, transportadoras, vales, ocorrencias, avisos, impressao: true, limiteLinhas };
  const retrato = cfg.orientacao === 'retrato';

  // Sinaliza ao gerador de PDF que gráficos e fontes terminaram de desenhar.
  useEffect(() => {
    document.body.style.background = '#fff';
    let cancelado = false;
    document.fonts.ready.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!cancelado) window.__relatorioPronto = true;
        }),
      ),
    );
    return () => {
      cancelado = true;
    };
  }, []);

  return (
    <div className={s.folha} data-orientacao={cfg.orientacao} data-relatorio>
      <header className={s.cabecalho}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/logo-provisoria.png" alt="JAE Descartáveis" className={s.logo} />
        <div className={s.cabTexto}>
          <h1 className={s.titulo}>{cfg.titulo || 'Indicadores de Entregas'}</h1>
          <div className={s.filtros}>{filtrosTexto.join(' · ')}</div>
        </div>
        <div className={s.gerado}>
          Gerado em {geradoEm}
          <br />
          por {geradoPor}
        </div>
      </header>

      {cfg.observacao && (
        <section className={s.observacao}>
          <span className="rotulo">Observação</span>
          <p>{cfg.observacao}</p>
        </section>
      )}

      {ABAS.map((aba) => {
        const temBloco = idsDaAba(aba.id).some((id) => incluir.has(id));
        if (!temBloco) return null;
        return (
          <section key={aba.id} className={s.secao}>
            <h2 className={s.secaoTitulo}>{aba.rotulo}</h2>
            <div className={s.blocos}>
              <Linhas linhas={LAYOUT[aba.id]} c={ctx} incluir={incluir} colunas={!retrato} />
            </div>
          </section>
        );
      })}

      {cfg.detalhes.map((dt) => (
        <section key={`${dt.tipo}:${dt.nome}`} className={s.secao}>
          <h2 className={s.secaoTitulo}>
            Detalhe {{ rota: 'da rota', motorista: 'do motorista', ajudante: 'do ajudante' }[dt.tipo]}: {dt.nome}
          </h2>
          <DetalheOperacoes detalhe={dt} fe={fe} devolucoes={devolucoesPeriodo} saidas={saidasNF} vales={vales} impressao />
        </section>
      ))}
    </div>
  );
}
