'use client';

import { useEffect } from 'react';
import { ABAS, LAYOUT, Linhas } from '@/components/dashboard/blocos';
import { DetalheRota } from '@/components/dashboard/DetalheRota';
import type { Aviso, Devolucao, Entrega, MotivoCatalogo } from '@/lib/dados/tipos';
import type { ConfigRelatorio } from '@/lib/relatorios/config';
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
  filtrosTexto: string[];
  geradoEm: string;
  geradoPor: string;
  limiteLinhas: number | null;
}

export function Relatorio({ cfg, fe, fd, devolucoesPeriodo, avisos, motivos, filtrosTexto, geradoEm, geradoPor, limiteLinhas }: Props) {
  const incluir = new Set(cfg.blocos);
  const ctx = { fe, fd, visao: cfg.filtros.visao, periodo: cfg.filtros.periodo, motivos, avisos, impressao: true, limiteLinhas };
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
    <div className={s.folha} data-orientacao={cfg.orientacao}>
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
        const temBloco = LAYOUT[aba.id].some((linha) => linha.some((id) => incluir.has(id)));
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

      {cfg.rotasDetalhe.map((rota) => (
        <section key={rota} className={s.secao}>
          <h2 className={s.secaoTitulo}>Detalhe da rota: {rota}</h2>
          <DetalheRota rota={rota} fe={fe} devolucoes={devolucoesPeriodo} impressao />
        </section>
      ))}
    </div>
  );
}
