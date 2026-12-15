'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { salvarConfigAgente, salvarRegraAgente, type DadosRegra, type Resposta } from '@/app/(clientes)/clientes/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { ConfigAgente } from '@/lib/clientes/credito/banco';
import { FATORES, NOME_EFEITO, NOME_FATOR, NOME_FONTE, NOME_OPERADOR, type Efeito, type Operador, type Regra } from '@/lib/clientes/credito/tipos';
import { MODOS_COBRANCA, PRAZOS_PAGAMENTO, rotuloOpcao } from '@/lib/clientes/opcoesSig';
import { moeda } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Parâmetros do agente de crédito (0071), só perfil Cadastro: modo, alçada, consultas obrigatórias, Ficha do SIG
 * usada na aprovação automática e as regras de crédito.
 */

const OPERADORES = Object.keys(NOME_OPERADOR) as Operador[];
const EFEITOS = Object.keys(NOME_EFEITO) as Efeito[];
const FONTES = ['receita', 'sintegra', 'serasa', 'sig'] as const;

export function ParametrosAgente({ regras, cfg, fontesConfiguradas }: { regras: Regra[]; cfg: ConfigAgente; fontesConfiguradas: Record<string, boolean> }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const executar = async (f: () => Promise<Resposta>) => {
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
      <Config cfg={cfg} fontesConfiguradas={fontesConfiguradas} ocupado={ocupado} executar={executar} />
      <Regras regras={regras} ocupado={ocupado} executar={executar} />
    </>
  );
}

function Config({ cfg, fontesConfiguradas, ocupado, executar }: { cfg: ConfigAgente; fontesConfiguradas: Record<string, boolean>; ocupado: boolean; executar: (f: () => Promise<Resposta>) => Promise<boolean> }) {
  const [modo, setModo] = useState(cfg.modo);
  const [alcada, setAlcada] = useState(String(cfg.alcada));
  const [conf, setConf] = useState(String(Math.round(cfg.confiancaMinima * 100)));
  const [fontes, setFontes] = useState<string[]>(cfg.fontesObrigatorias);
  const [modoCob, setModoCob] = useState(cfg.modoCobranca);
  const [prazo, setPrazo] = useState(cfg.prazoPagamento);
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Funcionamento</h2>
      <div className={s.form}>
        <label className={s.campo}>
          Modo
          <select value={modo} onChange={(e) => setModo(e.target.value as ConfigAgente['modo'])}>
            <option value="desligado">Desligado: não analisa sozinho</option>
            <option value="sugestao">Sugestão: analisa cada solicitação nova e só sugere</option>
            <option value="automatico">Automático: aprova sozinho até a alçada</option>
          </select>
        </label>
        <label className={s.campo}>
          Alçada em R$ (maior limite que o agente aprova sozinho; 0 = nunca)
          <input type="number" min={0} step={100} value={alcada} onChange={(e) => setAlcada(e.target.value)} />
        </label>
        <label className={s.campo}>
          Confiança mínima para aprovar sozinho (%)
          <input type="number" min={50} max={100} value={conf} onChange={(e) => setConf(e.target.value)} />
        </label>
        <div className={s.campo}>
          Consultas que precisam responder para aprovar sozinho
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 4 }}>
            {FONTES.map((f) => (
              <label key={f} style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
                <input type="checkbox" checked={fontes.includes(f)} onChange={(e) => setFontes(e.target.checked ? [...fontes, f] : fontes.filter((x) => x !== f))} />
                {NOME_FONTE[f]}
                <span className={fontesConfiguradas[f] ? s.fraco : s.alerta}>({fontesConfiguradas[f] ? 'ligada' : 'sem credencial'})</span>
              </label>
            ))}
          </div>
        </div>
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
        <p className={s.sub}>
          O agente assina como o usuário configurado pela TI ({cfg.usuarioId ? 'configurado' : 'AINDA NÃO CONFIGURADO: sem ele o agente só sugere'}). O código do
          vendedor no SIG vem da última aprovação do mesmo vendedor; sem ela, a solicitação vai para o setor. O agente nunca recusa sozinho.
        </p>
        <div className={s.acoes}>
          <button
            type="button"
            className={s.botaoPrim}
            disabled={ocupado}
            onClick={() =>
              executar(() =>
                salvarConfigAgente({ modo, alcada: Number(alcada) || 0, confiancaMinima: Number(conf) / 100, fontesObrigatorias: fontes, modoCobranca: modoCob, prazoPagamento: prazo }),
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

function Regras({ regras, ocupado, executar }: { regras: Regra[]; ocupado: boolean; executar: (f: () => Promise<Resposta>) => Promise<boolean> }) {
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
      {editando && <FormRegra inicial={editando} ocupado={ocupado} cancelar={() => setEditando(null)} salvar={async (r) => (await executar(() => salvarRegraAgente(r))) && setEditando(null)} />}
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
                  <button type="button" className={s.mini} disabled={ocupado} onClick={() => executar(() => salvarRegraAgente({ id: r.id, ativo: !r.ativo }))}>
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
