import { filaPorResponsavel, indicadores, porVendedor } from '@/lib/clientes/painel';
import { moeda, type Solicitacao } from '@/lib/clientes/tipos';
import { PainelCredito } from './PainelCredito';
import s from './clientes.module.css';

const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** Painel (cadastro e consulta): indicadores da ESPECIFICACAO, item 7, fila por responsável e resultado por vendedor. */
export function PainelClientes({ lista, diasAlerta, agora }: { lista: Solicitacao[]; diasAlerta: number; agora: number }) {
  const k = indicadores(lista, diasAlerta, agora);
  const fila = filaPorResponsavel(lista, diasAlerta, agora);
  const vend = porVendedor(lista, agora);
  const kpis: { rot: string; val: string; ctx: string; atencao?: boolean }[] = [
    { rot: 'Em aberto', val: String(k.emAberto), ctx: 'Recebidas, em análise e aguardando documentos' },
    { rot: 'Paradas', val: String(k.paradas), ctx: `Em aberto sem movimentação há ${diasAlerta} dia${diasAlerta === 1 ? '' : 's'} ou mais`, atencao: k.paradas > 0 },
    { rot: 'Aguardando o vendedor', val: String(k.aguardandoVendedor), ctx: 'O cadastro pediu documentos ou correção' },
    { rot: 'Aprovadas, a lançar no SIG', val: String(k.aLancarSig), ctx: 'Limite definido, cliente ainda fora do SIG', atencao: k.aLancarSig > 0 },
    { rot: 'Decididas em 30 dias', val: String(k.decididas30), ctx: 'Aprovadas e recusadas' },
    { rot: 'Taxa de aprovação', val: k.taxaAprovacao30 === null ? '-' : `${Math.round(k.taxaAprovacao30 * 100)}%`, ctx: 'Entre as decididas em 30 dias' },
    { rot: 'Tempo médio até a decisão', val: k.tempoMedioDecisao === null ? '-' : `${n1(k.tempoMedioDecisao)} dia${n1(k.tempoMedioDecisao) === '1' ? '' : 's'}`, ctx: 'Da abertura à decisão, decididas em 30 dias' },
    { rot: 'Limite aprovado em 30 dias', val: moeda(k.limiteAprovado30), ctx: 'Soma dos limites aprovados' },
  ];
  return (
    <div className={s.pagina}>
      <div>
        <h1 className={s.titulo}>Painel do cadastro de clientes</h1>
        <p className={s.sub}>Situação da fila, cadastro e crédito liberado por dia e por mês, e resultado das análises.</p>
      </div>
      <div className={s.kpis}>
        {kpis.map((x) => (
          <div key={x.rot} className={s.kpi} data-tom={x.atencao ? 'amarelo' : undefined}>
            <div className={s.kpiRotulo}>{x.rot}</div>
            <div className={s.kpiValor} data-tom={x.atencao ? 'amarelo' : undefined}>
              {x.val}
            </div>
            <div className={s.kpiContexto}>{x.ctx}</div>
          </div>
        ))}
      </div>

      <PainelCredito lista={lista} agora={agora} />

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Fila por responsável (em aberto)</h2>
        {fila.length === 0 ? (
          <div className={s.vazio}>Nenhuma solicitação em aberto.</div>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Responsável</th>
                  <th className={s.num}>Recebidas</th>
                  <th className={s.num}>Em análise</th>
                  <th className={s.num}>Aguardando vendedor</th>
                  <th className={s.num}>Paradas</th>
                </tr>
              </thead>
              <tbody>
                {fila.map((l) => (
                  <tr key={l.responsavel}>
                    <td>{l.responsavel}</td>
                    <td className={s.num}>{l.recebidas}</td>
                    <td className={s.num}>{l.emAnalise}</td>
                    <td className={s.num}>{l.aguardando}</td>
                    <td className={`${s.num} ${l.paradas ? s.alerta : ''}`}>{l.paradas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Por vendedor (abertas nos últimos 90 dias)</h2>
        {vend.length === 0 ? (
          <div className={s.vazio}>Nenhuma solicitação nos últimos 90 dias.</div>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Vendedor</th>
                  <th className={s.num}>Solicitações</th>
                  <th className={s.num}>Em aberto</th>
                  <th className={s.num}>Aprovadas</th>
                  <th className={s.num}>Recusadas</th>
                  <th className={s.num}>Limite aprovado</th>
                </tr>
              </thead>
              <tbody>
                {vend.map((l) => (
                  <tr key={l.vendedor}>
                    <td>{l.vendedor}</td>
                    <td className={s.num}>{l.total}</td>
                    <td className={s.num}>{l.emAberto}</td>
                    <td className={s.num}>{l.aprovadas}</td>
                    <td className={s.num}>{l.recusadas}</td>
                    <td className={s.num}>{moeda(l.limiteAprovado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
