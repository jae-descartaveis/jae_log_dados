'use client';

import { Add, Close, TrashCan, WarningAlt } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { fmtNum, NOME_CANAL, NOME_SOLICITANTE, novaSenha, totaisNotas } from '@/lib/agendamento/regras';
import type { Agendamento, Cadastros, Canal, Nota, Solicitante } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

/** Nota em edição: campos numéricos como texto (aceita vírgula). */
interface NotaForm {
  chave: number;
  ordemCompra: string;
  nfNumero: string;
  nfValor: string;
  tipoProduto: string;
  quantidade: string;
  pesoKg: string;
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
  nfValor: '',
  tipoProduto: '',
  quantidade: '',
  pesoKg: '',
  xml: false,
  ...base,
});
const deNota = (n: Nota): NotaForm =>
  notaVazia({
    ordemCompra: n.ordemCompra,
    nfNumero: n.nfNumero ?? '',
    nfValor: paraTexto(n.nfValor),
    tipoProduto: n.tipoProduto,
    quantidade: paraTexto(n.quantidade),
    pesoKg: n.pesoKg ? paraTexto(n.pesoKg) : '',
    xml: n.xml,
  });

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
  onFechar,
  onSalvar,
}: {
  inicial: Agendamento | null;
  cadastros: Cadastros;
  hoje: string;
  dataPadrao: string;
  proximoId: number;
  senhasUsadas: string[];
  onFechar: () => void;
  onSalvar: (a: Agendamento) => void;
}) {
  const a = inicial;
  const [erro, setErro] = useState<string | null>(null);
  const [notas, setNotas] = useState<NotaForm[]>(() => (a ? a.notas.map(deNota) : [notaVazia()]));

  const mudar = (chave: number, campo: keyof NotaForm, valor: string | boolean) => setNotas((ns) => ns.map((n) => (n.chave === chave ? { ...n, [campo]: valor } : n)));
  // Nova nota já vem com a OC da anterior (o comum é várias NFs da mesma compra).
  const adicionar = () => setNotas((ns) => [...ns, notaVazia({ ordemCompra: ns.at(-1)?.ordemCompra ?? '' })]);
  const remover = (chave: number) => setNotas((ns) => (ns.length > 1 ? ns.filter((n) => n.chave !== chave) : ns));

  const convertidas: Nota[] = notas.map((n) => ({
    ordemCompra: n.ordemCompra.trim(),
    nfNumero: n.nfNumero.trim() || null,
    nfValor: paraNumero(n.nfValor),
    tipoProduto: n.tipoProduto.trim(),
    quantidade: paraNumero(n.quantidade) ?? 0,
    pesoKg: paraNumero(n.pesoKg) ?? 0,
    xml: n.xml,
  }));
  const tot = totaisNotas(convertidas);

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const fornecedor = texto(f.get('fornecedor'));
    const dataAgenda = texto(f.get('dataAgenda'));
    const incompleta = notas.findIndex((n) => !n.ordemCompra.trim() || paraNumero(n.quantidade) === null);
    if (!fornecedor || !dataAgenda) {
      setErro('Preencha o fornecedor e a data agendada.');
      return;
    }
    if (incompleta >= 0) {
      setErro(`Nota ${incompleta + 1}: informe a ordem de compra e os volumes.`);
      return;
    }
    onSalvar({
      id: a?.id ?? proximoId,
      senha: a?.senha ?? novaSenha(senhasUsadas),
      dataAgenda,
      dataContato: texto(f.get('dataContato')) || hoje,
      fornecedor,
      comprador: texto(f.get('comprador')),
      tipoVeiculo: texto(f.get('tipoVeiculo')),
      tipoCarga: texto(f.get('tipoCarga')),
      local: texto(f.get('local')),
      previsaoMin: paraNumero(texto(f.get('previsaoMin'))),
      notas: convertidas,
      solicitante: texto(f.get('solicitante')) as Solicitante,
      canal: texto(f.get('canal')) as Canal,
      estado: a?.estado ?? 'agendado',
      estadoCarga: a?.estadoCarga ?? 'aguardando',
      recebimento: a?.recebimento ?? null,
      reagendamentos: a?.reagendamentos ?? [],
    });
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
            <span className={`rotulo ${s.obrigatorio}`}>Fornecedor</span>
            <input name="fornecedor" defaultValue={a?.fornecedor} list="lista-fornecedores" placeholder="Digite para buscar" autoFocus />
          </label>
          <label>
            <span className="rotulo">Comprador</span>
            <select name="comprador" defaultValue={a?.comprador ?? cadastros.compradores[0]}>
              {cadastros.compradores.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Entrega</legend>
          <label>
            <span className={`rotulo ${s.obrigatorio}`}>Data agendada</span>
            <input name="dataAgenda" type="date" defaultValue={a?.dataAgenda ?? dataPadrao} />
          </label>
          <label>
            <span className="rotulo">Data do contato</span>
            <input name="dataContato" type="date" defaultValue={a?.dataContato ?? hoje} />
          </label>
          <label>
            <span className="rotulo">Portão / local de recebimento</span>
            <select name="local" defaultValue={a?.local ?? cadastros.locais[0]}>
              {cadastros.locais.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="rotulo">Previsão de descarga (min)</span>
            <input name="previsaoMin" defaultValue={a?.previsaoMin ?? ''} inputMode="numeric" />
          </label>
          <label>
            <span className="rotulo">Tipo de veículo</span>
            <select name="tipoVeiculo" defaultValue={a?.tipoVeiculo ?? cadastros.tiposVeiculo[0]}>
              {cadastros.tiposVeiculo.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="rotulo">Tipo de carga</span>
            <select name="tipoCarga" defaultValue={a?.tipoCarga ?? cadastros.tiposCarga[0]}>
              {cadastros.tiposCarga.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Notas fiscais ({notas.length})</legend>
          <div className={s.notasCaixa}>
            <table className={s.notas}>
              <thead>
                <tr>
                  <th>#</th>
                  <th className={s.obrigatorio}>OC</th>
                  <th>NF</th>
                  <th>Produto</th>
                  <th data-num className={s.obrigatorio}>
                    Vol.
                  </th>
                  <th data-num>Peso (kg)</th>
                  <th data-num>Valor (R$)</th>
                  <th title="XML recebido">XML</th>
                  <th aria-label="Remover"></th>
                </tr>
              </thead>
              <tbody>
                {notas.map((n, i) => (
                  <tr key={n.chave}>
                    <td className="mono">{i + 1}</td>
                    <td style={{ minWidth: 70 }}>
                      <input value={n.ordemCompra} onChange={(e) => mudar(n.chave, 'ordemCompra', e.target.value)} inputMode="numeric" className="mono" aria-label={`OC da nota ${i + 1}`} />
                    </td>
                    <td style={{ minWidth: 70 }}>
                      <input value={n.nfNumero} onChange={(e) => mudar(n.chave, 'nfNumero', e.target.value)} inputMode="numeric" className="mono" aria-label={`NF da nota ${i + 1}`} />
                    </td>
                    <td style={{ minWidth: 110 }}>
                      <input value={n.tipoProduto} onChange={(e) => mudar(n.chave, 'tipoProduto', e.target.value)} list="lista-produtos" aria-label={`Produto da nota ${i + 1}`} />
                    </td>
                    <td style={{ minWidth: 54 }}>
                      <input value={n.quantidade} onChange={(e) => mudar(n.chave, 'quantidade', e.target.value)} inputMode="numeric" className="mono" style={{ textAlign: 'right' }} aria-label={`Volumes da nota ${i + 1}`} />
                    </td>
                    <td style={{ minWidth: 70 }}>
                      <input value={n.pesoKg} onChange={(e) => mudar(n.chave, 'pesoKg', e.target.value)} inputMode="decimal" className="mono" style={{ textAlign: 'right' }} aria-label={`Peso da nota ${i + 1}`} />
                    </td>
                    <td style={{ minWidth: 76 }}>
                      <input value={n.nfValor} onChange={(e) => mudar(n.chave, 'nfValor', e.target.value)} inputMode="decimal" className="mono" style={{ textAlign: 'right' }} aria-label={`Valor da nota ${i + 1}`} />
                    </td>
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
                    <td data-num>{tot.temValor ? fmtNum(tot.valor, 2) : '—'}</td>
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
              Várias notas do mesmo fornecedor no mesmo carro ficam no mesmo agendamento. Cada nota é uma linha no Agendamento diário.
            </span>
          </div>
        </fieldset>

        <fieldset className={s.secao}>
          <legend className="rotulo">Quem solicitou</legend>
          <label>
            <span className="rotulo">Solicitado por</span>
            <select name="solicitante" defaultValue={a?.solicitante ?? 'fornecedor'}>
              {(Object.keys(NOME_SOLICITANTE) as Solicitante[]).map((k) => (
                <option key={k} value={k}>
                  {NOME_SOLICITANTE[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="rotulo">Canal</span>
            <select name="canal" defaultValue={a?.canal ?? 'whatsapp'}>
              {(Object.keys(NOME_CANAL) as Canal[]).map((k) => (
                <option key={k} value={k}>
                  {NOME_CANAL[k]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        {!a && <p className={p.dica}>A senha de 5 dígitos para o fornecedor é gerada ao salvar.</p>}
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
          <button type="submit" className={p.botaoPrim}>
            {a ? 'Salvar alterações' : 'Criar agendamento'}
          </button>
        </div>
      </footer>
    </form>
  );
}
