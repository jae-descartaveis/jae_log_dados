'use client';

import { Close, WarningAlt } from '@carbon/icons-react';
import { useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { NOME_CANAL, NOME_SOLICITANTE, novaSenha } from '@/lib/agendamento/regras';
import type { Agendamento, Cadastros, Canal, Solicitante } from '@/lib/agendamento/tipos';
import s from './agendamento.module.css';

const numero = (v: FormDataEntryValue | null) => {
  const t = String(v ?? '').trim().replace(/\./g, '').replace(',', '.');
  return t === '' ? null : Number(t);
};
const texto = (v: FormDataEntryValue | null) => String(v ?? '').trim();

/**
 * Novo agendamento / edição. Os campos são os da tela atual, agrupados pelo que o operador tem em mãos:
 * o pedido (OC), a entrega combinada, a carga (NF) e quem pediu.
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
  const [erro, setErro] = useState<string | null>(null);
  const a = inicial;

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const quantidade = numero(f.get('quantidade'));
    const ordemCompra = texto(f.get('ordemCompra'));
    const fornecedor = texto(f.get('fornecedor'));
    const dataAgenda = texto(f.get('dataAgenda'));
    if (!ordemCompra || !fornecedor || !dataAgenda || quantidade === null) {
      setErro('Preencha os campos obrigatórios: ordem de compra, fornecedor, data agendada e volumes.');
      return;
    }
    onSalvar({
      id: a?.id ?? proximoId,
      senha: a?.senha ?? novaSenha(senhasUsadas),
      dataAgenda,
      dataContato: texto(f.get('dataContato')) || hoje,
      fornecedor,
      comprador: texto(f.get('comprador')),
      ordemCompra,
      tipoProduto: texto(f.get('tipoProduto')),
      tipoVeiculo: texto(f.get('tipoVeiculo')),
      tipoCarga: texto(f.get('tipoCarga')),
      local: texto(f.get('local')),
      quantidade,
      pesoKg: numero(f.get('pesoKg')) ?? 0,
      previsaoMin: numero(f.get('previsaoMin')),
      nfNumero: texto(f.get('nfNumero')) || null,
      nfValor: numero(f.get('nfValor')),
      xml: f.get('xml') === 'on',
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
          <legend className="rotulo">Pedido</legend>
          <label>
            <span className={`rotulo ${s.obrigatorio}`}>Ordem de compra</span>
            <input name="ordemCompra" defaultValue={a?.ordemCompra} inputMode="numeric" className="mono" autoFocus />
          </label>
          <label>
            <span className="rotulo">Comprador</span>
            <select name="comprador" defaultValue={a?.comprador ?? cadastros.compradores[0]}>
              {cadastros.compradores.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className={s.inteira}>
            <span className={`rotulo ${s.obrigatorio}`}>Fornecedor</span>
            <input name="fornecedor" defaultValue={a?.fornecedor} list="lista-fornecedores" placeholder="Digite para buscar" />
          </label>
          <label className={s.inteira}>
            <span className="rotulo">Tipo de produto</span>
            <input name="tipoProduto" defaultValue={a?.tipoProduto} list="lista-produtos" />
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
            <span className="rotulo">Local de recebimento</span>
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
          <legend className="rotulo">Carga e nota fiscal</legend>
          <label>
            <span className={`rotulo ${s.obrigatorio}`}>Volumes</span>
            <input name="quantidade" defaultValue={a?.quantidade ?? ''} inputMode="numeric" className="mono" />
          </label>
          <label>
            <span className="rotulo">Peso (kg)</span>
            <input name="pesoKg" defaultValue={a?.pesoKg ? String(a.pesoKg).replace('.', ',') : ''} inputMode="decimal" className="mono" />
          </label>
          <label>
            <span className="rotulo">Número da NF</span>
            <input name="nfNumero" defaultValue={a?.nfNumero ?? ''} inputMode="numeric" className="mono" />
          </label>
          <label>
            <span className="rotulo">Valor da NF (R$)</span>
            <input name="nfValor" defaultValue={a?.nfValor !== null && a?.nfValor !== undefined ? String(a.nfValor).replace('.', ',') : ''} inputMode="decimal" className="mono" />
          </label>
          <label className={`${p.check} ${s.inteira}`}>
            <input type="checkbox" name="xml" defaultChecked={a?.xml ?? false} />
            XML da nota recebido
          </label>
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
