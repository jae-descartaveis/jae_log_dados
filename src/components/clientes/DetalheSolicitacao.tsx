'use client';

import { Add, ArrowLeft, Attachment, Close } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { abrirArquivo, excluirSolicitacao, executarAcao, linkRoboSig, type TipoAcao } from '@/app/(clientes)/clientes/acoes';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { ClienteSig, VendedorSig } from '@/lib/clientes/consultas';
import {
  ATIVIDADES,
  FIXOS_SIG,
  GRUPOS_CLIENTES,
  MODOS_COBRANCA,
  PRAZOS_PAGAMENTO,
  SIM_NAO,
  TIPO_SAIDA_PADRAO,
  contribuintePorIE,
  descricaoGrupo,
  descricaoModo,
  descricaoPrazo,
  rotuloOpcao,
  tarifaBancaria,
} from '@/lib/clientes/opcoesSig';
import { textoCondicao } from './CamposFicha';
import { EditarFicha } from './EditarFicha';
import { enviarArquivos } from '@/lib/clientes/enviarArquivos';
import {
  EXTENSOES,
  NOME_ESTADO_DOC,
  NOME_ETAPA,
  NOME_MOTIVO,
  NOME_PERFIL,
  OUTROS,
  cidadeUf,
  codigo,
  concluida,
  dataCurta,
  dataHora,
  enderecoTexto,
  fmtCep,
  emAberto,
  fmtDoc,
  lerMoeda,
  moeda,
  prazosGuarda,
  tituloDocumento,
  vendedorPodeAnexar,
  type Arquivo,
  type DocumentoAdicional,
  type EstadoDocumento,
  type EventoHistorico,
  type GrupoPorRaiz,
  type Perfil,
  type Solicitacao,
} from '@/lib/clientes/tipos';
import type { Analise } from '@/lib/clientes/credito/tipos';
import { PainelAgente } from './PainelAgente';
import s from './clientes.module.css';

const comDescricao = (rot: string, desc: string) => (desc ? `${rot} (${desc})` : rot);

const ACEITOS = EXTENSOES.map((e) => `.${e}`).join(',');
const ESTADOS: EstadoDocumento[] = ['falta', 'recebido', 'ok', 'na'];

type Form = 'aprovar' | 'pedir' | 'recusar' | 'cadastrado' | 'reabrir' | 'responder' | 'editar' | null;

/** Etapas em que o cadastro edita a ficha (cli_editar_dados, 0078). */
const EDITAVEL = ['fiscal', 'recebida', 'em_analise', 'aguardando_documentos', 'aprovada'];

/** Executa uma ação do fluxo e recarrega a página; devolve o erro (vazio se deu certo). */
function useAcao(id: string) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [ocupado, setOcupado] = useState(false);
  const rodar = async (a: TipoAcao): Promise<string> => {
    setOcupado(true);
    try {
      const r = await chamarAcao(() => executarAcao(id, a));
      if (!r.ok) return r.erro;
      iniciar(() => router.refresh());
      return '';
    } catch (e) {
      return e instanceof Error ? e.message : 'Erro inesperado.';
    } finally {
      setOcupado(false);
    }
  };
  return { rodar, ocupado: ocupado || pendente };
}

