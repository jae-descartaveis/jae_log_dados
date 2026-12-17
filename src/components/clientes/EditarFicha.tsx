'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { executarAcao } from '@/app/(clientes)/clientes/acoes';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { lerMoeda, type Entrega, type Referencia, type Solicitacao, type Telefone } from '@/lib/clientes/tipos';
import { CamposEntrega, CamposPagamento, CamposReferencias, CamposTelefones, REFERENCIAS_INICIAIS, TELEFONES_INICIAIS, referenciasPreenchidas, telefonesPreenchidos, textoCondicao } from './CamposFicha';
import s from './clientes.module.css';

/**
 * Editar a ficha (pedido de 17/12/2026, cli_editar_dados na 0078): só o perfil Cadastro, de No Fiscal até Aprovada.
 * Corrige o que a vendedora mandou, inclusive o que veio da Receita (para a vendedora fica travado). O banco valida igual
 * à abertura e grava no histórico quais campos mudaram.
 */
export function EditarFicha({ sol, fechar }: { sol: Solicitacao; fechar: () => void }) {
  const router = useRouter();
  const [telefones, setTelefones] = useState<Telefone[]>(
    sol.telefones.length
      ? sol.telefones
      : ([sol.telefone && { numero: sol.telefone, tipo: 'Comercial' }, sol.whatsapp && { numero: sol.whatsapp, tipo: 'WhatsApp' }].filter(Boolean) as Telefone[]).concat(
          sol.telefone || sol.whatsapp ? [] : TELEFONES_INICIAIS,
        ),
  );
  const [referencias, setReferencias] = useState<Referencia[]>(sol.referencias.length ? sol.referencias : REFERENCIAS_INICIAIS);
  const [entrega, setEntrega] = useState<Entrega | null>(sol.entrega);
  const [modo, setModo] = useState(sol.modoSolicitado);
  const [prazo, setPrazo] = useState(sol.prazoSolicitado);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '');
    const limite = lerMoeda(v('limite'));
    const mensal = lerMoeda(v('mensal'));
    if (limite === null || Number.isNaN(limite)) return setErro('Informe o limite de crédito solicitado (0,00 para venda só à vista).');
    if (mensal !== null && Number.isNaN(mensal)) return setErro('A compra mensal prevista deve ter só números.');
    const refs = referenciasPreenchidas(referencias);
    if (refs.some((x) => !x.empresa || !x.telefone)) return setErro('Referência comercial: informe a empresa e o telefone.');
    const dados = {
      razao: v('razao'),
      fantasia: v('fantasia'),
      fundacao: v('fundacao'),
      inscricao_estadual: v('inscricao_estadual'),
      inscricao_municipal: v('inscricao_municipal'),
      ramo: v('ramo'),
      email_cliente: v('email'),
      email_nfe: v('email_nfe'),
      contato: v('contato'),
      cep: v('cep'),
      logradouro: v('logradouro'),
      endereco_numero: v('endereco_numero'),
      complemento: v('complemento'),
      bairro: v('bairro'),
      cidade: v('cidade'),
      uf: v('uf').trim().toUpperCase(),
      observacoes: v('obs'),
      limite_solicitado: limite,
      compra_mensal: mensal,
      telefones: telefonesPreenchidos(telefones),
      // Sem telefone nenhum: limpa também as colunas antigas (senão o banco remonta a lista a partir delas).
      telefone: '',
      whatsapp: '',
      referencias: refs,
      entrega,
      modo_solicitado: modo,
      prazo_solicitado: prazo,
      condicao_solicitada: modo || prazo ? textoCondicao(modo, prazo) : sol.condicaoSolicitada,
    };
    setOcupado(true);
    try {
      const r = await chamarAcao(() => executarAcao(sol.id, { tipo: 'editar', dados }));
      if (!r.ok) return setErro(r.erro);
      router.refresh();
      fechar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro inesperado.');
    } finally {
      setOcupado(false);
    }
  }

  const texto = (nome: string, rotulo: string, valor: string, max: number, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className={s.campo}>
      {rotulo}
      <input name={nome} defaultValue={valor} maxLength={max} {...extra} />
    </label>
  );

  return (
    <form className={s.formAcao} onSubmit={salvar} noValidate>
      <strong>Editar ficha</strong>
      <p className={s.sub}>Corrige os dados da solicitação. O que mudar fica registrado no histórico.</p>
      <div className={s.grade2}>
        {texto('razao', sol.tipo === 'PF' ? 'Nome completo' : 'Razão social', sol.razao, 150)}
        {texto('fantasia', 'Nome fantasia', sol.fantasia, 100)}
        {texto('fundacao', sol.tipo === 'PF' ? 'Data de nascimento' : 'Data de fundação', sol.fundacao, 10, { type: 'date' })}
        {texto('inscricao_estadual', 'Inscrição estadual', sol.inscricaoEstadual, 20)}
        {texto('inscricao_municipal', 'Inscrição municipal', sol.inscricaoMunicipal, 20)}
        {texto('ramo', 'Ramo de atividade', sol.ramo, 80)}
        {texto('cep', 'CEP', sol.cep, 9, { inputMode: 'numeric' })}
        {texto('logradouro', 'Logradouro', sol.logradouro, 120)}
        {texto('endereco_numero', 'Número', sol.enderecoNumero, 10)}
        {texto('complemento', 'Complemento', sol.complemento, 60)}
        {texto('bairro', 'Bairro', sol.bairro, 60)}
        {texto('cidade', 'Cidade', sol.cidade, 80)}
        {texto('uf', 'Estado (UF)', sol.uf, 2)}
        {texto('contato', 'Nome do contato', sol.contato, 80)}
        {texto('email', 'E-mail do cliente', sol.emailCliente, 120, { type: 'email' })}
        {texto('email_nfe', 'E-mail para envio da NF-e', sol.emailNfe, 120, { type: 'email' })}
        <CamposPagamento modo={modo} prazo={prazo} mudarModo={setModo} mudarPrazo={setPrazo} opcional />
        <label className={s.campo}>
          Limite de crédito solicitado (R$)
          <CampoMoeda name="limite" valor={sol.limiteSolicitado} />
        </label>
        <label className={s.campo}>
          Compra mensal prevista (R$)
          <CampoMoeda name="mensal" valor={sol.compraMensal} placeholder="0,00" />
        </label>
      </div>
      <CamposEntrega valor={entrega} mudar={setEntrega} />
      <CamposTelefones valor={telefones.length ? telefones : TELEFONES_INICIAIS} mudar={setTelefones} />
      <CamposReferencias valor={referencias} mudar={setReferencias} obrigatorio={sol.tipo === 'PJ'} />
      <label className={s.campo}>
        Observações do vendedor
        <textarea name="obs" defaultValue={sol.observacoes} maxLength={1500} />
      </label>
      {erro && <div className={s.erro}>{erro}</div>}
      <div className={s.acoes}>
        <button type="submit" className={s.botaoPrim} disabled={ocupado}>
          {ocupado ? 'Salvando...' : 'Salvar ficha'}
        </button>
        <button type="button" className={s.botao} onClick={fechar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
