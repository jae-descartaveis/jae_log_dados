'use client';

import { salvarParametros } from '@/app/(agendamento)/agendamento/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { Add, Close, Download, Information } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { usuarioWmsDoNome } from '@/lib/agendamento/equipe';
import { CAMPOS_FORMULARIO } from '@/lib/agendamento/obrigatorios';
import type { Cadastros, CampoCadastro, Conferente, JanelaRecebimento } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';
import c from './parametros.module.css';

const LISTAS: { id: CampoCadastro; titulo: string; dica?: string }[] = [
  { id: 'tiposVeiculo', titulo: 'Tipos de veículo' },
  { id: 'tiposProduto', titulo: 'Tipos de produto' },
  { id: 'tiposCarga', titulo: 'Tipos de carga' },
  { id: 'locais', titulo: 'Locais de recebimento' },
  { id: 'compradores', titulo: 'Compradores' },
  { id: 'tiposRecebimento', titulo: 'Tipos de recebimento' },
  { id: 'fornecedores', titulo: 'Fornecedores' },
  { id: 'solicitantes', titulo: 'Quem solicitou' },
];

/** Minutos úteis da janela (fim − início − almoço) × boxes ÷ tempo por box = carros por dia. */
function capacidade(j: JanelaRecebimento) {
  const min = (h: string) => {
    const [a, b] = h.split(':').map(Number);
    return (a || 0) * 60 + (b || 0);
  };
  const uteis = Math.max(0, min(j.horarioFinal) - min(j.horarioInicial) - j.almocoMin);
  const porBox = j.tempoPorBoxMin + j.margemSegurancaMin;
  return { uteis, carros: porBox > 0 ? Math.floor(uteis / porBox) * j.boxes : 0 };
}

/**
 * Parâmetros do Agendamento. Da tela atual ficam a janela de recebimento e os cadastros que alimentam as
 * listas do formulário. Diretórios, impressora e logo eram do programa instalado e não se aplicam ao sistema web.
 */
