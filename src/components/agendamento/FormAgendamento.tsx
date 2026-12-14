'use client';

import { Add, Close, TrashCan, WarningAlt } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { fmtNum, novaSenha, totaisNotas } from '@/lib/agendamento/regras';
import { rotuloCampo, type CampoObrigatorio } from '@/lib/agendamento/obrigatorios';
import type { Agendamento, Cadastros, Nota } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

/** Nota em edição: campos numéricos como texto (aceita vírgula). */
interface NotaForm {
  chave: number;
  ordemCompra: string;
  nfNumero: string;
  tipoProduto: string;
  quantidade: string;
  pesoKg: string;
  /** Tempo para descarregar a nota (min); usado quando há mais de uma nota. */
  tempo: string;
  xml: boolean;
}

const paraNumero = (t: string) => {
  const v = t.trim().replace(/\./g, '').replace(',', '.');
  return v === '' ? null : Number(v);
};
const paraTexto = (n: number | null) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const texto = (v: FormDataEntryValue | null) => String(v ?? '').trim();

let proximaChave = 1;
const notaVazia = (base?: Partial<NotaForm>): NotaForm => ({
  chave: proximaChave++,
  ordemCompra: '',
  nfNumero: '',
  tipoProduto: '',
  quantidade: '',
  pesoKg: '',
  tempo: '',
  xml: false,
  ...base,
});
const deNota = (n: Nota): NotaForm =>
  notaVazia({
    ordemCompra: n.ordemCompra,
    nfNumero: n.nfNumero ?? '',
    tipoProduto: n.tipoProduto,
    quantidade: paraTexto(n.quantidade),
    pesoKg: n.pesoKg ? paraTexto(n.pesoKg) : '',
    tempo: n.previsaoMin != null ? String(n.previsaoMin) : '',
    xml: n.xml,
  });

/**
 * Campo digitável com sugestões das opções salvas nos Parâmetros (26/11/2026). Um valor novo digitado
 * é gravado como opção ao salvar o agendamento.
 */