export function DetalheSolicitacao({
  sol,
  perfil,
  euId,
  parecer,
  estados,
  arquivos,
  historico,
  adicionais,
  docsDaLista,
  aviso,
  sig,
  vendedores = [],
  grupoRaiz = null,
  podeArquivo = false,
  analise = null,
}: {
  sol: Solicitacao;
  perfil: Perfil;
  euId: string;
  parecer: string;
  estados: Record<string, EstadoDocumento>;
  arquivos: Arquivo[];
  historico: EventoHistorico[];
  adicionais: DocumentoAdicional[];
  /** Documentos ativos da lista exigida para o tipo do cliente. */
  docsDaLista: string[];
  aviso: { tipo: 'ok' | 'erro'; texto: string } | null;
  /** Busca do CNPJ/CPF no SIG feita ao abrir a página (só para aprovada). */
  sig: { existente: ClienteSig | null; erro: string } | null;
  /** Vendedores do SIG para a aprovação (vazio: o código é digitado). */
  vendedores?: VendedorSig[];
  /** Clientes do SIG com a mesma raiz de CNPJ num grupo (0070), para a aprovação. */
  grupoRaiz?: GrupoPorRaiz | null;
  /** Cadastro ou administrador do portal (0062): abre documento de concluída e guarda/libera o descarte. */
  podeArquivo?: boolean;
  /** Última análise do agente de crédito (0069); só chega para cadastro e consulta. */
  analise?: Analise | null;
}) {
  const cad = perfil === 'cadastro';
  const vend = perfil === 'vendedor';
  const aberta = emAberto(sol.etapa);
  // Lista do tipo + incluídos na solicitação + o que já tem marcação ou arquivo com outro nome (ex.: documento tirado
  // da lista depois) + Outros.
  const nomes = [...docsDaLista];
  for (const a of adicionais) if (!nomes.includes(a.nome)) nomes.push(a.nome);
  for (const n of [...Object.keys(estados), ...arquivos.map((a) => a.documento)]) if (n !== OUTROS && !nomes.includes(n)) nomes.push(n);
  const naoConferidos = nomes.filter((n) => estados[n] !== 'ok' && estados[n] !== 'na').length;

  return (
    <div className={s.pagina}>
      <Link href="/clientes" className={s.voltar}>
        <ArrowLeft size={16} /> Voltar para as solicitações
      </Link>
      {aviso && <div className={aviso.tipo === 'ok' ? s.ok : s.erro}>{aviso.texto}</div>}

      <section className={s.bloco}>
        <div className={s.cabDetalhe}>
          <div>
            <div className={s.codigo}>
              {codigo(sol.numero)} · {sol.tipo === 'PF' ? 'Pessoa física' : 'Empresa'}
            </div>
            <h1 className={s.nomeCliente}>
              {sol.razao}
              {sol.motivo !== 'novo' && (
                <span className={s.tag} title={sol.vendedorSigAnterior ? `No SIG com a vendedora ${sol.vendedorSigAnterior}` : undefined}>
                  {NOME_MOTIVO[sol.motivo]} {sol.codigoSigAnterior}
                </span>
              )}
            </h1>
            <div className={s.sub}>
              <span className="mono">{fmtDoc(sol.doc)}</span>
              {sol.fantasia ? ` · ${sol.fantasia}` : ''} · {cidadeUf(sol)}
            </div>
            {sol.codigoSig && (
              <div style={{ marginTop: 6 }}>
                Código do cliente no SIG: <span className={s.codigoSig}>{sol.codigoSig}</span>
              </div>
            )}
          </div>
          <span className={s.etapa} data-etapa={sol.etapa}>
            {NOME_ETAPA[sol.etapa]}
          </span>
        </div>
        {sol.etapa === 'fiscal' && (
          <div className={s.faixa}>
            <b>No Fiscal</b>
            O Fiscal confere a Pessoa e o Tipo de contribuinte do SIG e libera. Depois a solicitação vai para o setor de cadastro.
          </div>
        )}
        {sol.etapa === 'aguardando_documentos' && (
          <div className={s.faixa} data-tom="amarelo">
            <b>Retornada. O cadastro pediu:</b>
            {sol.pendencia}
          </div>
        )}
        {(sol.etapa === 'aprovada' || sol.etapa === 'cadastrada_sig') && (
          <div className={s.faixa} data-tom="verde">
            <b>
              Limite de crédito aprovado: {moeda(sol.limiteAprovado)}
              {sol.limiteAprovado === 0 ? ' (venda só à vista)' : ''}
              {sol.condicaoAprovada ? ` · ${sol.condicaoAprovada}` : ''}
              {sol.sigModoCobranca ? ` · SIG: cobrança ${sol.sigModoCobranca}, prazo ${sol.sigPrazoPagamento}, vendedor ${sol.sigVendedor ?? ''}` : ''}
            </b>
            {sol.etapa === 'cadastrada_sig'
              ? `Cliente no SIG com o código ${sol.codigoSig}, liberado para pedido.${sol.cadastroAutomatico ? ' Encontrado automaticamente pelo CNPJ/CPF.' : ''}`
              : 'Aguardando o lançamento do cliente no SIG. Assim que ele for salvo no SIG, esta solicitação passa sozinha para Cadastrada no SIG.'}
          </div>
        )}
        {sol.etapa === 'recusada' && (
          <div className={s.faixa} data-tom="vermelho">
            <b>Cadastro recusado</b>
            {sol.motivoRecusa}
          </div>
        )}
      </section>

      <div className={s.colunas}>
        <div className={s.pilha}>
          {sol.etapa === 'aprovada' && sig && !vend && <SituacaoSig sig={sig} />}
          {!vend && (aberta || analise) && <PainelAgente solicitacaoId={sol.id} analise={analise} podeRodar={cad && aberta} />}
          <Acoes sol={sol} cad={cad} vend={vend} aberta={aberta && sol.etapa !== 'fiscal'} euId={euId} naoConferidos={naoConferidos} codigoSugerido={sig?.existente?.codigo ?? ''} vendedores={vendedores} grupoRaiz={grupoRaiz} />
          {cad && sol.etapa === 'aprovada' && <RoboSig id={sol.id} />}
          {cad && sol.etapa !== 'recusada' && <FichaSig sol={sol} />}
          <Documentos sol={sol} cad={cad} vend={vend} aberta={aberta} podeAbrir={!vend && (podeArquivo || !concluida(sol.etapa))} nomes={nomes} adicionais={adicionais} estados={estados} arquivos={arquivos} />
          {podeArquivo && <Guarda sol={sol} />}
          {!vend && !podeArquivo && concluida(sol.etapa) && (
            <p className={s.sub}>Documentos e parecer de solicitação concluída ficam no Arquivo: só o setor de cadastro e os administradores abrem.</p>
          )}
          <section className={s.bloco}>
            <h2 className={s.blocoTitulo}>Dados da solicitação</h2>
            <dl className={s.dados}>
              <Dado rot="Vendedor" val={sol.vendedor} />
              <Dado rot="Aberta em" val={dataHora(sol.criadaEm)} />
              <Dado rot="Responsável no cadastro" val={sol.responsavel || 'Ainda sem responsável'} />
              <Dado rot="Limite solicitado" val={moeda(sol.limiteSolicitado)} />
              <Dado rot="Motivo" val={sol.motivo === 'novo' ? '' : `${NOME_MOTIVO[sol.motivo]} do código ${sol.codigoSigAnterior} do SIG${sol.vendedorSigAnterior ? ` (vendedora no SIG: ${sol.vendedorSigAnterior})` : ''}`} cheio />
              <Dado rot="Pagamento solicitado" val={sol.modoSolicitado || sol.prazoSolicitado ? textoCondicao(sol.modoSolicitado, sol.prazoSolicitado) : sol.condicaoSolicitada} />
              <Dado rot="Compra mensal prevista" val={sol.compraMensal === null ? '' : moeda(sol.compraMensal)} />
              <Dado rot="Ramo de atividade" val={sol.ramo} />
              <Dado rot="Contato" val={sol.contato} />
              <Dado rot="Telefones" val={sol.telefones.length ? sol.telefones.map((t) => `${t.numero} (${t.tipo})`).join(' · ') : [sol.telefone, sol.whatsapp && `${sol.whatsapp} (WhatsApp)`].filter(Boolean).join(' · ')} cheio />
              <Dado rot="E-mail do cliente" val={sol.emailCliente} />
              <Dado rot="E-mail para a NF-e" val={sol.emailNfe} />
              <Dado rot={sol.tipo === 'PF' ? 'Nascimento' : 'Fundação'} val={dataCurta(sol.fundacao)} />
              <Dado rot="Inscrição estadual" val={sol.inscricaoEstadual} />
              <Dado rot="Inscrição municipal" val={sol.inscricaoMunicipal} />
              <Dado rot={sol.dadosReceita ? 'Endereço (da Receita)' : 'Endereço'} val={[[sol.logradouro, sol.enderecoNumero].filter(Boolean).join(', '), sol.complemento, sol.bairro, cidadeUf(sol), fmtCep(sol.cep)].filter(Boolean).join(' · ')} cheio />
              <Dado rot="Endereço de entrega" val={sol.entrega ? enderecoTexto(sol.entrega) : ''} cheio />
              <Dado rot="Referências comerciais" val={sol.referencias.map((r) => `${r.empresa} (${r.telefone})`).join(' · ')} cheio />
              <Dado rot="Fiscal: Pessoa" val={sol.fiscalPessoa} />
              <Dado rot="Fiscal: Tipo de contribuinte" val={sol.fiscalContribuinte} />
              <Dado rot="Liberada pelo Fiscal em" val={sol.fiscalEm ? `${dataHora(sol.fiscalEm)}${sol.fiscalPor ? ` por ${sol.fiscalPor}` : ''}` : ''} />
              <Dado rot="Atividade (Receita)" val={sol.cnae} cheio />
              <Dado rot="Situação na Receita" val={sol.situacaoReceita} />
              <Dado rot="Decidida em" val={sol.decididaEm ? `${dataHora(sol.decididaEm)} por ${sol.decididaPor}` : ''} />
              <Dado rot="Cadastrada no SIG em" val={sol.cadastradaEm ? dataHora(sol.cadastradaEm) : ''} />
              <Dado rot="Observações do vendedor" val={sol.observacoes} cheio />
              {!vend && <Dado rot="Parecer interno do cadastro (o vendedor não vê)" val={parecer} cheio />}
            </dl>
          </section>
          {cad && <Excluir sol={sol} />}
        </div>
        {/* A vendedora só acompanha (17/12/2026): responde quando a solicitação volta para ela, não comenta. */}
        <Historico sol={sol} historico={historico} podeComentar={!vend} />
      </div>
    </div>
  );
}

