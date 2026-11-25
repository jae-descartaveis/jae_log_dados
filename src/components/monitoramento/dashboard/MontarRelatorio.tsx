'use client';

import { Close, DocumentPdf, Launch, WarningAlt } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import { fmtPeriodo } from '@/lib/monitoramento/dados/agregacoes';
import { descreverFiltros, type Filtros } from '@/lib/monitoramento/dados/filtros';
import { baixarPdf, urlPrevia } from '@/lib/monitoramento/relatorios/baixar';
import { LIMITE_LINHAS_PADRAO, type ConfigRelatorio } from '@/lib/monitoramento/relatorios/config';
import { SelecaoMultipla } from './SelecaoMultipla';
import { ABAS, BLOCOS, idsDaAba, type Aba } from './blocos';
import s from '@/components/comum/painel.module.css';

interface Props {
  filtros: Filtros;
  abaAtual: Aba;
  dataPainel: string;
  /** Rotas do filtro atual, para escolher quais terão o detalhe completo no PDF. */
  rotas: string[];
  fechar: () => void;
}

/** Painel "Montar relatório" (docs/monitoramento/RELATORIOS_PDF.md §2). */
export function MontarRelatorio({ filtros, abaAtual, rotas, fechar }: Props) {
  const periodo = filtros.periodo ? fmtPeriodo(filtros.visao, filtros.periodo) : 'todo o histórico';
  const [titulo, setTitulo] = useState(`Indicadores de Entregas · ${periodo}`);
  const [observacao, setObservacao] = useState('');
  const [orientacao, setOrientacao] = useState<'paisagem' | 'retrato'>('paisagem');
  const [completas, setCompletas] = useState(false);
  // Padrão: blocos da aba que está aberta.
  const [blocos, setBlocos] = useState<Set<string>>(() => new Set(idsDaAba(abaAtual)));
  const [rotasDetalhe, setRotasDetalhe] = useState<string[]>([]);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !gerando && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, gerando]);

  const alternar = (id: string) =>
    setBlocos((b) => {
      const n = new Set(b);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alternarAba = (aba: Aba, marcar: boolean) =>
    setBlocos((b) => {
      const n = new Set(b);
      idsDaAba(aba).forEach((id) => (marcar ? n.add(id) : n.delete(id)));
      return n;
    });

  // Mantém a ordem do catálogo, independente da ordem de clique.
  const ordem = ABAS.flatMap((a) => idsDaAba(a.id));
  const cfg: ConfigRelatorio = {
    filtros,
    blocos: ordem.filter((id) => blocos.has(id)),
    detalhes: rotasDetalhe.map((nome) => ({ tipo: 'rota' as const, nome })),
    titulo,
    observacao,
    orientacao,
    tabelasCompletas: completas,
  };
  const vazio = cfg.blocos.length === 0 && rotasDetalhe.length === 0;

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
    <div className={s.fundo} onMouseDown={(e) => e.target === e.currentTarget && !gerando && fechar()}>
      <aside className={s.painel} role="dialog" aria-modal="true" aria-labelledby="titulo-montar">
        <header className={s.cab}>
          <h2 id="titulo-montar">Montar relatório PDF</h2>
          <button className={s.fechar} onClick={fechar} aria-label="Fechar" disabled={gerando}>
            <Close size={20} />
          </button>
        </header>

        <div className={s.corpo}>
          <section>
            <h3 className="rotulo">Filtros aplicados</h3>
            <p className={s.filtros}>{descreverFiltros(filtros).join(' · ')}</p>
            <p className={s.dica}>Para mudar, feche este painel e ajuste os filtros do dashboard.</p>
          </section>

          <section className={s.campos}>
            <label>
              <span className="rotulo">Título</span>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
            </label>
            <label>
              <span className="rotulo">Observação (opcional)</span>
              <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} maxLength={1000} placeholder="Aparece no topo do relatório" />
            </label>
            <div className={s.linha}>
              <div>
                <span className="rotulo">Orientação</span>
                <div className={s.segmentado}>
                  {(['paisagem', 'retrato'] as const).map((o) => (
                    <button key={o} type="button" aria-pressed={orientacao === o} onClick={() => setOrientacao(o)}>
                      {o === 'paisagem' ? 'Paisagem' : 'Retrato'}
                    </button>
                  ))}
                </div>
              </div>
              <label className={s.check}>
                <input type="checkbox" checked={completas} onChange={(e) => setCompletas(e.target.checked)} />
                Tabelas completas
                <span className={s.dica}>Sem marcar: até {LIMITE_LINHAS_PADRAO} linhas por tabela</span>
              </label>
            </div>
          </section>

          <section>
            <h3 className="rotulo">Detalhe de rotas ({rotasDetalhe.length})</h3>
            <p className={s.dica} style={{ margin: '4px 0 8px' }}>
              Inclui, no fim do PDF, todas as operações de cada rota escolhida (o mesmo conteúdo do pop-up da aba Rotas).
            </p>
            <SelecaoMultipla rotulo="Rotas" opcoes={rotas} valor={rotasDetalhe} mudar={setRotasDetalhe} />
          </section>

          <section>
            <h3 className="rotulo">Blocos do relatório ({cfg.blocos.length})</h3>
            {ABAS.map((a) => {
              const ids = idsDaAba(a.id);
              const marcados = ids.filter((id) => blocos.has(id)).length;
              return (
                <fieldset key={a.id} className={s.grupo}>
                  <legend>
                    <label className={s.check}>
                      <input
                        type="checkbox"
                        checked={marcados === ids.length}
                        ref={(el) => {
                          if (el) el.indeterminate = marcados > 0 && marcados < ids.length;
                        }}
                        onChange={(e) => alternarAba(a.id, e.target.checked)}
                      />
                      <strong>{a.rotulo}</strong>
                      {a.id === abaAtual && <span className={s.atual}>aba atual</span>}
                    </label>
                  </legend>
                  {ids.map((id) => (
                    <label key={id} className={s.check}>
                      <input type="checkbox" checked={blocos.has(id)} onChange={() => alternar(id)} />
                      {BLOCOS[id].rotulo}
                    </label>
                  ))}
                </fieldset>
              );
            })}
          </section>
        </div>

        <footer className={s.rodape}>
          {erro && (
            <div className={s.erro}>
              <WarningAlt size={16} /> {erro.slice(0, 300)}
            </div>
          )}
          <div className={s.botoes}>
            <a
              className={s.botao}
              href={vazio ? undefined : urlPrevia(cfg)}
              target="_blank"
              rel="noopener"
              aria-disabled={vazio}
            >
              <Launch size={16} /> Pré-visualizar
            </a>
            <button className={s.botaoPrim} onClick={gerar} disabled={vazio || gerando}>
              <DocumentPdf size={16} /> {gerando ? 'Gerando PDF...' : 'Gerar PDF'}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}
