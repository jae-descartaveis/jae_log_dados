'use client';

import { Close, DocumentPdf, Launch, WarningAlt } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import { FMT_PERIODO } from '@/lib/dados/agregacoes';
import type { Filtros } from '@/lib/dados/filtros';
import type { Devolucao, Entrega } from '@/lib/dados/tipos';
import { baixarPdf, urlPrevia } from '@/lib/relatorios/baixar';
import type { ConfigRelatorio } from '@/lib/relatorios/config';
import { DetalheRota } from './DetalheRota';
import m from './montar.module.css';
import s from './detalhe.module.css';

/** Pop-up com todas as operações de uma rota no período filtrado (e PDF só dela). */
export function PopupRota(props: { rota: string; filtros: Filtros; fe: Entrega[]; devolucoes: Devolucao[]; fechar: () => void }) {
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !gerando && props.fechar();
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, [props, gerando]);

  const periodo = props.filtros.periodo ? FMT_PERIODO[props.filtros.visao](props.filtros.periodo) : 'todo o histórico';
  const cfg: ConfigRelatorio = {
    filtros: props.filtros,
    blocos: [],
    rotasDetalhe: [props.rota],
    titulo: `Rota ${props.rota} · ${periodo}`,
    observacao: '',
    orientacao: 'paisagem',
    tabelasCompletas: true,
  };

  const gerar = async () => {
    setGerando(true);
    setErro(null);
    try {
      await baixarPdf(cfg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao gerar o PDF.');
    } finally {
      setGerando(false);
    }
  };

  return (
    <div className={s.fundo} onMouseDown={(e) => e.target === e.currentTarget && !gerando && props.fechar()}>
      <div className={s.janela} role="dialog" aria-modal="true" aria-labelledby="titulo-rota">
        <header className={s.janelaCab}>
          <h2 id="titulo-rota">
            {props.rota}
            <small>Todas as operações da rota · {periodo}</small>
          </h2>
          <a className={m.botao} href={urlPrevia(cfg)} target="_blank" rel="noopener">
            <Launch size={16} /> Pré-visualizar
          </a>
          <button className={m.botaoPrim} onClick={gerar} disabled={gerando}>
            <DocumentPdf size={16} /> {gerando ? 'Gerando PDF...' : 'PDF desta rota'}
          </button>
          <button className={m.fechar} onClick={props.fechar} aria-label="Fechar" disabled={gerando}>
            <Close size={20} />
          </button>
        </header>
        {erro && (
          <div className={s.erro}>
            <WarningAlt size={16} /> {erro.slice(0, 300)}
          </div>
        )}
        <div className={s.janelaCorpo}>
          <DetalheRota rota={props.rota} fe={props.fe} devolucoes={props.devolucoes} />
        </div>
      </div>
    </div>
  );
}