function CampoLista({ nome, valor, opcoes }: { nome: string; valor?: string; opcoes: string[] }) {
  const id = `lista-${nome}`;
  return (
    <>
      <input name={nome} defaultValue={valor ?? ''} list={id} autoComplete="off" placeholder="Escolha ou digite" />
      <datalist id={id}>
        {opcoes.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </>
  );
}

/**
 * Novo agendamento / edição. O agendamento é a entrega (um carro de um fornecedor); as NOTAS ficam
 * numa lista própria, porque um carro pode trazer várias (cada nota = uma linha no Agendamento diário).
 */
export function FormAgendamento({
  inicial,
  cadastros,
  hoje,
  dataPadrao,
  proximoId,
  senhasUsadas,
  obrigatorios,
  onFechar,
  onSalvar,
}: {
  inicial: Agendamento | null;
  cadastros: Cadastros;
  hoje: string;
  dataPadrao: string;
  proximoId: number;
  senhasUsadas: string[];
  /** Campos marcados como obrigatórios nos Parâmetros (0066). A data agendada é sempre obrigatória. */
  obrigatorios: CampoObrigatorio[];
  onFechar: () => void;
  onSalvar: (a: Agendamento) => Promise<void>;
}) {
  const a = inicial;
  const ob = new Set(obrigatorios);
  /** Rótulo com o asterisco quando o campo é obrigatório. */
  const obTh = (c: CampoObrigatorio) => (ob.has(c) ? s.obrigatorio : undefined);
  const rot = (c: CampoObrigatorio) => `rotulo${ob.has(c) ? ` ${s.obrigatorio}` : ''}`;
  const [erro, setErro] = useState<string | null>(null);
  // Previsão do agendamento: digitada com uma nota; com várias, é a soma dos tempos das notas (26/11/2026).
  const [previsao, setPrevisao] = useState(a?.previsaoMin != null ? String(a.previsaoMin) : '');
  const [notas, setNotas] = useState<NotaForm[]>(() => {
    const ns = a ? a.notas.map(deNota) : [notaVazia()];
    // Agendamento antigo com várias notas e sem tempo por nota: a primeira fica com a previsão que havia.
    if (ns.length > 1 && ns.every((n) => !n.tempo) && a?.previsaoMin != null) ns[0] = { ...ns[0], tempo: String(a.previsaoMin) };
    return ns;
  });
  const varias = notas.length > 1;
  const somaTempos = notas.reduce((s, n) => s + (paraNumero(n.tempo) ?? 0), 0);
  const algumTempo = notas.some((n) => paraNumero(n.tempo) !== null);

  const mudar = (chave: number, campo: keyof NotaForm, valor: string | boolean) => setNotas((ns) => ns.map((n) => (n.chave === chave ? { ...n, [campo]: valor } : n)));
  // Nova nota já vem com a OC da anterior (o comum é várias NFs da mesma compra).
  // Ao passar de uma para duas notas, o tempo já digitado na previsão vai para a primeira nota.
  const adicionar = () =>
    setNotas((ns) => {
      const base = ns.length === 1 && !ns[0].tempo ? [{ ...ns[0], tempo: previsao }] : ns;
      return [...base, notaVazia({ ordemCompra: ns.at(-1)?.ordemCompra ?? '' })];
    });
  // Voltando a uma nota só, o tempo dela volta a ser a previsão do agendamento.
  const remover = (chave: number) =>
    setNotas((ns) => {
      if (ns.length <= 1) return ns;
      const resto = ns.filter((n) => n.chave !== chave);
      if (resto.length === 1 && resto[0].tempo) setPrevisao(resto[0].tempo);
      return resto;
    });

  const convertidas: Nota[] = notas.map((n) => ({
    ordemCompra: n.ordemCompra.trim(),
    nfNumero: n.nfNumero.trim() || null,
    tipoProduto: n.tipoProduto.trim(),
    quantidade: paraNumero(n.quantidade) ?? 0,
    pesoKg: paraNumero(n.pesoKg) ?? 0,
    xml: n.xml,
    previsaoMin: varias ? paraNumero(n.tempo) : paraNumero(previsao),
  }));
  const tot = totaisNotas(convertidas);

  const [salvando, setSalvando] = useState(false);
  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const fornecedor = texto(f.get('fornecedor'));
    const dataAgenda = texto(f.get('dataAgenda'));
    if (!dataAgenda) {
      setErro('Preencha a data agendada.');
      return;
    }
    // Campos obrigatórios dos Parâmetros (0066): o que não está marcado é opcional.
    const cabecalho: [CampoObrigatorio, boolean][] = [
      ['fornecedor', !!fornecedor],
      ['comprador', !!texto(f.get('comprador'))],
      ['dataContato', !!texto(f.get('dataContato'))],
      ['local', !!texto(f.get('local'))],
      ['previsaoMin', varias ? algumTempo : paraNumero(previsao) !== null],
      ['tipoVeiculo', !!texto(f.get('tipoVeiculo'))],
      ['tipoCarga', !!texto(f.get('tipoCarga'))],
      ['solicitante', !!texto(f.get('solicitante'))],
    ];
    const faltam = cabecalho.filter(([c, ok]) => ob.has(c) && !ok).map(([c]) => rotuloCampo(c));
    if (faltam.length) {
      setErro(`Preencha: ${faltam.join(', ')}.`);
      return;
    }
    for (const [i, n] of notas.entries()) {
      const campos: [CampoObrigatorio, boolean][] = [
        ['ordemCompra', !!n.ordemCompra.trim()],
        ['nfNumero', !!n.nfNumero.trim()],
        ['tipoProduto', !!n.tipoProduto.trim()],
        ['quantidade', paraNumero(n.quantidade) !== null],
        ['pesoKg', paraNumero(n.pesoKg) !== null],
        ['tempo', !varias || paraNumero(n.tempo) !== null],
        ['xml', n.xml],
      ];
      const falta = campos.filter(([c, ok]) => ob.has(c) && !ok).map(([c]) => rotuloCampo(c));
      if (falta.length) {
        setErro(`Nota ${i + 1}: preencha ${falta.join(', ')}.`);
        return;
      }
    }
    setSalvando(true);
    try {
      await onSalvar({
      id: a?.id ?? proximoId,
      senha: a?.senha ?? novaSenha(senhasUsadas),
      dataAgenda,
      dataContato: texto(f.get('dataContato')) || hoje,
      fornecedor,
      comprador: texto(f.get('comprador')),
      tipoVeiculo: texto(f.get('tipoVeiculo')),
      tipoCarga: texto(f.get('tipoCarga')),
      local: texto(f.get('local')),
      // Várias notas: a previsão é a soma dos tempos das notas (é o que entra no portão e no dia).
      previsaoMin: varias ? (algumTempo ? somaTempos : null) : paraNumero(previsao),
      notas: convertidas,
      solicitante: texto(f.get('solicitante')) || 'Vazio',
      solicitaOriginal: a?.solicitaOriginal ?? null,
      estado: a?.estado ?? 'agendado',
      estadoCarga: a?.estadoCarga ?? 'aguardando',
      recebimento: a?.recebimento ?? null,
      reagendamentos: a?.reagendamentos ?? [],
      });
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} noValidate>
      <header className={p.cab}>
        <h2>{a ? `Editar agendamento ${a.senha}` : 'Novo agendamento'}</h2>
        <button type="button" className={p.fechar} onClick={onFechar} aria-label="Fechar">
          <Close size={20} />
        </button>
      </header>

      <div className={p.corpo}>
        <datalist id="lista-fornecedores">
          {cadastros.fornecedores.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <datalist id="lista-produtos">
          {cadastros.tiposProduto.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>

        <fieldset className={s.secao}>
          <legend className="rotulo">Fornecedor</legend>
          <label className={s.inteira}>
            <span className={rot('fornecedor')}>Fornecedor</span>
            <input name="fornecedor" defaultValue={a?.fornecedor} list="lista-fornecedores" placeholder="Digite para buscar" autoFocus />
          </label>
          <label>
            <span className={rot('comprador')}>Comprador</span>
            <CampoLista nome="comprador" valor={a?.comprador} opcoes={cadastros.compradores} />
          </label>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Entrega</legend>
          <label>
            <span className={`rotulo ${s.obrigatorio}`}>Data agendada</span>
            <input name="dataAgenda" type="date" defaultValue={a?.dataAgenda ?? dataPadrao} />
          </label>
          <label>
            <span className={rot('dataContato')}>Data do contato</span>
            <input name="dataContato" type="date" defaultValue={a?.dataContato ?? hoje} />
          </label>
          <label>
            <span className={rot('local')}>Portão / local de recebimento</span>
            <CampoLista nome="local" valor={a?.local} opcoes={cadastros.locais} />
          </label>
          <label>
            <span className={rot('previsaoMin')}>{varias ? 'Previsão de descarga (soma das notas)' : 'Previsão de descarga (min)'}</span>
            {varias ? (
              <input value={algumTempo ? String(somaTempos) : ''} readOnly placeholder="Preencha o tempo de cada nota" title="Soma dos tempos das notas" />
            ) : (
              <input name="previsaoMin" value={previsao} onChange={(e) => setPrevisao(e.target.value)} inputMode="numeric" />
            )}
          </label>
          <label>
            <span className={rot('tipoVeiculo')}>Tipo de veículo</span>
            <CampoLista nome="tipoVeiculo" valor={a?.tipoVeiculo} opcoes={cadastros.tiposVeiculo} />
          </label>
          <label>
            <span className={rot('tipoCarga')}>Tipo de carga</span>
            <CampoLista nome="tipoCarga" valor={a?.tipoCarga} opcoes={cadastros.tiposCarga} />
          </label>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Notas fiscais ({notas.length})</legend>
          <div className={s.notasCaixa}>
            {/* Colunas proporcionais: a tabela sempre cabe na largura do painel, sem rolar para o lado. */}
            <table className={`${s.notas} ${s.notasForm}`}>
              <colgroup>
                <col style={{ width: 22 }} />
                <col style={{ width: varias ? '13%' : '15%' }} />
                <col style={{ width: varias ? '14%' : '16%' }} />
                <col />
                <col style={{ width: '11%' }} />
                <col style={{ width: '12%' }} />
                {varias && <col style={{ width: '11%' }} />}
                <col style={{ width: 34 }} />
                <col style={{ width: 30 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>#</th>
                  <th className={obTh('ordemCompra')}>OC</th>
                  <th className={obTh('nfNumero')}>NF</th>
                  <th className={obTh('tipoProduto')}>Produto</th>
                  <th data-num className={obTh('quantidade')}>
                    Vol.
                  </th>
                  <th data-num className={obTh('pesoKg')}>
                    Peso (kg)
                  </th>
                  {varias && (
                    <th data-num className={obTh('tempo')} title="Tempo para descarregar esta nota">
                      Tempo (min)
                    </th>
                  )}
                  <th className={obTh('xml')} title={ob.has('xml') ? 'XML recebido (obrigatório)' : 'XML recebido'}>
                    XML
                  </th>
                  <th aria-label="Remover"></th>
                </tr>
              </thead>
              <tbody>
                {notas.map((n, i) => (
                  <tr key={n.chave}>
                    <td className="mono">{i + 1}</td>
                    <td>
                      <input value={n.ordemCompra} onChange={(e) => mudar(n.chave, 'ordemCompra', e.target.value)} inputMode="numeric" className="mono" aria-label={`OC da nota ${i + 1}`} />
                    </td>
                    <td>
                      <input value={n.nfNumero} onChange={(e) => mudar(n.chave, 'nfNumero', e.target.value)} inputMode="numeric" className="mono" aria-label={`NF da nota ${i + 1}`} />
                    </td>
                    <td>
                      <input value={n.tipoProduto} onChange={(e) => mudar(n.chave, 'tipoProduto', e.target.value)} list="lista-produtos" aria-label={`Produto da nota ${i + 1}`} />
                    </td>
                    <td>
                      <input value={n.quantidade} onChange={(e) => mudar(n.chave, 'quantidade', e.target.value)} inputMode="numeric" className="mono" style={{ textAlign: 'right' }} aria-label={`Volumes da nota ${i + 1}`} />
                    </td>
                    <td>
                      <input value={n.pesoKg} onChange={(e) => mudar(n.chave, 'pesoKg', e.target.value)} inputMode="decimal" className="mono" style={{ textAlign: 'right' }} aria-label={`Peso da nota ${i + 1}`} />
                    </td>
                    {varias && (
                      <td>
                        <input value={n.tempo} onChange={(e) => mudar(n.chave, 'tempo', e.target.value)} inputMode="numeric" className="mono" style={{ textAlign: 'right' }} aria-label={`Tempo para descarregar a nota ${i + 1} (min)`} />
                      </td>
                    )}
                    <td style={{ textAlign: 'center' }}>
                      <input type="checkbox" checked={n.xml} onChange={(e) => mudar(n.chave, 'xml', e.target.checked)} aria-label={`XML da nota ${i + 1} recebido`} style={{ accentColor: 'var(--teal-700)' }} />
                    </td>
                    <td>
                      <button type="button" className={s.removerNota} onClick={() => remover(n.chave)} disabled={notas.length === 1} aria-label={`Remover nota ${i + 1}`} title="Remover nota">
                        <TrashCan size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {notas.length > 1 && (
                <tfoot>
                  <tr>
                    <td colSpan={4}>Total</td>
                    <td data-num>{fmtNum(tot.volumes)}</td>
                    <td data-num>{fmtNum(tot.pesoKg, 2)}</td>
                    {varias && <td data-num>{algumTempo ? somaTempos : '—'}</td>}
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div className={s.inteira}>
            <button type="button" className={p.botao} onClick={adicionar}>
              <Add size={16} /> Adicionar nota
            </button>
            <span className={p.dica} style={{ marginTop: 4 }}>
              Várias notas do mesmo fornecedor no mesmo carro ficam no mesmo agendamento. Cada nota é uma linha no Agendamento diário e tem o seu tempo para descarregar; a soma é a previsão do agendamento (tempo do portão e do dia).
            </span>
          </div>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Quem solicitou</legend>
          <datalist id="lista-solicitantes">
            {cadastros.solicitantes.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          <label className={s.inteira}>
            <span className={rot('solicitante')}>Solicitado por</span>
            <input name="solicitante" defaultValue={a?.solicitante ?? ''} list="lista-solicitantes" placeholder="Escolha da lista ou digite um nome novo" />
            {a?.solicitaOriginal && <span className={p.dica}>No sistema antigo: "{a.solicitaOriginal}"</span>}
          </label>
        </fieldset>

        <p className={p.dica}>
          Os campos sugerem as opções dos Parâmetros; um valor novo digitado entra na lista sozinho ao salvar.{!a && ' A senha de 5 dígitos para o fornecedor é gerada ao salvar.'}
        </p>
      </div>

      <footer className={p.rodape}>
        {erro && (
          <div className={p.erro}>
            <WarningAlt size={16} /> {erro}
          </div>
        )}
        <div className={p.botoes}>
          <button type="button" className={p.botao} onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className={p.botaoPrim} disabled={salvando}>
            {salvando ? 'Salvando...' : a ? 'Salvar alterações' : 'Criar agendamento'}
          </button>
        </div>
      </footer>
    </form>
  );
}
