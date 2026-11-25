'use client';

import { Close, DocumentPdf, Launch, WarningAlt } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import { fmtPeriodo } from '@/lib/monitoramento/dados/agregacoes';
import type { Filtros } from '@/lib/monitoramento/dados/filtros';
import type { Devolucao, Entrega, ValeDoPeriodo } from '@/lib/monitoramento/dados/tipos';
import type { SaidaNF } from '@/lib/monitoramento/dados/reentregas';
import { baixarPdf, urlPrevia } from '@/lib/monitoramento/relatorios/baixar';
import type { ConfigRelatorio } from '@/lib/monitoramento/relatorios/config';
import { DetalheOperacoes, type Detalhe } from './DetalheOperacoes';
import m from '@/components/comum/painel.module.css';
import s from './detalhe.module.css';

const NOME_TIPO = { rota: 'Rota', motorista: 'Motorista', ajudante: 'Ajudante' } as const;

/** Pop-up com todas as operações de uma rota, motorista ou ajudante no período filtrado (e PDF só dele). */
export function PopupDetalhe(props: { detalhe: Detalhe; filtros: Filtros; fe: Entrega[]; devolucoes: Devolucao[]; saidas: SaidaNF[]; vales?: ValeDoPeriodo[]; fechar: () => void }) {
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { detalhe } = props;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !gerando && props.fechar();
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, [props, gerando]);

  const periodo = props.filtros.periodo ? fmtPeriodo(props.filtros.visao, props.filtros.periodo) : 'todo o histórico';
  const cfg: ConfigRelatorio = {
    filtros: props.filtros,
    blocos: [],
    detalhes: [detalhe],
    titulo: `${NOME_TIPO[detalhe.tipo]} ${detalhe.nome} · ${periodo}`,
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
      <div className={s.janela} role="dialog" aria-modal="true" aria-labelledby="titulo-detalhe">
        <header className={s.janelaCab}>
          <h2 id="titulo-detalhe">
            {detalhe.nome}
            <small>
              {NOME_TIPO[detalhe.tipo]} · todas as operações · {periodo}
            </small>
          </h2>
          <a className={m.botao} href={urlPrevia(cfg)} target="_blank" rel="noopener">
            <Launch size={16} /> Pré-visualizar
          </a>
          <button className={m.botaoPrim} onClick={gerar} disabled={gerando}>
            <DocumentPdf size={16} /> {gerando ? 'Gerando PDF...' : 'Gerar PDF'}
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
          <DetalheOperacoes detalhe={detalhe} fe={props.fe} devolucoes={props.devolucoes} saidas={props.saidas} vales={props.vales} />
        </div>
      </div>
    </div>
  );
}
