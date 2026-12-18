'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { DadosRegra, Resposta } from '@/app/(clientes)/clientes/acoes';
import { mudarModo, salvarFuncionamento, salvarRegra } from '@/app/(clientes)/clientes/agente/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { Comparacao, Comparativo, ConfigAdmin, Memoria, UsuarioCadastro } from '@/lib/clientes/credito/painel';
import { FATORES, NOME_EFEITO, NOME_FATOR, NOME_FONTE, NOME_OPERADOR, NOME_RECOMENDACAO, type Efeito, type Operador, type Regra } from '@/lib/clientes/credito/tipos';
import { MODOS_COBRANCA, PRAZOS_PAGAMENTO, rotuloOpcao } from '@/lib/clientes/opcoesSig';
import { moeda } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Aba Agente (18/12/2026), só administrador do portal: modo (piloto, automático, desligado), comparativo do agente
 * com as analistas, funcionamento (faixa de limite, confiança, consultas, Ficha do SIG, quem assina) e regras.
 */

const OPERADORES = Object.keys(NOME_OPERADOR) as Operador[];
const EFEITOS = Object.keys(NOME_EFEITO) as Efeito[];
const FONTES = ['receita', 'sintegra', 'serasa', 'sig'] as const;
const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`);
const data = (iso: string) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-');
const META_CONCORDANCIA = 0.85;

type Executar = (f: () => Promise<Resposta>) => Promise<boolean>;

export function PainelAdminAgente({
  regras,
  cfg,
  usuarios,
  comparativo,
  memoria,
  fontesConfiguradas,
  serasaAmbiente,
}: {
  regras: Regra[];
  cfg: ConfigAdmin;
  usuarios: UsuarioCadastro[];
  comparativo: Comparativo;
  memoria: Memoria;
  fontesConfiguradas: Record<string, boolean>;
  serasaAmbiente: string;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const executar: Executar = async (f) => {
    setOcupado(true);
    setMsg(null);
    try {
      const r = await chamarAcao(f);
      setMsg(r.ok ? { ok: true, texto: r.mensagem ?? 'Salvo.' } : { ok: false, texto: r.erro });
      if (r.ok) iniciar(() => router.refresh());
      return r.ok;
    } catch (e) {
      setMsg({ ok: false, texto: e instanceof Error ? e.message : 'Erro inesperado.' });
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <h2 className={s.titulo} style={{ marginTop: 8 }}>Agente de crédito</h2>
      {msg && <div className={msg.ok ? s.ok : s.erro}>{msg.texto}</div>}
      <Modo cfg={cfg} comparativo={comparativo} ocupado={ocupado} executar={executar} />
      <Comparacoes c={comparativo} />
      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Memória do agente</h2>
        <p style={{ margin: 0 }}>
          {memoria.clientes} clientes do SIG como referência (até o código {memoria.ultimoCodigo}, última importação em {data(memoria.ultimaImportacao)}).{' '}
          {memoria.comPagamento
            ? `${memoria.comPagamento} já têm histórico de pagamento; ${memoria.atrasaram} atrasaram mais de 15 dias.`
            : 'O histórico de pagamento começa a entrar 35 dias depois de cada cadastro.'}
        </p>
        <p className={s.sub} style={{ margin: '6px 0 0' }}>Atualizada todo dia de madrugada: clientes novos do SIG e como os antigos estão pagando.</p>
      </section>
      <Config cfg={cfg} usuarios={usuarios} fontesConfiguradas={fontesConfiguradas} serasaAmbiente={serasaAmbiente} ocupado={ocupado} executar={executar} />
      <Regras regras={regras} ocupado={ocupado} executar={executar} />
    </>
  );
}

function Modo({ cfg, comparativo: c, ocupado, executar }: { cfg: ConfigAdmin; comparativo: Comparativo; ocupado: boolean; executar: Executar }) {
  const inicio = cfg.pilotoInicio ? new Date(cfg.pilotoInicio).getTime() : null;
  const dia = inicio ? Math.floor((Date.now() - inicio) / 86_400_000) + 1 : null;
  const fim = inicio ? new Date(inicio + cfg.pilotoDias * 86_400_000).toISOString() : '';
  const pronto = c.taxaConcordancia !== null && c.taxaConcordancia >= META_CONCORDANCIA && c.critico === 0 && c.concorda + c.diverge >= 10;
  const situacao =
    cfg.modo === 'desligado'
      ? 'Desligado: o agente não analisa sozinho (só quando alguém pede na solicitação).'
      : cfg.modo === 'automatico'
        ? `Automático: aprova sozinho de ${moeda(cfg.limiteMinimo)} até ${moeda(cfg.alcada)}, com confiança de ${pct(cfg.confiancaMinima)} ou mais. Fora disso, só sugere.`
        : dia
          ? dia > cfg.pilotoDias
            ? `Piloto concluído em ${data(fim)} (${cfg.pilotoDias} dias). O agente segue só sugerindo até você decidir.`
            : `Piloto: dia ${dia} de ${cfg.pilotoDias} (termina em ${data(fim)}). O agente analisa toda solicitação nova e só sugere.`
          : 'Sugestão: o agente analisa e só sugere (sem piloto contando dias).';
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Modo</h2>
      <p style={{ margin: '0 0 12px' }}>{situacao}</p>
      {cfg.modo !== 'automatico' && (
        <p className={pronto ? s.fraco : s.sub} style={{ margin: '0 0 12px' }}>
          {pronto
            ? `Meta do piloto atingida: ${pct(c.taxaConcordancia)} de concordância e nenhuma aprovação de cliente recusado.`
            : `Meta para ligar o automático: ${pct(META_CONCORDANCIA)} de concordância, nenhum caso crítico e pelo menos 10 casos em que o agente tomou posição. Hoje: ${pct(c.taxaConcordancia)}, ${c.critico} crítico(s), ${c.concorda + c.diverge + c.critico} caso(s).`}
        </p>
      )}
      <div className={s.acoes}>
        <button type="button" className={cfg.modo === 'sugestao' ? s.botao : s.botaoPrim} disabled={ocupado} onClick={() => executar(() => mudarModo('piloto'))}>
          {cfg.modo === 'sugestao' && cfg.pilotoInicio ? 'Reiniciar piloto' : `Iniciar piloto (${cfg.pilotoDias} dias)`}
        </button>
        <button
          type="button"
          className={s.botao}
          disabled={ocupado || cfg.modo === 'automatico'}
          onClick={() => {
            if (window.confirm(`Ativar o automático? O agente passa a aprovar sozinho limites de ${moeda(cfg.limiteMinimo)} até ${moeda(cfg.alcada)}.`)) void executar(() => mudarModo('automatico'));
          }}
        >
          Ativar automático
        </button>
        <button type="button" className={s.botao} disabled={ocupado || cfg.modo === 'desligado'} onClick={() => executar(() => mudarModo('desligado'))}>
          Desligar agente
        </button>
      </div>
    </section>
  );
}

const ROTULO: Record<Comparacao, string> = {
  concorda: 'Concorda',
  diverge: 'Diverge',
  critico: 'Crítico: aprovaria recusado',
  encaminhou: 'Encaminhou ao setor',
  pendente: 'Aguardando decisão',
  automatica: 'Aprovada pelo agente',
};

function Comparacoes({ c }: { c: Comparativo }) {
  const [todos, setTodos] = useState(false);
  const linhas = todos ? c.linhas : c.linhas.slice(0, 25);
  const card = (titulo: string, valor: string, sub: string, alerta = false) => (
    <div style={{ border: '1px solid var(--borda)', borderRadius: 8, padding: '10px 14px', minWidth: 150, flex: 1 }}>
      <div className={s.sub}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 600 }} className={alerta ? s.alerta : undefined}>{valor}</div>
      <div className={s.sub}>{sub}</div>
    </div>
  );
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Agente x analistas (desde {data(c.desde)})</h2>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        {card('Concordância', pct(c.taxaConcordancia), `${c.concorda} de ${c.concorda + c.diverge + c.critico} em que o agente opinou`)}
        {card('Críticos', String(c.critico), 'agente aprovaria e a analista recusou', c.critico > 0)}
        {card('Limite parecido', pct(c.limiteProximo), `até 20% de diferença, em ${c.limiteComparados} aprovação(ões)`)}
        {card('Decidiria sozinho', pct(c.taxaPosicao), `${c.encaminhou} encaminhada(s) ao setor`)}
        {card('Aguardando', String(c.pendentes), 'analisadas pelo agente, sem decisão ainda')}
      </div>
      {c.linhas.length === 0 ? (
        <p className={s.sub}>Nenhuma solicitação analisada pelo agente no período.</p>
      ) : (
        <div className={s.rolagem}>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Solicitação</th>
                <th>Agente</th>
                <th>Analista</th>
                <th>Pedido</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.solicitacaoId}>
                  <td>
                    <a href={`/clientes/${l.solicitacaoId}`}>CAD-{l.numero}</a> {l.razao.slice(0, 40)}
                    <div className={s.sub}>{data(l.analisadaEm)}</div>
                  </td>
                  <td>
                    {l.agente ? NOME_RECOMENDACAO[l.agente].replace(' (uma pessoa confirma)', '') : '-'}
                    {l.limiteAgente !== null && l.agente === 'aprovar' ? ` ${moeda(l.limiteAgente)}` : ''}
                    <div className={s.sub}>confiança {pct(l.confianca)}</div>
                  </td>
                  <td>
                    {l.humano === 'aprovada' ? `Aprovou ${moeda(l.limiteHumano)}` : l.humano === 'recusada' ? 'Recusou' : '-'}
                    <div className={s.sub}>{l.por}</div>
                  </td>
                  <td>{moeda(l.limitePedido)}</td>
                  <td className={l.comparacao === 'critico' || l.comparacao === 'diverge' ? s.alerta : undefined}>{ROTULO[l.comparacao]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.linhas.length > 25 && (
        <div className={s.acoes}>
          <button type="button" className={s.mini} onClick={() => setTodos(!todos)}>
            {todos ? 'Mostrar só as 25 últimas' : `Mostrar todas (${c.linhas.length})`}
          </button>
        </div>
      )}
    </section>
  );
}

function Config({
  cfg,
  usuarios,
  fontesConfiguradas,
  serasaAmbiente,
  ocupado,
  executar,
}: {
  cfg: ConfigAdmin;
  usuarios: UsuarioCadastro[];
  fontesConfiguradas: Record<string, boolean>;
  serasaAmbiente: string;
  ocupado: boolean;
  executar: Executar;
}) {
  const [minimo, setMinimo] = useState(String(cfg.limiteMinimo));
  const [alcada, setAlcada] = useState(String(cfg.alcada));
  const [conf, setConf] = useState(String(Math.round(cfg.confiancaMinima * 100)));
  const [fontes, setFontes] = useState<string[]>(cfg.fontesObrigatorias);
  const [modoCob, setModoCob] = useState(cfg.modoCobranca);
  const [prazo, setPrazo] = useState(cfg.prazoPagamento);
  const [usuario, setUsuario] = useState(cfg.usuarioId);
  const [dias, setDias] = useState(String(cfg.pilotoDias));
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Funcionamento</h2>
      <div className={s.form}>
        <div className={s.grade2}>
          <label className={s.campo}>
            Faixa do automático: de R$
            <input type="number" min={0} step={100} value={minimo} onChange={(e) => setMinimo(e.target.value)} />
          </label>
          <label className={s.campo}>
            até R$ (0 = nunca aprova sozinho)
            <input type="number" min={0} step={100} value={alcada} onChange={(e) => setAlcada(e.target.value)} />
          </label>
        </div>
        <div className={s.grade2}>
          <label className={s.campo}>
            Confiança mínima para aprovar sozinho (%)
            <input type="number" min={50} max={100} value={conf} onChange={(e) => setConf(e.target.value)} />
          </label>
          <label className={s.campo}>
            Duração do piloto (dias)
            <input type="number" min={1} max={60} value={dias} onChange={(e) => setDias(e.target.value)} />
          </label>
        </div>
        <div className={s.campo}>
          Consultas que precisam responder para aprovar sozinho
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 4 }}>
            {FONTES.map((f) => (
              <label key={f} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
                <input type="checkbox" checked={fontes.includes(f)} onChange={(e) => setFontes(e.target.checked ? [...fontes, f] : fontes.filter((x) => x !== f))} />
                {NOME_FONTE[f]}
                <span className={fontesConfiguradas[f] ? s.fraco : s.alerta}>
                  ({fontesConfiguradas[f] ? (f === 'serasa' ? `ligada, ${serasaAmbiente === 'prod' ? 'produção' : 'homologação'}` : 'ligada') : 'sem credencial'})
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className={s.grade2}>
          <label className={s.campo}>
            Modo de cobrança na aprovação automática
            <select value={modoCob} onChange={(e) => setModoCob(e.target.value)}>
              <option value="">Escolha</option>
              {MODOS_COBRANCA.map((o) => (
                <option key={o.codigo} value={o.codigo}>{rotuloOpcao(o.codigo, o.descricao)}</option>
              ))}
            </select>
          </label>
          <label className={s.campo}>
            Prazo de pagamento na aprovação automática
            <select value={prazo} onChange={(e) => setPrazo(e.target.value)}>
              <option value="">Escolha</option>
              {PRAZOS_PAGAMENTO.map((o) => (
                <option key={o.codigo} value={o.codigo}>{rotuloOpcao(o.codigo, o.descricao)}</option>
              ))}
            </select>
          </label>
        </div>
        <label className={s.campo}>
          Quem assina as aprovações do agente (perfil Cadastro)
          <select value={usuario} onChange={(e) => setUsuario(e.target.value)}>
            <option value="">Ninguém: o agente só sugere</option>
            {usuarios.map((u) => (
              <option key={u.id} value={u.id}>{u.nome}</option>
            ))}
          </select>
        </label>
        <p className={s.sub}>
          O código do vendedor no SIG vem da última aprovação do mesmo vendedor; sem ela, a solicitação vai para o setor. O agente nunca recusa sozinho.
        </p>
        <div className={s.acoes}>
          <button
            type="button"
            className={s.botaoPrim}
            disabled={ocupado}
            onClick={() =>
              executar(() =>
                salvarFuncionamento({
                  alcada: Number(alcada) || 0,
                  limiteMinimo: Number(minimo) || 0,
                  confiancaMinima: Number(conf) / 100,
                  fontesObrigatorias: fontes,
                  modoCobranca: modoCob,
                  prazoPagamento: prazo,
                  usuarioId: usuario,
                  pilotoDias: Number(dias) || 7,
                }),
              )
            }
          >
            Salvar funcionamento
          </button>
        </div>
      </div>
    </section>
  );
}

const vazia: DadosRegra = { nome: '', fator: 'serasa.score', operador: '<', valor: '', efeito: 'analista', parametro: null, tipo_cliente: 'todos', explicacao: '' };

function Regras({ regras, ocupado, executar }: { regras: Regra[]; ocupado: boolean; executar: Executar }) {
  const [editando, setEditando] = useState<DadosRegra | null>(null);
  const descreve = (r: Regra) =>
    `${NOME_FATOR.get(r.fator) ?? r.fator} ${NOME_OPERADOR[r.operador]}${['vazio', 'preenchido'].includes(r.operador) ? '' : ` ${r.valor}`}`;
  const efeito = (r: Regra) =>
    r.efeito === 'limite_maximo' ? `${NOME_EFEITO[r.efeito]} ${moeda(r.parametro)}` : r.efeito === 'pontos' ? `${NOME_EFEITO[r.efeito]} (${r.parametro})` : NOME_EFEITO[r.efeito];
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>
        <span>Regras de crédito</span>
        <button type="button" className={s.mini} onClick={() => setEditando({ ...vazia })} disabled={ocupado}>
          Nova regra
        </button>
      </h2>
      <p className={s.sub} style={{ marginBottom: 10 }}>
        As regras valem por cima do parecer da IA. Regras iniciais sugeridas: o setor de cadastro deve revisar valores e efeitos antes de ligar o modo automático.
      </p>
      {editando && <FormRegra inicial={editando} ocupado={ocupado} cancelar={() => setEditando(null)} salvar={async (r) => (await executar(() => salvarRegra(r))) && setEditando(null)} />}
      <div className={s.rolagem}>
        <table className={s.tabela}>
          <thead>
            <tr>
              <th>Regra</th>
              <th>Quando</th>
              <th>Efeito</th>
              <th>Cliente</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {regras.map((r) => (
              <tr key={r.id} style={r.ativo ? undefined : { color: 'var(--texto-desab)' }}>
                <td>
                  {r.nome}
                  {!r.ativo && ' (desligada)'}
                </td>
                <td>{descreve(r)}</td>
                <td>{efeito(r)}</td>
                <td>{r.tipoCliente === 'todos' ? 'PJ e PF' : r.tipoCliente}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button
                    type="button"
                    className={s.mini}
                    disabled={ocupado}
                    onClick={() =>
                      setEditando({ id: r.id, nome: r.nome, fator: r.fator, operador: r.operador, valor: r.valor, efeito: r.efeito, parametro: r.parametro, tipo_cliente: r.tipoCliente, explicacao: r.explicacao })
                    }
                  >
                    Editar
                  </button>{' '}
                  <button type="button" className={s.mini} disabled={ocupado} onClick={() => executar(() => salvarRegra({ id: r.id, ativo: !r.ativo }))}>
                    {r.ativo ? 'Desligar' : 'Ligar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FormRegra({ inicial, ocupado, cancelar, salvar }: { inicial: DadosRegra; ocupado: boolean; cancelar: () => void; salvar: (r: DadosRegra) => void }) {
  const [r, setR] = useState<DadosRegra>(inicial);
  const muda = (c: Partial<DadosRegra>) => setR({ ...r, ...c });
  const fator = FATORES.find((f) => f.chave === r.fator);
  return (
    <div className={s.formAcao} style={{ marginBottom: 12 }}>
      <div className={s.grade2}>
        <label className={s.campo}>
          Nome da regra
          <input value={r.nome ?? ''} onChange={(e) => muda({ nome: e.target.value })} maxLength={120} />
        </label>
        <label className={s.campo}>
          Vale para
          <select value={r.tipo_cliente} onChange={(e) => muda({ tipo_cliente: e.target.value as DadosRegra['tipo_cliente'] })}>
            <option value="todos">Empresa e pessoa física</option>
            <option value="PJ">Só empresa (PJ)</option>
            <option value="PF">Só pessoa física (PF)</option>
          </select>
        </label>
        <label className={s.campo}>
          Fator
          <select value={r.fator} onChange={(e) => muda({ fator: e.target.value })}>
            {FATORES.map((f) => (
              <option key={f.chave} value={f.chave}>{f.nome}</option>
            ))}
          </select>
        </label>
        <div className={s.grade2}>
          <label className={s.campo}>
            Comparação
            <select value={r.operador} onChange={(e) => muda({ operador: e.target.value })}>
              {OPERADORES.map((o) => (
                <option key={o} value={o}>{NOME_OPERADOR[o]}</option>
              ))}
            </select>
          </label>
          <label className={s.campo}>
            Valor {fator?.dica ? <span className={s.opc}>({fator.dica})</span> : null}
            <input value={r.valor ?? ''} onChange={(e) => muda({ valor: e.target.value })} disabled={r.operador === 'vazio' || r.operador === 'preenchido'} />
          </label>
        </div>
        <label className={s.campo}>
          Efeito
          <select value={r.efeito} onChange={(e) => muda({ efeito: e.target.value, parametro: null })}>
            {EFEITOS.map((x) => (
              <option key={x} value={x}>{x === 'limite_maximo' ? 'Limite máximo (teto)' : NOME_EFEITO[x]}</option>
            ))}
          </select>
        </label>
        {(r.efeito === 'limite_maximo' || r.efeito === 'pontos') && (
          <label className={s.campo}>
            {r.efeito === 'limite_maximo' ? 'Teto do limite (R$)' : 'Pontos (positivo ou negativo)'}
            <input type="number" value={r.parametro ?? ''} onChange={(e) => muda({ parametro: e.target.value === '' ? null : Number(e.target.value) })} />
          </label>
        )}
        <label className={`${s.campo} ${s.cheio}`}>
          Explicação <span className={s.opc}>(opcional)</span>
          <input value={r.explicacao ?? ''} onChange={(e) => muda({ explicacao: e.target.value })} maxLength={300} />
        </label>
      </div>
      <div className={s.acoes}>
        <button type="button" className={s.botaoPrim} disabled={ocupado} onClick={() => salvar(r)}>
          Salvar regra
        </button>
        <button type="button" className={s.botao} onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