export function Parametros({ janela, cadastros, conferentes: confIniciais }: { janela: JanelaRecebimento; cadastros: Cadastros; conferentes: Conferente[] }) {
  // Conferentes ativos (os inativos ficam guardados no banco, fora da lista).
  const [conferentes, setConferentes] = useState(() => confIniciais.filter((x) => x.ativo));
  const [j, setJ] = useState(janela);
  const [listas, setListas] = useState(cadastros);
  const cap = capacidade(j);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const gravar = async () => {
    setSalvando(true);
    const r = await chamarAcao(() => salvarParametros(j, listas, conferentes));
    setSalvando(false);
    setMsg('erro' in r ? { ok: false, texto: r.erro } : { ok: true, texto: 'Parâmetros salvos.' });
  };
  // Montada no navegador (o arquivo passa do limite de resposta do servidor); a biblioteca só carrega ao clicar.
  const [exportando, setExportando] = useState(false);
  const exportar = async () => {
    setExportando(true);
    try {
      const [{ planilhaBaseCompleta }, { supabaseNavegador }] = await Promise.all([import('@/lib/agendamento/exportar'), import('@/lib/supabase/navegador')]);
      const bytes = await planilhaBaseCompleta(supabaseNavegador());
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `agendamento-base-completa-${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMsg({ ok: false, texto: `Não foi possível exportar: ${e instanceof Error ? e.message : e}` });
    } finally {
      setExportando(false);
    }
  };
  const campo = (k: keyof JanelaRecebimento, v: string) => setJ((x) => ({ ...x, [k]: typeof x[k] === 'number' ? Number(v) || 0 : v }));

  return (
    <main className={s.pagina}>
      <div className={s.cabecalho}>
        <div>
          <h1 className={s.titulo}>Parâmetros</h1>
          <p className={s.sub}>Janela de recebimento e listas usadas no agendamento.</p>
        </div>
      </div>
      <div className={s.acoes} style={{ justifyContent: 'flex-end' }}>
        {/* Extração da base completa (26/11/2026): .xlsx com a aba de análise (uma linha por nota) e uma aba por tabela. */}
        <button className={p.botao} onClick={exportar} disabled={exportando} title="Planilha com todos os agendamentos, notas, baixas, equipe e cadastros">
          <Download size={16} /> {exportando ? 'Gerando a planilha...' : 'Exportar base completa (.xlsx)'}
        </button>
        {msg && <span style={{ color: msg.ok ? 'var(--verde)' : 'var(--vermelho)', fontSize: 13 }}>{msg.texto}</span>}
        <button className={p.botaoPrim} onClick={gravar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar parâmetros'}
        </button>
      </div>

      <section className={c.bloco}>
        <h2 className="rotulo">Janela de recebimento</h2>
        <div className={c.janela}>
          <fieldset className={s.secao} style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <legend className="rotulo">Horário</legend>
            <label>
              <span className="rotulo">Início</span>
              <input type="time" value={j.horarioInicial} onChange={(e) => campo('horarioInicial', e.target.value)} />
            </label>
            <label>
              <span className="rotulo">Fim</span>
              <input type="time" value={j.horarioFinal} onChange={(e) => campo('horarioFinal', e.target.value)} />
            </label>
            <label>
              <span className="rotulo">Almoço (min)</span>
              <input inputMode="numeric" value={j.almocoMin} onChange={(e) => campo('almocoMin', e.target.value)} />
            </label>
            <label>
              <span className="rotulo">Boxes</span>
              <input inputMode="numeric" value={j.boxes} onChange={(e) => campo('boxes', e.target.value)} />
            </label>
            <label>
              <span className="rotulo">Tempo por carro (min)</span>
              <input inputMode="numeric" value={j.tempoPorBoxMin} onChange={(e) => campo('tempoPorBoxMin', e.target.value)} />
            </label>
            <label>
              <span className="rotulo">Margem de segurança (min)</span>
              <input inputMode="numeric" value={j.margemSegurancaMin} onChange={(e) => campo('margemSegurancaMin', e.target.value)} />
            </label>
          </fieldset>
          <div className={c.capacidade}>
            <span className="rotulo">Capacidade estimada</span>
            <strong>{cap.carros}</strong>
            <span className={p.dica}>
              carros por dia ({Math.floor(cap.uteis / 60)}h{String(cap.uteis % 60).padStart(2, '0')} úteis × {j.boxes} boxes)
            </span>
          </div>
        </div>
      </section>

      <section className={c.bloco}>
        <h2 className="rotulo">Campos obrigatórios no Novo agendamento</h2>
        <p className={p.dica}>
          Marque o que precisa ser preenchido para salvar um agendamento (novo ou em edição). O que ficar desmarcado é opcional. A data agendada é sempre obrigatória. Nos campos da nota
          fiscal, a regra vale para cada nota.
        </p>
        <div className={c.obrigatorios}>
          {CAMPOS_FORMULARIO.map((g) => (
            <fieldset key={g.grupo} className={c.grupoObrigatorio}>
              <legend className="rotulo">{g.grupo}</legend>
              {g.grupo === 'Entrega' && (
                <label className={c.marcador}>
                  <input type="checkbox" checked disabled />
                  <span>Data agendada</span>
                  <span className={p.dica}>sempre</span>
                </label>
              )}
              {g.campos.map((x) => (
                <label key={x.id} className={c.marcador}>
                  <input
                    type="checkbox"
                    checked={j.obrigatorios.includes(x.id)}
                    onChange={(e) =>
                      setJ((v) => ({ ...v, obrigatorios: e.target.checked ? [...v.obrigatorios, x.id] : v.obrigatorios.filter((o) => o !== x.id) }))
                    }
                  />
                  <span>{x.rotulo}</span>
                  {x.dica && <span className={p.dica}>{x.dica}</span>}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      </section>

      <section className={c.bloco}>
        <h2 className="rotulo">Conferentes</h2>
        <p className={p.dica}>
          Equipe do Recebimento. A equipe padrão aparece todo dia; os extras só entram quando alguém os adiciona no dia (ou quando o WMS mostra que estão conferindo). No horário de
          almoço o conferente aparece como Ocupado · Almoçando. O usuário no WMS liga o conferente às conferências do WMS; sai do nome, ex.: Jorge Henrique = jorge.henrique.
        </p>
        <Conferentes itens={conferentes} onMudar={setConferentes} />
      </section>

      <section className={c.bloco}>
        <h2 className="rotulo">Cadastros</h2>
        <p className={p.dica}>Valores novos digitados no agendamento (fornecedor, comprador, portão, veículo, carga, produto, quem solicitou) entram nestas listas sozinhos.</p>
        <div className={c.listas}>
          {LISTAS.map((l) => (
            <ListaEditavel
              key={l.id}
              titulo={l.titulo}
              dica={l.dica}
              itens={listas[l.id]}
              onMudar={(itens) => setListas((x) => ({ ...x, [l.id]: itens }))}
            />
          ))}
        </div>
      </section>
    </main>
  );
}

function ListaEditavel({ titulo, dica, itens, onMudar }: { titulo: string; dica?: string; itens: string[]; onMudar: (i: string[]) => void }) {
  const [novo, setNovo] = useState('');
  const incluir = () => {
    const t = novo.trim();
    if (t && !itens.some((i) => i.toLowerCase() === t.toLowerCase())) onMudar([...itens, t]);
    setNovo('');
  };
  return (
    <div className={c.lista}>
      <div className={c.listaCab}>
        <span className="rotulo">{titulo}</span>
        <span className={p.dica}>{itens.length}</span>
      </div>
      {dica && <p className={p.dica} style={{ padding: '0 10px 6px' }}>{dica}</p>}
      <ul>
        {itens.map((i) => (
          <li key={i}>
            {i}
            <button onClick={() => onMudar(itens.filter((x) => x !== i))} aria-label={`Remover ${i}`} title="Remover">
              <Close size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className={c.incluir}>
        <input value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && incluir()} placeholder="Incluir" />
        <button onClick={incluir} aria-label={`Incluir em ${titulo}`}>
          <Add size={16} />
        </button>
      </div>
    </div>
  );
}

/** Conferentes com o usuário no WMS (editável). Nome novo já vem com o usuário sugerido a partir do nome. */
function Conferentes({ itens, onMudar }: { itens: Conferente[]; onMudar: (i: Conferente[]) => void }) {
  const [novo, setNovo] = useState('');
  const incluir = () => {
    const nome = novo.trim();
    if (nome && !itens.some((i) => i.nome.toLowerCase() === nome.toLowerCase()))
      onMudar([...itens, { nome, usuarioWms: usuarioWmsDoNome(nome), ativo: true, padrao: true, almocoInicio: '', almocoFim: '' }]);
    setNovo('');
  };
  const mudar = (nome: string, campo: Partial<Conferente>) => onMudar(itens.map((i) => (i.nome === nome ? { ...i, ...campo } : i)));
  const campo = { height: 28, border: '1px solid var(--borda-forte)', padding: '0 6px' };
  // Equipe padrão primeiro, depois os extras.
  const ordenados = [...itens].sort((a, b) => Number(b.padrao) - Number(a.padrao) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return (
    <div className={c.lista} style={{ maxWidth: 820 }}>
      <table className={s.notas}>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Usuário no WMS</th>
            <th>Equipe padrão</th>
            <th>Almoço (início)</th>
            <th>Almoço (fim)</th>
            <th aria-label="Remover"></th>
          </tr>
        </thead>
        <tbody>
          {ordenados.map((x) => (
            <tr key={x.nome}>
              <td>
                {x.nome}
                {!x.padrao && <span className={s.qtdNotas}>extra</span>}
              </td>
              <td>
                <input
                  className="mono"
                  value={x.usuarioWms}
                  onChange={(e) => mudar(x.nome, { usuarioWms: e.target.value })}
                  aria-label={`Usuário no WMS de ${x.nome}`}
                  style={{ ...campo, width: '100%' }}
                />
              </td>
              <td>
                <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={x.padrao} onChange={(e) => mudar(x.nome, { padrao: e.target.checked })} />
                  {x.padrao ? 'Sim' : 'Não (extra)'}
                </label>
              </td>
              <td>
                <input type="time" className="mono" value={x.almocoInicio} onChange={(e) => mudar(x.nome, { almocoInicio: e.target.value })} aria-label={`Início do almoço de ${x.nome}`} style={campo} />
              </td>
              <td>
                <input type="time" className="mono" value={x.almocoFim} onChange={(e) => mudar(x.nome, { almocoFim: e.target.value })} aria-label={`Fim do almoço de ${x.nome}`} style={campo} />
              </td>
              <td style={{ width: 36 }}>
                <button className={s.removerNota} onClick={() => onMudar(itens.filter((i) => i.nome !== x.nome))} aria-label={`Remover ${x.nome}`} title="Remover">
                  <Close size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={c.incluir}>
        <input value={novo} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && incluir()} placeholder="Incluir conferente" />
        <button onClick={incluir} aria-label="Incluir conferente">
          <Add size={16} />
        </button>
      </div>
    </div>
  );
}