function Dado({ rot, val, cheio }: { rot: string; val: string; cheio?: boolean }) {
  if (!val) return null;
  return (
    <div className={cheio ? s.cheio : undefined}>
      <dt>{rot}</dt>
      <dd>{val}</dd>
    </div>
  );
}

function Acoes({
  sol,
  cad,
  vend,
  aberta,
  euId,
  naoConferidos,
  codigoSugerido,
  vendedores,
  grupoRaiz,
}: {
  sol: Solicitacao;
  cad: boolean;
  vend: boolean;
  aberta: boolean;
  euId: string;
  naoConferidos: number;
  codigoSugerido: string;
  vendedores: VendedorSig[];
  grupoRaiz: GrupoPorRaiz | null;
}) {
  const { rodar, ocupado } = useAcao(sol.id);
  const [form, setForm] = useState<Form>(null);
  const [erro, setErro] = useState('');
  const abrir = (f: Form) => (setForm(f), setErro(''));
  const executar = async (a: TipoAcao) => {
    setErro('');
    const e = await rodar(a);
    if (e) setErro(e);
    else setForm(null);
  };

  const botoes: React.ReactNode[] = [];
  if (vend && sol.etapa === 'aguardando_documentos')
    botoes.push(
      <button key="resp" type="button" className={s.botaoPrim} onClick={() => abrir('responder')}>
        Responder ao cadastro
      </button>,
    );
  if (cad) {
    if (sol.etapa === 'recebida')
      botoes.push(
        <button key="ini" type="button" className={s.botaoPrim} disabled={ocupado} onClick={() => executar({ tipo: 'iniciar' })}>
          Iniciar análise
        </button>,
      );
    if (aberta) {
      botoes.push(
        <button key="apr" type="button" className={sol.etapa === 'recebida' ? s.botao : s.botaoPrim} onClick={() => abrir('aprovar')}>
          Aprovar e definir limite
        </button>,
        <button key="ped" type="button" className={s.botao} onClick={() => abrir('pedir')}>
          Pedir documentos ou correção
        </button>,
      );
      if (sol.responsavelId !== euId && sol.etapa !== 'recebida')
        botoes.push(
          <button key="ass" type="button" className={s.botao} disabled={ocupado} onClick={() => executar({ tipo: 'assumir' })}>
            Assumir esta solicitação
          </button>,
        );
      botoes.push(
        <button key="rec" type="button" className={s.botaoPerigo} onClick={() => abrir('recusar')}>
          Recusar
        </button>,
      );
    }
    if (sol.etapa === 'aprovada')
      botoes.push(
        <button key="sig" type="button" className={s.botaoPrim} onClick={() => abrir('cadastrado')}>
          Marcar como cadastrado no SIG
        </button>,
      );
    if (sol.etapa === 'aprovada' || sol.etapa === 'recusada')
      botoes.push(
        <button key="rea" type="button" className={s.botao} onClick={() => abrir('reabrir')}>
          Reabrir análise
        </button>,
      );
    // Editar a ficha (pedido de 17/12/2026): o cadastro corrige o que a vendedora mandou, inclusive o que veio da Receita.
    if (EDITAVEL.includes(sol.etapa))
      botoes.push(
        <button key="edi" type="button" className={s.botao} onClick={() => abrir('editar')}>
          Editar ficha
        </button>,
      );
  }
  if (!botoes.length) return null;

  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>{vend ? 'Responder a pendência' : 'Ações do cadastro'}</h2>
      {cad && sol.etapa === 'fiscal' && (
        <p className={s.sub} style={{ marginBottom: 10 }}>
          Aguardando o Fiscal liberar. A análise começa depois; a ficha já pode ser editada.
        </p>
      )}
      {vend && <p className={s.sub} style={{ marginBottom: 10 }}>Anexe o que falta em Documentos, logo abaixo, e depois avise o cadastro por aqui.</p>}
      <div className={s.acoes}>{botoes}</div>
      {form === 'editar' && <EditarFicha sol={sol} fechar={() => abrir(null)} />}
      {form && form !== 'editar' && (
        <FormAcao
          key={form}
          form={form}
          sol={sol}
          naoConferidos={naoConferidos}
          codigoSugerido={codigoSugerido}
          vendedores={vendedores}
          grupoRaiz={grupoRaiz}
          ocupado={ocupado}
          erro={erro}
          setErro={setErro}
          cancelar={() => abrir(null)}
          executar={executar}
        />
      )}
      {!form && erro && <div className={s.erro} style={{ marginTop: 10 }}>{erro}</div>}
    </section>
  );
}

