'use client';

import { useMemo, useState } from 'react';
import { atualizarLista, buscarCliente, enviarBoletos, previaEmail, salvarDiasLembrete, type Envio } from '@/app/(clientes)/clientes/boletos/acoes';
import { useRouter } from 'next/navigation';
import type { ClienteCarteira, ResumoCliente, Titulo } from '@/lib/clientes/boletos';
import { moeda } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Aba Boletos (0082): lista do dia (clientes com boleto vencido ou vencendo nos próximos N dias), busca por código
 * ou CNPJ e envio ao e-mail do cadastro do SIG, com prévia. Vendedor não vê.
 */

const chave = (t: Titulo) => `${t.banco}-${t.documento}-${t.parcela}`;
const dataHora = (iso: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '-');
const situacao = (t: Titulo) => (t.dias < 0 ? `vencido há ${-t.dias} d` : t.dias === 0 ? 'vence hoje' : `vence em ${t.dias} d`);

export function Boletos({
  clientes,
  geradoEm,
  dias,
  diasDaLista,
  ultimos,
  emailPronto,
  podeConfigurar,
}: {
  clientes: ResumoCliente[];
  geradoEm: string;
  dias: number;
  diasDaLista: number | null;
  ultimos: Record<number, string>;
  emailPronto: boolean;
  podeConfigurar: boolean;
}) {
  const router = useRouter();
  const [filtro, setFiltro] = useState('');
  const [so, setSo] = useState<'todos' | 'vencidos' | 'avencer' | 'naoEnviados'>('todos');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<{ cliente: ClienteCarteira; envios: Envio[] } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [diasLembrete, setDiasLembrete] = useState(String(dias));

  const lista = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return clientes.filter((c) => {
      if (so === 'vencidos' && c.vencido <= 0) return false;
      if (so === 'avencer' && c.vencido > 0) return false;
      if (so === 'naoEnviados' && ultimos[c.codigo]) return false;
      return !f || c.razao.toLowerCase().includes(f) || String(c.codigo) === f || c.email.toLowerCase().includes(f);
    });
  }, [clientes, filtro, so, ultimos]);
  const totVencido = lista.reduce((t, c) => t + c.vencido, 0);
  const totAVencer = lista.reduce((t, c) => t + c.aVencer, 0);

  async function abrir(termo: string) {
    setOcupado(true);
    setMsg(null);
    try {
      const r = await buscarCliente(termo);
      if (r.ok) setAberto({ cliente: r.cliente, envios: r.envios });
      else setMsg({ ok: false, texto: r.erro });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className={s.pagina}>
      <div>
        <h1 className={s.titulo}>Boletos</h1>
        <p className={s.sub}>
          Boletos em aberto no SIG. A lista do dia mostra quem tem boleto vencido ou vencendo em até {diasDaLista ?? dias} dia{(diasDaLista ?? dias) === 1 ? '' : 's'}
          {geradoEm ? ` (lida do SIG em ${dataHora(geradoEm)}; atualiza sozinha toda manhã).` : '. Ainda não foi gerada: clique em Atualizar agora.'}
          {!emailPronto && ' O envio por e-mail ainda não está ligado (falta o remetente da JAE); dá para montar e conferir o e-mail.'}
        </p>
      </div>
      {msg && <div className={msg.ok ? s.ok : s.erro}>{msg.texto}</div>}

      <section className={s.bloco}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
          <label className={s.campo} style={{ flex: '1 1 260px' }}>
            Buscar cliente (código do SIG ou CNPJ)
            <span className={s.comBotao}>
              <input value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && busca.trim() && abrir(busca)} placeholder="39425 ou 68.748.527/0001-32" />
              <button type="button" className={`${s.botao} ${s.mini}`} disabled={ocupado || !busca.trim()} onClick={() => abrir(busca)}>
                Buscar
              </button>
            </span>
          </label>
          <button
            type="button"
            className={s.botao}
            disabled={ocupado}
            onClick={async () => {
              setOcupado(true);
              setMsg({ ok: true, texto: 'Lendo todos os boletos em aberto no SIG; pode levar alguns minutos...' });
              const r = await atualizarLista();
              setOcupado(false);
              setMsg(r.ok ? { ok: true, texto: r.mensagem ?? 'Atualizada.' } : { ok: false, texto: r.erro });
              if (r.ok) router.refresh();
            }}
          >
            Atualizar agora
          </button>
          {podeConfigurar && (
            <label className={s.campo} style={{ width: 220 }}>
              Lembrete: vence em até (dias)
              <span className={s.comBotao}>
                <input type="number" min={0} max={60} value={diasLembrete} onChange={(e) => setDiasLembrete(e.target.value)} />
                <button
                  type="button"
                  className={`${s.botao} ${s.mini}`}
                  disabled={ocupado}
                  onClick={async () => {
                    const r = await salvarDiasLembrete(Number(diasLembrete));
                    setMsg(r.ok ? { ok: true, texto: `${r.mensagem} Vale na próxima atualização da lista.` } : { ok: false, texto: r.erro });
                  }}
                >
                  Salvar
                </button>
              </span>
            </label>
          )}
        </div>
      </section>

      {aberto && <Cliente dados={aberto} dias={dias} emailPronto={emailPronto} fechar={() => setAberto(null)} recarregar={() => abrir(String(aberto.cliente.codigo))} />}

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>
          Lista do dia: {lista.length} cliente{lista.length === 1 ? '' : 's'} · vencido {moeda(totVencido)} · a vencer {moeda(totAVencer)}
        </h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <input className={s.campo} style={{ flex: '1 1 240px', padding: '6px 10px' }} placeholder="Filtrar por nome, código ou e-mail" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          <select value={so} onChange={(e) => setSo(e.target.value as typeof so)} style={{ padding: '6px 10px' }}>
            <option value="todos">Todos</option>
            <option value="vencidos">Com boleto vencido</option>
            <option value="avencer">Só a vencer (lembrete)</option>
            <option value="naoEnviados">Sem envio nos últimos 60 dias</option>
          </select>
        </div>
        {lista.length === 0 ? (
          <p className={s.sub}>Nenhum cliente nesse filtro.</p>
        ) : (
          <div className={s.rolagem}>
            <table className={s.tabela}>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>E-mail no SIG</th>
                  <th className={s.num}>Vencido</th>
                  <th className={s.num}>A vencer</th>
                  <th>Último envio</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.codigo}>
                    <td>
                      {c.codigo} · {c.razao}
                      <div className={s.sub}>{c.qtd} boleto{c.qtd > 1 ? 's' : ''}</div>
                    </td>
                    <td className={c.email ? undefined : s.alerta}>{c.email || 'sem e-mail'}</td>
                    <td className={`${s.num} ${c.vencido > 0 ? s.alerta : ''}`}>
                      {c.vencido > 0 ? moeda(c.vencido) : '-'}
                      {c.maiorAtraso > 0 && <div className={s.sub}>até {c.maiorAtraso} dias</div>}
                    </td>
                    <td className={s.num}>{c.aVencer > 0 ? moeda(c.aVencer) : '-'}</td>
                    <td>{ultimos[c.codigo] ? dataHora(ultimos[c.codigo]) : '-'}</td>
                    <td>
                      <button type="button" className={`${s.botao} ${s.mini}`} disabled={ocupado} onClick={() => abrir(String(c.codigo))}>
                        Abrir
                      </button>
                    </td>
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

function Cliente({
  dados,
  dias,
  emailPronto,
  fechar,
  recarregar,
}: {
  dados: { cliente: ClienteCarteira; envios: Envio[] };
  dias: number;
  emailPronto: boolean;
  fechar: () => void;
  recarregar: () => void;
}) {
  const c = dados.cliente;
  // Já vem marcado: vencidos e os que vencem dentro do lembrete.
  const [marcados, setMarcados] = useState<string[]>(c.titulos.filter((t) => t.dias <= dias).map(chave));
  const [mensagem, setMensagem] = useState('');
  const [previa, setPrevia] = useState<{ assunto: string; html: string; para: string[] } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const total = c.titulos.filter((t) => marcados.includes(chave(t))).reduce((s, t) => s + t.saldo, 0);

  return (
    <section className={s.bloco} style={{ borderColor: 'var(--destaque, #2563eb)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <h2 className={s.blocoTitulo}>
          {c.codigo} · {c.razao}
        </h2>
        <button type="button" className={`${s.botao} ${s.mini}`} onClick={fechar}>
          Fechar
        </button>
      </div>
      <p style={{ margin: '0 0 12px' }}>
        E-mail no cadastro do SIG: <strong className={c.email ? undefined : s.alerta}>{c.email || 'nenhum (corrija no SIG antes de enviar)'}</strong>
      </p>
      {msg && <div className={msg.ok ? s.ok : s.erro}>{msg.texto}</div>}
      <div className={s.rolagem}>
        <table className={s.tabela}>
          <thead>
            <tr>
              <th />
              <th>Documento</th>
              <th>Vencimento</th>
              <th className={s.num}>Saldo</th>
              <th>Linha digitável</th>
            </tr>
          </thead>
          <tbody>
            {c.titulos.map((t) => (
              <tr key={chave(t)}>
                <td>
                  <input type="checkbox" checked={marcados.includes(chave(t))} onChange={(e) => setMarcados(e.target.checked ? [...marcados, chave(t)] : marcados.filter((x) => x !== chave(t)))} />
                </td>
                <td>
                  {t.documento}
                  {t.parcela !== '1' ? `/${t.parcela}` : ''}
                  {t.judicial && <div className={s.alerta}>em cobrança judicial</div>}
                </td>
                <td className={t.dias < 0 ? s.alerta : undefined}>
                  {t.vencimento.replace(/-/g, '/')}
                  <div className={s.sub}>{situacao(t)}</div>
                </td>
                <td className={s.num}>{moeda(t.saldo)}</td>
                <td className={s.mono} style={{ fontSize: 12 }}>
                  {t.linhaDigitavel || '-'}
                  {t.pix && <div className={s.sub}>com PIX</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className={s.campo} style={{ marginTop: 12 }}>
        Mensagem (opcional; sem ela vai o texto padrão)
        <textarea rows={2} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
      </label>
      <div className={s.acoes}>
        <button
          type="button"
          className={s.botao}
          disabled={ocupado || !marcados.length}
          onClick={async () => {
            setOcupado(true);
            const r = await previaEmail(c.codigo, marcados, mensagem);
            setOcupado(false);
            if (r.ok) setPrevia(r);
            else setMsg({ ok: false, texto: r.erro });
          }}
        >
          Ver e-mail
        </button>
        <button
          type="button"
          className={s.botaoPrim}
          disabled={ocupado || !marcados.length || !c.email || !emailPronto}
          title={emailPronto ? undefined : 'Falta configurar o remetente da JAE'}
          onClick={async () => {
            if (!window.confirm(`Enviar ${marcados.length} boleto(s), total ${moeda(total)}, para ${c.email}?`)) return;
            setOcupado(true);
            const r = await enviarBoletos(c.codigo, marcados, mensagem);
            setOcupado(false);
            setMsg(r.ok ? { ok: true, texto: r.mensagem ?? 'Enviado.' } : { ok: false, texto: r.erro });
            if (r.ok) recarregar();
          }}
        >
          Enviar por e-mail ({marcados.length} · {moeda(total)})
        </button>
      </div>
      {previa && (
        <div style={{ marginTop: 12 }}>
          <p className={s.sub}>
            Para: {previa.para.join(', ') || 'sem e-mail válido'} · Assunto: {previa.assunto}
          </p>
          <iframe title="Prévia do e-mail" srcDoc={previa.html} sandbox="" style={{ width: '100%', height: 420, border: '1px solid var(--borda)', borderRadius: 8, background: '#fff' }} />
        </div>
      )}
      {dados.envios.length > 0 && (
        <>
          <h3 className={s.blocoTitulo} style={{ marginTop: 16 }}>
            Envios anteriores
          </h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {dados.envios.map((e) => (
              <li key={e.em} className={e.situacao === 'erro' ? s.alerta : undefined}>
                {dataHora(e.em)} · {e.qtd} boleto(s) · {moeda(e.total)} · {e.email} {e.por && `· por ${e.por}`} {e.situacao === 'erro' && `· não enviado: ${e.erro}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