const TEXTOS: Record<Exclude<Form, null | 'aprovar' | 'cadastrado' | 'editar'>, { titulo: string; dica: string; botao: string }> = {
  pedir: { titulo: 'O que o vendedor precisa enviar ou corrigir?', dica: 'Ex.: Falta a última alteração do contrato social. O comprovante de endereço está ilegível.', botao: 'Devolver ao vendedor' },
  responder: { titulo: 'O que foi enviado ou corrigido?', dica: 'Ex.: Anexei o contrato social atualizado e o comprovante de endereço.', botao: 'Enviar resposta' },
  recusar: { titulo: 'Motivo da recusa', dica: 'O vendedor vai ver este motivo.', botao: 'Recusar cadastro' },
  reabrir: { titulo: 'Reabrir análise', dica: 'Por que a solicitação está sendo reaberta? A decisão anterior é apagada.', botao: 'Reabrir' },
};

function FormAcao({
  form,
  sol,
  naoConferidos,
  codigoSugerido,
  vendedores,
  grupoRaiz,
  ocupado,
  erro,
  setErro,
  cancelar,
  executar,
}: {
  form: Exclude<Form, null | 'editar'>;
  sol: Solicitacao;
  naoConferidos: number;
  codigoSugerido: string;
  vendedores: VendedorSig[];
  grupoRaiz: GrupoPorRaiz | null;
  ocupado: boolean;
  erro: string;
  setErro: (e: string) => void;
  cancelar: () => void;
  executar: (a: TipoAcao) => void;
}) {
  const fichaAtual = sol.sigFicha;
  // Tipo de contribuinte: o Fiscal responde (0078); solicitação de antes, a sugestão pela inscrição estadual.
  const contribuinte = sol.fiscalContribuinte || fichaAtual.tipo_contribuinte || contribuintePorIE(sol.inscricaoEstadual).tipo;
  const [texto, setTexto] = useState('');

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '');
    if (form === 'aprovar') {
      const limite = lerMoeda(v('limite'));
      if (limite === null || Number.isNaN(limite)) return setErro('Informe o limite aprovado (use 0,00 para venda só à vista).');
      if (!v('modo')) return setErro('Escolha o modo de cobrança do SIG.');
      if (!v('prazo')) return setErro('Escolha o prazo de pagamento do SIG.');
      const vendedor = Number(v('vendedor').trim().match(/^\d{1,5}/)?.[0] ?? '');
      if (!vendedor) return setErro('Informe o código do vendedor no SIG.');
      if (!v('atividade')) return setErro('Escolha a atividade do cliente (aba Parâmetros do SIG).');
      // Grau de risco e CST o SIG preenche sozinho; Pessoa e Tipo de contribuinte vêm do Fiscal (17/12/2026).
      const ficha = {
        atividade: v('atividade'),
        isento_pis_cofins: v('isento_pis_cofins'),
        vencimento_limite: v('vencimento_limite'),
        grupo_clientes: v('grupo_clientes').trim().match(/^\d{1,5}/)?.[0] ?? v('grupo_clientes').trim(),
      };
      if (ficha.grupo_clientes && !/^[1-9]\d{0,4}$/.test(ficha.grupo_clientes)) return setErro('Grupo de clientes: informe o código do SIG (2 = VAGO, sem grupo).');
      return executar({ tipo: 'aprovar', limite, condicao: v('condicao'), parecer: v('parecer'), modo: v('modo'), prazo: v('prazo'), vendedor, ficha });
    }
    if (form === 'cadastrado') return executar({ tipo: 'cadastrado', codigoSig: v('codigo') });
    if (form === 'pedir') {
      const linhas = v('novos').split('\n').map((l) => l.trim()).filter(Boolean);
      const novos = linhas.map(tituloDocumento);
      if (novos.some((n) => !n)) return setErro('Cada documento novo deve ter de 2 a 80 caracteres, um por linha.');
      if (!v('texto').trim() && !novos.length) return setErro('Descreva o que falta ou inclua um documento novo.');
      return executar({ tipo: 'pedir', texto: v('texto'), novos });
    }
    return executar({ tipo: form, texto: v('texto') });
  }

  return (
    <form className={s.formAcao} onSubmit={enviar} noValidate>
      {form === 'aprovar' ? (
        <>
          <strong>Aprovar cadastro</strong>
          {naoConferidos > 0 && (
            <div className={s.aviso}>
              Atenção: {naoConferidos} documento{naoConferidos === 1 ? '' : 's'} ainda não conferido{naoConferidos === 1 ? '' : 's'}.
            </div>
          )}
          <div className={s.grade2}>
            <label className={s.campo}>
              Limite de crédito aprovado (R$)
              <CampoMoeda name="limite" valor={sol.limiteSolicitado} autoFocus />
            </label>
            <label className={s.campo}>
              <span>
                Condição de pagamento aprovada <span className={s.opc}>(texto para a vendedora)</span>
              </span>
              <input name="condicao" defaultValue={sol.condicaoAprovada || sol.condicaoSolicitada} maxLength={80} placeholder="Ex.: 28 dias, boleto" />
            </label>
          </div>
          <strong className={s.sub}>Ficha Financeira do SIG</strong>
          <div className={s.grade2}>
            <label className={s.campo}>
              <span>
                Modo de cobrança {sol.modoSolicitado && !sol.sigModoCobranca ? <span className={s.opc}>(o que a vendedora pediu)</span> : null}
              </span>
              <select name="modo" defaultValue={sol.sigModoCobranca || sol.modoSolicitado}>
                <option value="">Escolha</option>
                {MODOS_COBRANCA.map((o) => (
                  <option key={o.codigo} value={o.codigo}>
                    {rotuloOpcao(o.codigo, o.descricao)}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.campo}>
              <span>
                Prazo de pagamento {sol.prazoSolicitado && !sol.sigPrazoPagamento ? <span className={s.opc}>(o que a vendedora pediu)</span> : null}
              </span>
              <select name="prazo" defaultValue={sol.sigPrazoPagamento || sol.prazoSolicitado}>
                <option value="">Escolha</option>
                {PRAZOS_PAGAMENTO.map((o, i) => (
                  <option key={o.codigo + i} value={o.codigo}>
                    {rotuloOpcao(o.codigo, o.descricao)}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.campo}>
              <span>
                Código do vendedor no SIG{' '}
                <span className={s.opc}>{vendedores.length ? '(digite o código ou o nome)' : '(o SIG não respondeu; digite o código)'}</span>
              </span>
              <input
                name="vendedor"
                list="vendedores-sig"
                inputMode="numeric"
                maxLength={60}
                className="mono"
                defaultValue={sol.sigVendedor ?? ''}
                placeholder="Ex.: 242"
              />
              <datalist id="vendedores-sig">
                {vendedores.map((x) => (
                  <option key={x.codigo} value={String(x.codigo)}>
                    {x.nome}
                  </option>
                ))}
              </datalist>
            </label>
            <label className={s.campo}>
              Vencimento do limite
              <input name="vencimento_limite" type="date" defaultValue={fichaAtual.vencimento_limite ?? FIXOS_SIG.vencimentoLimite} />
            </label>
          </div>
          <strong className={s.sub}>Cadastro do SIG</strong>
          <p className={s.sub}>
            Pessoa: <b>{sol.fiscalPessoa || (sol.tipo === 'PJ' ? 'Jurídica' : 'Física')}</b> · Tipo de contribuinte: <b>{contribuinte || '-'}</b>
            {sol.fiscalEm ? ' (respondidos pelo Fiscal)' : ' (o Fiscal não respondeu; sugestão pela inscrição estadual)'}. O CST e o grau de risco o SIG preenche sozinho.
          </p>
          {grupoRaiz && (
            <div className={s.aviso}>
              Este CNPJ é da mesma empresa (raiz {sol.doc.replace(/\D/g, '').slice(0, 8)}) de cliente(s) do SIG que estão num grupo:{' '}
              {grupoRaiz.clientes.map((x) => `código ${x.cliente} no grupo ${rotuloOpcao(String(x.grupo), descricaoGrupo(String(x.grupo)))}`).join('; ')}. O grupo {grupoRaiz.grupo} já veio sugerido abaixo; confira no SIG.
            </div>
          )}
          <div className={s.grade2}>
            <label className={s.campo}>
              <span>
                Atividade <span className={s.opc}>(aba Parâmetros{sol.ramo ? `; ramo informado: ${sol.ramo}` : ''})</span>
              </span>
              <select name="atividade" defaultValue={fichaAtual.atividade ?? ''}>
                <option value="">Escolha</option>
                {ATIVIDADES.map((o) => (
                  <option key={o.codigo} value={o.descricao}>
                    {o.descricao}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.campo}>
              <span>
                Grupo de clientes <span className={s.opc}>(aba Vendas; sem grupo = 2 VAGO)</span>
              </span>
              <select name="grupo_clientes" defaultValue={fichaAtual.grupo_clientes ?? String(grupoRaiz?.grupo ?? FIXOS_SIG.grupoClientes)}>
                {GRUPOS_CLIENTES.map((o) => (
                  <option key={o.codigo} value={o.codigo}>
                    {o.codigo} - {o.descricao}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.campo}>
              Isento PIS/COFINS
              <select name="isento_pis_cofins" defaultValue={fichaAtual.isento_pis_cofins ?? 'Não'}>
                {SIM_NAO.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
          </div>
          <label className={s.campo}>
            <span>
              Parecer interno <span className={s.opc}>(opcional; o vendedor não vê)</span>
            </span>
            <textarea name="parecer" maxLength={1500} />
          </label>
        </>
      ) : form === 'cadastrado' ? (
        <label className={s.campo}>
          Código do cliente no SIG
          <input name="codigo" inputMode="numeric" maxLength={20} placeholder="Ex.: 12345" autoFocus className="mono" defaultValue={codigoSugerido} />
        </label>
      ) : (
        <label className={s.campo}>
          {TEXTOS[form].titulo}
          <textarea name="texto" maxLength={1500} placeholder={TEXTOS[form].dica} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} />
          {form === 'pedir' && (
            <span>
              <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => setTexto((t) => [t.trim(), 'Referências comerciais sem retorno. Envie outras duas referências (empresa e telefone).'].filter(Boolean).join('\n'))}>
                Referências sem retorno
              </button>
            </span>
          )}
        </label>
      )}
      {form === 'pedir' && (
        <label className={s.campo}>
          <span>
            Documentos novos <span className={s.opc}>(opcional; um por linha. Entram na lista desta solicitação como Falta)</span>
          </span>
          <textarea name="novos" maxLength={1700} placeholder={'Ex.: Balanço 2025\nCertidão negativa de débitos'} />
        </label>
      )}
      {erro && <div className={s.erro}>{erro}</div>}
      <div className={s.acoes}>
        <button type="submit" className={form === 'recusar' ? s.botaoPerigo : s.botaoPrim} disabled={ocupado}>
          {form === 'aprovar' ? 'Aprovar' : form === 'cadastrado' ? 'Confirmar' : TEXTOS[form].botao}
        </button>
        <button type="button" className={s.botao} onClick={cancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/**
 * Robô do SIG no computador de quem clica (docs/clientes/ROBO_SIG.md): abre jae-sig://preencher/<senha>, que o robô
 * instalado recebe. Sem o robô instalado, o navegador não faz nada: daí o link de instalação.
 */
function RoboSig({ id }: { id: string }) {
  const [estado, setEstado] = useState<'' | 'abrindo' | 'aberto'>('');
  const [erro, setErro] = useState('');
  async function acionar() {
    setErro('');
    setEstado('abrindo');
    const r = await linkRoboSig(id);
    if (!r.ok) {
      setEstado('');
      return setErro(r.erro);
    }
    window.location.href = r.url;
    setEstado('aberto');
  }
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Robô do SIG</h2>
      <p className={s.sub} style={{ marginBottom: 10 }}>
        Deixe o SIG aberto em Clientes 1/11, clique em <b>Inserir</b> e depois no botão abaixo. Não mexa no mouse nem no teclado até a janela do robô dizer que
        terminou. O robô não salva: confira a tela e salve no SIG.
      </p>
      <div className={s.acoes}>
        <button type="button" className={s.botaoPrim} onClick={acionar} disabled={estado === 'abrindo'}>
          Preencher no SIG
        </button>
        <Link href="/clientes/robo-sig" className={s.botao}>
          Instalar o robô neste computador
        </Link>
      </div>
      {estado === 'aberto' && (
        <p className={s.sub} style={{ marginTop: 8 }}>
          Se o navegador perguntar, permita abrir o &quot;JAE Robô SIG&quot;. Se nada abrir, o robô ainda não está instalado neste computador.
        </p>
      )}
      {erro && <div className={s.erro} style={{ marginTop: 8 }}>{erro}</div>}
    </section>
  );
}

/** Excluir (0064): escondido no fim do detalhe, só para o perfil Cadastro; pede o código CAD-xxxx. */
function Excluir({ sol }: { sol: Solicitacao }) {
  const router = useRouter();
  const [conf, setConf] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const cod = codigo(sol.numero);
  async function excluir() {
    setErro('');
    setOcupado(true);
    try {
      const r = await chamarAcao(() => excluirSolicitacao(sol.id, conf));
      if (!r.ok) return setErro(r.erro);
      router.push(`/clientes?msg=${encodeURIComponent(`${cod} excluída. ${r.mensagem ?? ''}`.trim())}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro inesperado.');
    } finally {
      setOcupado(false);
    }
  }
  return (
    <details className={s.excluir}>
      <summary>Excluir solicitação</summary>
      <p className={s.sub}>
        Apaga a solicitação inteira: dados, parecer, histórico, documentos e avisos. Não tem volta e não mexe no SIG. Digite <b className="mono">{cod}</b> para confirmar.
      </p>
      <div className={s.acoes}>
        <input className={s.busca} style={{ maxWidth: 180 }} value={conf} onChange={(e) => setConf(e.target.value)} placeholder={cod} aria-label="Código para confirmar" />
        <button type="button" className={s.botaoPerigo} disabled={ocupado || conf.trim().toUpperCase() !== cod} onClick={excluir}>
          {ocupado ? 'Excluindo...' : 'Excluir de vez'}
        </button>
      </div>
      {erro && <div className={s.erro}>{erro}</div>}
    </details>
  );
}

/** Guarda (0062): quando a solicitação é compilada e, depois disso, o resumo. Só cadastro e administradores. */
function Guarda({ sol }: { sol: Solicitacao }) {
  const p = prazosGuarda(sol);
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Guarda no portal</h2>
      {sol.compiladaEm ? (
        <>
          <p className={s.sub} style={{ marginBottom: 8 }}>
            Compilada em {dataCurta(sol.compiladaEm)}: os documentos saíram e os detalhes viraram o resumo abaixo. O cadastro completo está no SIG.
          </p>
          <pre className={s.resumo}>{sol.resumo || 'Sem resumo.'}</pre>
        </>
      ) : p ? (
        <p className={s.sub}>
          Documentos e detalhes ficam até {dataCurta(p.compilarEm)} (180 dias depois da conclusão). Depois viram um resumo; os dados do cliente, a decisão e o parecer
          continuam aqui. Uma solicitação nova deste CNPJ/CPF concluída substitui esta.
        </p>
      ) : (
        <p className={s.sub}>Em andamento: nada muda. Os 180 dias começam quando a solicitação for concluída.</p>
      )}
    </section>
  );
}

function SituacaoSig({ sig }: { sig: { existente: ClienteSig | null; erro: string } }) {
  if (sig.erro) return <div className={s.aviso}>Não deu para procurar o cliente no SIG agora ({sig.erro}). A busca se repete ao abrir a página de novo.</div>;
  if (sig.existente)
    return (
      <div className={s.aviso}>
        Este CNPJ/CPF já existe no SIG com o código <b>{sig.existente.codigo}</b> ({sig.existente.razao}), cadastrado em {dataCurta(sig.existente.cadastro)}, antes desta
        solicitação. Se for o mesmo cliente, use &quot;Marcar como cadastrado no SIG&quot; com esse código (já vem preenchido).
      </div>
    );
  return <div className={s.aviso}>Procurado no SIG agora: o cliente ainda não foi salvo lá. Use o botão Preencher no SIG; a Ficha para o SIG abaixo mostra o que vai ser digitado.</div>;
}

/** Campos na ordem da tela Clientes 1/11 do SIG2000 (cabeçalho, aba Endereços, aba Ficha Financeira). */
function FichaSig({ sol }: { sol: Solicitacao }) {
  const pj = sol.tipo === 'PJ';
  const fi = sol.sigFicha;
  const grupos: { titulo: string; campos: [string, string][] }[] = [
    {
      titulo: 'Cadastro',
      campos: [
        [pj ? 'Fundação' : 'Nascimento', dataCurta(sol.fundacao)],
        ['Razão social', sol.razao],
        ['Nome fantasia', sol.fantasia],
        ['Pessoa', sol.fiscalPessoa || (pj ? 'Jurídica' : 'Física')],
        ['Status', FIXOS_SIG.status],
        ['Grau de risco', 'o SIG preenche'],
        [pj ? 'CNPJ' : 'CPF', fmtDoc(sol.doc)],
        ['Inscrição estadual', sol.inscricaoEstadual],
        ['Inscrição municipal', sol.inscricaoMunicipal],
        ['E-mail', sol.emailCliente],
        ['E-mail envio NF-e', sol.emailNfe || sol.emailCliente],
      ],
    },
    {
      titulo: 'Aba Endereços',
      campos: [
        ['CEP', fmtCep(sol.cep)],
        ['Título do endereço', FIXOS_SIG.tituloEndereco],
        ['Logradouro', sol.logradouro],
        ['Número', sol.enderecoNumero],
        ['Complemento', sol.complemento],
        ['Bairro', sol.bairro],
        ['Cidade', sol.uf ? sol.cidade : ''],
        ['Estado', sol.uf],
        ['Pessoa contato', sol.contato],
        ...(sol.telefones.length
          ? sol.telefones.slice(0, 6).map((t, i): [string, string] => [`Telefone ${i + 1} (${t.tipo})`, t.numero])
          : ([
              ['Telefone 1 (Comercial)', sol.telefone],
              ['Telefone 2 (WhatsApp)', sol.whatsapp],
            ] as [string, string][])),
      ],
    },
    {
      titulo: 'Aba Ficha Financeira',
      campos: [
        ['Limite crédito', sol.limiteAprovado === null ? '' : sol.limiteAprovado.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
        ['Modo de cobrança', comDescricao(sol.sigModoCobranca, descricaoModo(sol.sigModoCobranca))],
        ['Prazo de pagamento', comDescricao(sol.sigPrazoPagamento, descricaoPrazo(sol.sigPrazoPagamento))],
        ['Vencimento do limite', fi.vencimento_limite ? dataCurta(fi.vencimento_limite) : ''],
        ['Vendedor (código)', sol.sigVendedor === null ? '' : String(sol.sigVendedor)],
        ['Flag de orçamento', FIXOS_SIG.flagOrcamento],
        ['Tipo de contribuinte', sol.fiscalContribuinte || fi.tipo_contribuinte || ''],
        ['CST do cliente', 'o SIG preenche pelo tipo de contribuinte'],
        ['Transportadora', FIXOS_SIG.transportadora],
        ['Condição aprovada', sol.condicaoAprovada],
      ],
    },
    {
      titulo: 'Aba Parâmetros',
      campos: [['Atividade', fi.atividade ?? '']],
    },
    {
      titulo: 'Aba Vendas',
      campos: [
        ['Tabela de preços', FIXOS_SIG.tabelaPrecos],
        ['Grupo de clientes', comDescricao(fi.grupo_clientes ?? FIXOS_SIG.grupoClientes, descricaoGrupo(fi.grupo_clientes ?? FIXOS_SIG.grupoClientes))],
        ['Conta/Faturamento', 'Conta padrão (a do cliente modelo)'],
        ['Tipo de saída padrão', TIPO_SAIDA_PADRAO],
        ['Tarifa bancária', tarifaBancaria(sol.sigModoCobranca)],
        ['Pedido WEB', FIXOS_SIG.pedidoWeb],
        ['Isento PIS/COFINS', fi.isento_pis_cofins ?? ''],
      ],
    },
    {
      titulo: 'Aba Entrega (depois de salvar, pelo + da barra de baixo)',
      campos: [['Endereço de entrega', sol.entrega ? enderecoTexto(sol.entrega) : 'Sem endereço de entrega: o SIG usa o principal']],
    },
  ];
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Ficha para o SIG (tela Clientes 1/11)</h2>
      <p className={s.sub} style={{ marginBottom: 8 }}>
        O que o robô vai digitar no SIG, na ordem da tela, para conferir. Campo vazio: a solicitação não trouxe; preencha no SIG.
      </p>
      <dl className={s.ficha}>
        {grupos.map((g) => (
          <div key={g.titulo} style={{ display: 'contents' }}>
            <div className={s.fichaGrupo}>{g.titulo}</div>
            {g.campos.map(([rot, val]) => (
              <div key={rot} style={{ display: 'contents' }}>
                <dt>{rot}</dt>
                <dd>{val || '-'}</dd>
              </div>
            ))}
          </div>
        ))}
      </dl>
    </section>
  );
}

function Documentos({
  sol,
  cad,
  vend,
  aberta,
  podeAbrir,
  nomes,
  adicionais,
  estados,
  arquivos,
}: {
  sol: Solicitacao;
  cad: boolean;
  vend: boolean;
  aberta: boolean;
  podeAbrir: boolean;
  nomes: string[];
  adicionais: DocumentoAdicional[];
  estados: Record<string, EstadoDocumento>;
  arquivos: Arquivo[];
}) {
  const router = useRouter();
  const { rodar, ocupado } = useAcao(sol.id);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro' | 'aviso'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Vendedor: só ao abrir e quando o cadastro devolve (0058). Cadastro: em aberto ou aprovada.
  const podeEnviar = (vend && vendedorPodeAnexar(sol)) || (cad && (aberta || sol.etapa === 'aprovada'));
  const [novoDoc, setNovoDoc] = useState('');
  const incluidoPor = new Map(adicionais.map((a) => [a.nome, a.incluidoPor]));
  const podeMarcar = cad && sol.etapa !== 'recusada' && sol.etapa !== 'cadastrada_sig';
  const conferidos = nomes.filter((n) => estados[n] === 'ok' || estados[n] === 'na').length;

  async function anexar(doc: string, lista: FileList | null) {
    if (!lista?.length) return;
    setEnviando(true);
    const itens = Array.from(lista).map((arquivo) => ({ documento: doc, arquivo }));
    const r = await enviarArquivos(sol.id, itens, (t) => setMsg({ tipo: 'aviso', texto: t }));
    setEnviando(false);
    if (r.erro) setMsg({ tipo: 'erro', texto: r.erro + (r.feitos ? ` (${r.feitos} arquivo(s) já enviados.)` : '') });
    else setMsg({ tipo: 'ok', texto: `${r.feitos} arquivo${r.feitos === 1 ? ' enviado' : 's enviados'}.` });
    router.refresh();
  }

  async function marcar(nome: string, estado: EstadoDocumento) {
    setMsg(null);
    const e = await rodar({ tipo: 'documento', nome, estado });
    if (e) setMsg({ tipo: 'erro', texto: e });
  }

  async function incluir(e: React.FormEvent) {
    e.preventDefault();
    const nome = tituloDocumento(novoDoc);
    if (!nome) return setMsg({ tipo: 'erro', texto: 'O título do documento deve ter de 2 a 80 caracteres.' });
    setMsg(null);
    const r = await rodar({ tipo: 'incluirDoc', nome });
    if (r) setMsg({ tipo: 'erro', texto: r });
    else setNovoDoc('');
  }

  async function remover(nome: string) {
    setMsg(null);
    const r = await rodar({ tipo: 'removerDoc', nome });
    if (r) setMsg({ tipo: 'erro', texto: r });
  }

  async function abrir(caminho: string) {
    const r = await chamarAcao(() => abrirArquivo(caminho));
    if (r.ok) window.open(r.url, '_blank', 'noopener');
    else setMsg({ tipo: 'erro', texto: r.erro });
  }

  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>
        <span>Documentos</span>
        <span>
          {conferidos} de {nomes.length} conferidos
        </span>
      </h2>
      {vend && (
        <p className={s.sub} style={{ marginBottom: 8 }}>
          {podeEnviar ? 'Anexe o que o cadastro pediu.' : 'Você anexa documentos quando o cadastro devolver a solicitação pedindo algo. Até lá, acompanhe e use o comentário.'}
          {arquivos.length > 0 ? ' Você vê o nome dos arquivos enviados; quem abre é o setor de cadastro.' : ''}
        </p>
      )}
      {[...nomes, OUTROS].map((nome) => {
        const arqs = arquivos.filter((a) => a.documento === nome);
        const outros = nome === OUTROS;
        if (outros && !arqs.length && !podeEnviar) return null;
        const estado = estados[nome] ?? 'falta';
        return (
          <div key={nome} className={s.doc}>
            <span className={s.docNome}>
              {nome}
              {incluidoPor.has(nome) && <span className={s.docIncluido}>incluído por {incluidoPor.get(nome)}</span>}
            </span>
            <div className={s.docCtl}>
              {!outros &&
                (podeMarcar ? (
                  <select className={s.selectMini} value={estado} disabled={ocupado} onChange={(e) => marcar(nome, e.target.value as EstadoDocumento)} aria-label={`Situação de ${nome}`}>
                    {ESTADOS.map((e) => (
                      <option key={e} value={e}>
                        {NOME_ESTADO_DOC[e]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={s.estadoDoc} data-estado={estado}>
                    {NOME_ESTADO_DOC[estado]}
                  </span>
                ))}
              {podeMarcar && incluidoPor.has(nome) && !arqs.length && (
                <button type="button" className={`${s.botao} ${s.mini}`} disabled={ocupado} onClick={() => remover(nome)} aria-label={`Tirar ${nome}`}>
                  <Close size={14} /> Tirar
                </button>
              )}
              {podeEnviar && (
                <label className={`${s.botao} ${s.mini}`} aria-disabled={enviando}>
                  <Attachment size={14} /> Anexar
                  <input type="file" multiple accept={ACEITOS} hidden disabled={enviando} onChange={(e) => (anexar(nome, e.target.files), (e.target.value = ''))} />
                </label>
              )}
            </div>
            {arqs.length > 0 && (
              <ul className={s.docArquivos}>
                {arqs.map((a) => (
                  <li key={a.id}>
                    {podeAbrir ? (
                      <button type="button" className={s.linkArquivo} onClick={() => abrir(a.caminho)}>
                        {a.nome}
                      </button>
                    ) : (
                      a.nome
                    )}{' '}
                    · {a.enviadoPor} · {dataHora(a.enviadoEm)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {podeMarcar && (
        <form className={s.incluirDoc} onSubmit={incluir}>
          <input value={novoDoc} onChange={(e) => setNovoDoc(e.target.value)} maxLength={80} placeholder="Título do documento" aria-label="Título do documento novo" />
          <button type="submit" className={`${s.botao} ${s.mini}`} disabled={ocupado}>
            <Add size={14} /> Incluir documento
          </button>
        </form>
      )}
      {msg && (
        <div className={msg.tipo === 'ok' ? s.ok : msg.tipo === 'aviso' ? s.aviso : s.erro} style={{ marginTop: 10 }}>
          {msg.texto}
        </div>
      )}
    </section>
  );
}

function Historico({ sol, historico, podeComentar }: { sol: Solicitacao; historico: EventoHistorico[]; podeComentar: boolean }) {
  const { rodar, ocupado } = useAcao(sol.id);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  async function comentar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    const r = await rodar({ tipo: 'comentar', texto });
    if (r) setErro(r);
    else setTexto('');
  }
  return (
    <section className={s.bloco}>
      <h2 className={s.blocoTitulo}>Histórico</h2>
      <ul className={s.historico}>
        {historico.map((h) => (
          <li key={h.id}>
            <strong>{h.evento}</strong>
            {h.detalhe && <div className={s.detalhe}>{h.detalhe}</div>}
            <div className={s.quem}>
              {h.autor} ({NOME_PERFIL[h.perfil]}) · {dataHora(h.em)}
            </div>
          </li>
        ))}
      </ul>
      {podeComentar && (
      <form onSubmit={comentar} className={s.form} style={{ gap: 8 }}>
        <textarea
          className={s.texto}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={1500}
          placeholder="Escreva um comentário. Fica no histórico e a outra parte é avisada."
          aria-label="Comentário"
        />
        {erro && <div className={s.erro}>{erro}</div>}
        <div>
          <button type="submit" className={s.botao} disabled={ocupado}>
            Comentar
          </button>
        </div>
      </form>
      )}
    </section>
  );
}
