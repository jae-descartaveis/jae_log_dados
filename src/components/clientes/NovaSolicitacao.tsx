'use client';

import { Add, Close, Search, Send } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { buscarCep, buscarCnpj, buscarCpfNoSig, conferirIE, criarSolicitacao, type DadosNova } from '@/app/(clientes)/clientes/acoes';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import type { ClienteSig } from '@/lib/clientes/consultas';
import {
  CamposEntrega,
  CamposPagamento,
  CamposReferencias,
  CamposTelefones,
  REFERENCIAS_INICIAIS,
  TELEFONES_INICIAIS,
  referenciasPreenchidas,
  telefonesPreenchidos,
  textoCondicao,
} from './CamposFicha';
import { enviarArquivos, type ItemEnvio } from '@/lib/clientes/enviarArquivos';
import { camposEmBranco, type CampoObrigatorio } from '@/lib/clientes/obrigatorios';
import { EXTENSOES, MAX_MB, OUTROS, dataCurta, lerMoeda, problemaArquivo, tituloDocumento, type DocumentoExigido, type Entrega, type Motivo, type Perfil, type Pessoa, type Referencia, type Telefone } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

const ACEITOS = EXTENSOES.map((e) => `.${e}`).join(',');

/**
 * Nova solicitação: dados do cliente e anexos por documento da lista exigida (PJ ou PF), mais documentos com título
 * próprio incluídos aqui (viram linhas da solicitação, migração 0058). O cadastro pode abrir em
 * nome de um vendedor. "Buscar na Receita" (CNPJ) e "Buscar CEP" preenchem os campos com a base pública e avisam se o
 * cliente já existe no SIG2000; os campos seguem a tela Clientes 1/11 do SIG (migração 0059). Primeiro cria a solicitação (o banco valida CNPJ/CPF e duplicidade); depois envia os arquivos.
 *
 * 17/12/2026 (0078): cliente que já está no SIG abre uma janela (atualizar ou recriar o cadastro); o que veio da Receita
 * fica travado; inscrição estadual digitada e conferida no Sintegra; forma e prazo de pagamento nas listas do SIG;
 * telefones com etiqueta; duas referências comerciais digitadas; endereço de entrega opcional.
 */

/** Campos que a Receita preenche e que ficam travados depois da busca (só os que vieram com valor). */
const DA_RECEITA = ['razao', 'fantasia', 'fundacao', 'cep', 'logradouro', 'endereco_numero', 'complemento', 'bairro', 'cidade', 'uf'];
export function NovaSolicitacao({
  perfil,
  eu,
  vendedores,
  documentos,
  obrigatorios,
}: {
  perfil: Perfil;
  eu: string;
  vendedores: Pessoa[];
  documentos: DocumentoExigido[];
  /** Campos marcados como obrigatórios nos Parâmetros (0068). Os demais aparecem como opcionais. */
  obrigatorios: CampoObrigatorio[];
}) {
  const router = useRouter();
  const ob = new Set(obrigatorios);
  /** "(opcional)" ao lado do rótulo quando o campo não foi marcado como obrigatório nos Parâmetros. */
  const opc = (c: CampoObrigatorio) => (ob.has(c) ? null : <span className={s.opc}>(opcional)</span>);
  const [tipo, setTipo] = useState<'PJ' | 'PF'>('PJ');
  const [anexos, setAnexos] = useState<Record<string, File[]>>({});
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [incluidos, setIncluidos] = useState<string[]>([]);
  const [novoDoc, setNovoDoc] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const [buscando, setBuscando] = useState(false);
  const [consulta, setConsulta] = useState<{ tipo: 'ok' | 'aviso' | 'erro'; texto: string } | null>(null);
  const [telefones, setTelefones] = useState<Telefone[]>(TELEFONES_INICIAIS);
  const [referencias, setReferencias] = useState<Referencia[]>(REFERENCIAS_INICIAIS);
  const [entrega, setEntrega] = useState<Entrega | null>(null);
  const [modo, setModo] = useState('');
  const [prazo, setPrazo] = useState('');
  /** Campos travados por terem vindo da Receita. */
  const [travados, setTravados] = useState<Set<string>>(new Set());
  /** Cliente que já está no SIG: a janela pergunta se atualiza ou recria; a escolha vai junto com a solicitação. */
  const [noSig, setNoSig] = useState<ClienteSig | null>(null);
  const [janelaSig, setJanelaSig] = useState(false);
  const [motivo, setMotivo] = useState<Motivo>('novo');
  const [ie, setIe] = useState<{ tom: 'ok' | 'aviso' | 'erro'; texto: string } | null>(null);
  const travado = (nome: string) => travados.has(nome);
  const achouNoSig = (x: ClienteSig | null) => {
    setNoSig(x);
    setMotivo('novo');
    setJanelaSig(!!x);
  };

  const campo = (nome: string) => formRef.current?.elements.namedItem(nome) as HTMLInputElement | null;
  /** Preenche com o que a consulta trouxe. Telefone e e-mail só se estiverem em branco (o vendedor pode ter um melhor). */
  const preencher = (dados: Record<string, string>, travar = false) => {
    const novos = new Set(travar ? [] : travados);
    for (const [nome, valor] of Object.entries(dados)) {
      const c = campo(nome);
      if (!c || !valor) continue;
      if ((nome === 'telefone' || nome === 'email') && c.value.trim()) continue;
      const v = nome === 'cep' && valor.length === 8 ? `${valor.slice(0, 5)}-${valor.slice(5)}` : valor;
      // Preencher por código passa por cima do maxLength: corta aqui (a Receita às vezes manda complemento longo).
      c.value = c.maxLength > 0 ? v.slice(0, c.maxLength) : v;
      if (travar && DA_RECEITA.includes(nome)) novos.add(nome);
    }
    if (travar) setTravados(novos);
  };
  /** Destrava para buscar outro CNPJ (ou corrigir à mão o que a Receita não trouxe certo). */
  const destravar = () => setTravados(new Set());
  const textoSig = (x: ClienteSig) =>
    `Já é cliente no SIG: código ${x.codigo} (${x.razao}), cadastrado em ${dataCurta(x.cadastro)}${x.vendedor ? `, com a vendedora ${x.vendedor}` : ''}${x.status ? ', com status diferente de Normal' : ''}.`;

  async function buscarDoc() {
    const doc = campo('doc')?.value ?? '';
    setBuscando(true);
    setConsulta(null);
    try {
      if (tipo === 'PF') {
        const sig = await chamarAcao(() => buscarCpfNoSig(doc));
        setConsulta(sig ? { tipo: 'aviso', texto: textoSig(sig) } : { tipo: 'ok', texto: 'CPF ainda não é cliente no SIG.' });
        achouNoSig(sig);
        return;
      }
      const r = await chamarAcao(() => buscarCnpj(doc));
      if (r.ok) {
        const { email_cliente, ...resto } = r.dados;
        preencher({ ...resto, email: email_cliente, ramo: campo('ramo')?.value ? '' : r.dados.cnae.replace(/^\d+ - /, '').slice(0, 80) }, true);
        // Telefone da Receita entra na primeira linha (Comercial) se ela estiver vazia.
        if (r.dados.telefone) setTelefones((l) => (l[0] && !l[0].numero.trim() ? [{ ...l[0], numero: r.dados.telefone }, ...l.slice(1)] : l));
        const partes = [`Dados da Receita preenchidos. Situação: ${r.dados.situacao_receita || 'não informada'}.`];
        if (r.dados.situacao_receita && r.dados.situacao_receita !== 'ATIVA') partes.push('Atenção: o CNPJ não está ativo.');
        if (r.sig) partes.push(textoSig(r.sig));
        partes.push('A inscrição estadual não vem da Receita: digite e confira no Sintegra.');
        achouNoSig(r.sig);
        setConsulta({ tipo: r.sig || (r.dados.situacao_receita && r.dados.situacao_receita !== 'ATIVA') ? 'aviso' : 'ok', texto: partes.join(' ') });
      } else {
        setConsulta({ tipo: 'erro', texto: r.erro + (r.sig ? ` ${textoSig(r.sig)}` : '') });
        achouNoSig(r.sig);
      }
    } catch (e) {
      setConsulta({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    } finally {
      setBuscando(false);
    }
  }

  async function conferirInscricao() {
    setIe({ tom: 'aviso', texto: 'Consultando o Sintegra...' });
    try {
      setIe(await chamarAcao(() => conferirIE(campo('doc')?.value ?? '', campo('uf')?.value ?? '', campo('inscricao_estadual')?.value ?? '')));
    } catch (e) {
      setIe({ tom: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    }
  }

  async function buscarCepForm() {
    setBuscando(true);
    try {
      const r = await chamarAcao(() => buscarCep(campo('cep')?.value ?? ''));
      if (r.ok) {
        preencher(r.dados);
        setConsulta({ tipo: 'ok', texto: 'Endereço do CEP preenchido. Falta o número.' });
        campo('endereco_numero')?.focus();
      } else setConsulta({ tipo: 'erro', texto: r.erro });
    } catch (e) {
      setConsulta({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    } finally {
      setBuscando(false);
    }
  }

  const daLista = documentos.filter((d) => d.tipo === tipo && d.ativo).map((d) => d.nome);
  const docsObrigatorios = documentos.filter((d) => d.tipo === tipo && d.ativo && d.obrigatorio).map((d) => d.nome);
  const nomesDocs = [...daLista, ...incluidos, OUTROS];

  const incluir = () => {
    const nome = tituloDocumento(novoDoc);
    if (!nome) return setErro('O título do documento deve ter de 2 a 80 caracteres.');
    if (nomesDocs.some((n) => n.toLowerCase() === nome.toLowerCase())) return setErro(`O documento "${nome}" já está na lista.`);
    setErro('');
    setIncluidos((l) => [...l, nome]);
    setNovoDoc('');
  };
  const excluir = (nome: string) => {
    setIncluidos((l) => l.filter((n) => n !== nome));
    setAnexos((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== nome)));
  };

  const anexar = (doc: string, lista: FileList | null) => {
    if (!lista?.length) return;
    const novos = Array.from(lista);
    const problema = novos.map(problemaArquivo).find(Boolean);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro('');
    setAnexos((a) => ({ ...a, [doc]: [...(a[doc] ?? []), ...novos] }));
  };
  const tirar = (doc: string, i: number) => setAnexos((a) => ({ ...a, [doc]: (a[doc] ?? []).filter((_, j) => j !== i) }));

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '');
    const limite = lerMoeda(v('limite'));
    const mensal = lerMoeda(v('mensal'));
    if (limite === null || Number.isNaN(limite)) return setErro('Informe o limite de crédito solicitado. Use 0,00 para venda só à vista.');
    if (mensal !== null && Number.isNaN(mensal)) return setErro('A compra mensal prevista deve ter só números.');
    const tels = telefonesPreenchidos(telefones);
    const refs = referenciasPreenchidas(referencias);
    const dados: DadosNova = {
      tipo,
      doc: v('doc'),
      razao: v('razao'),
      fantasia: v('fantasia'),
      cidade: v('cidade'),
      ramo: v('ramo'),
      contato: v('contato'),
      telefone: tels.find((t) => t.tipo !== 'WhatsApp')?.numero ?? tels[0]?.numero ?? '',
      email_cliente: v('email'),
      limite_solicitado: limite,
      compra_mensal: mensal,
      condicao_solicitada: textoCondicao(modo, prazo),
      observacoes: v('obs'),
      vendedor_id: v('vendedor'),
      fundacao: v('fundacao'),
      inscricao_estadual: v('inscricao_estadual'),
      inscricao_municipal: v('inscricao_municipal'),
      email_nfe: v('email_nfe'),
      cep: v('cep'),
      logradouro: v('logradouro'),
      endereco_numero: v('endereco_numero'),
      complemento: v('complemento'),
      bairro: v('bairro'),
      uf: v('uf').trim().toUpperCase(),
      whatsapp: tels.find((t) => t.tipo === 'WhatsApp')?.numero ?? '',
      cnae: v('cnae'),
      situacao_receita: v('situacao_receita'),
      // Um incluído com o mesmo nome de um da lista do tipo escolhido (trocou PJ/PF depois) já está coberto.
      documentos: incluidos.filter((n) => !daLista.some((d) => d.toLowerCase() === n.toLowerCase())),
      telefones: tels,
      referencias: refs,
      entrega,
      modo_solicitado: modo,
      prazo_solicitado: prazo,
      motivo,
      codigo_sig_anterior: motivo === 'novo' ? '' : (noSig?.codigo ?? ''),
      vendedor_sig_anterior: motivo === 'novo' ? '' : (noSig?.vendedor ?? ''),
      dados_receita: travados.size > 0,
    };
    // Campos e documentos marcados como obrigatórios nos Parâmetros (0068).
    const faltam = camposEmBranco(obrigatorios, dados);
    if (faltam.length) return setErro(`Preencha: ${faltam.join(', ')}.`);
    if (ob.has('condicao_solicitada') && (!modo || !prazo)) return setErro('Escolha a forma e o prazo de pagamento.');
    if (tipo === 'PJ' && !dados.inscricao_estadual.trim()) return setErro('Informe a inscrição estadual (ou ISENTO).');
    if (refs.some((x) => !x.empresa || !x.telefone)) return setErro('Referência comercial: informe a empresa e o telefone.');
    if (tipo === 'PJ' && refs.length < 2) return setErro('Informe duas referências comerciais (empresa e telefone).');
    if (noSig && motivo === 'novo') return setJanelaSig(true);
    if (dados.uf && !/^[A-Z]{2}$/.test(dados.uf)) return setErro('Informe o estado com 2 letras (ex.: RJ).');
    const semArquivo = docsObrigatorios.filter((d) => !(anexos[d] ?? []).length);
    if (semArquivo.length) return setErro(`Anexe ${semArquivo.length > 1 ? 'os documentos obrigatórios' : 'o documento obrigatório'}: ${semArquivo.join(', ')}.`);
    // Só os documentos da lista do tipo escolhido (se trocou de PJ para PF, os anexos do outro tipo ficam de fora).
    const itens: ItemEnvio[] = nomesDocs.flatMap((doc) => (anexos[doc] ?? []).map((arquivo) => ({ documento: doc, arquivo })));
    setEnviando(true);
    try {
      const r = await chamarAcao(() => criarSolicitacao(dados));
      if (!r.ok && 'sig' in r) {
        // O servidor achou o cliente no SIG (a busca da tela não foi feita ou o SIG não respondeu na hora).
        achouNoSig(r.sig);
        setEnviando(false);
        return;
      }
      if (!r.ok || !r.id) {
        setErro(r.ok ? 'A solicitação não foi criada.' : r.erro);
        setEnviando(false);
        return;
      }
      const { feitos, erro: erroEnvio } = await enviarArquivos(r.id, itens, setProgresso);
      const faltou = itens.length - feitos;
      router.push(`/clientes/${r.id}?${faltou ? `falhou=${faltou}&erro=${encodeURIComponent(erroEnvio)}` : 'enviada=1'}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro inesperado.');
      setEnviando(false);
    }
  }

  return (
    <div className={`${s.pagina} ${s.estreita}`}>
      <div>
        <h1 className={s.titulo}>Nova solicitação de cadastro</h1>
        <p className={s.sub}>Preencha os dados do cliente e anexe os documentos. O setor de cadastro recebe a solicitação na hora.</p>
      </div>
      <form ref={formRef} className={`${s.bloco} ${s.form}`} onSubmit={enviar} noValidate>
        {perfil === 'cadastro' && (
          <label className={s.campo}>
            Vendedor responsável pelo cliente
            <select name="vendedor" defaultValue="">
              <option value="">Eu mesmo ({eu})</option>
              {vendedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={s.grade2}>
          <label className={s.campo}>
            Tipo de cliente
            <select value={tipo} onChange={(e) => (setTipo(e.target.value as 'PJ' | 'PF'), setConsulta(null))}>
              <option value="PJ">Empresa (CNPJ)</option>
              <option value="PF">Pessoa física (CPF)</option>
            </select>
          </label>
          <label className={s.campo}>
            {tipo === 'PF' ? 'CPF' : 'CNPJ'}
            <span className={s.comBotao}>
              <input name="doc" autoComplete="off" required placeholder={tipo === 'PF' ? '000.000.000-00' : '00.000.000/0000-00'} className="mono" readOnly={travados.size > 0} onChange={() => noSig && achouNoSig(null)} />
              {travados.size > 0 ? (
                <button type="button" className={`${s.botao} ${s.mini}`} onClick={destravar}>
                  Trocar CNPJ
                </button>
              ) : (
                <button type="button" className={`${s.botao} ${s.mini}`} disabled={buscando} onClick={buscarDoc}>
                  <Search size={14} /> {tipo === 'PF' ? 'Conferir no SIG' : 'Buscar na Receita'}
                </button>
              )}
            </span>
          </label>
        </div>
        {consulta && <div className={consulta.tipo === 'ok' ? s.ok : consulta.tipo === 'aviso' ? s.aviso : s.erro}>{consulta.texto}</div>}
        {noSig && motivo !== 'novo' && (
          <div className={s.aviso}>
            {motivo === 'atualizacao' ? 'Atualização' : 'Recriação'} do cadastro {noSig.codigo} do SIG.{' '}
            <button type="button" className={s.linkArquivo} onClick={() => setJanelaSig(true)}>
              Trocar a escolha
            </button>
          </div>
        )}
        {travados.size > 0 && <p className={s.sub}>Os campos que vieram da Receita ficam travados. Para corrigir, use Trocar CNPJ ou peça ao cadastro.</p>}
        <div className={s.grade2}>
          <label className={s.campo}>
            {tipo === 'PF' ? 'Nome completo' : 'Razão social'}
            <input name="razao" autoComplete="off" required maxLength={150} readOnly={travado('razao')} />
          </label>
          <label className={s.campo}>
            <span>
              Nome fantasia {opc('fantasia')}
            </span>
            <input name="fantasia" autoComplete="off" maxLength={100} readOnly={travado('fantasia')} />
          </label>
          <label className={s.campo}>
            <span>
              {tipo === 'PF' ? 'Data de nascimento' : 'Data de fundação'} {opc('fundacao')}
            </span>
            <input name="fundacao" type="date" readOnly={travado('fundacao')} />
          </label>
          <label className={s.campo}>
            <span>
              Inscrição estadual {tipo === 'PJ' ? null : <span className={s.opc}>(em branco = ISENTO)</span>}
            </span>
            <span className={s.comBotao}>
              <input name="inscricao_estadual" maxLength={20} placeholder="Ou ISENTO" onChange={() => setIe(null)} />
              {tipo === 'PJ' && (
                <button type="button" className={`${s.botao} ${s.mini}`} onClick={conferirInscricao}>
                  <Search size={14} /> Conferir no Sintegra
                </button>
              )}
            </span>
            {ie && <span className={ie.tom === 'ok' ? s.ok : ie.tom === 'aviso' ? s.aviso : s.erro}>{ie.texto}</span>}
          </label>
          <label className={s.campo}>
            <span>
              Inscrição municipal {opc('inscricao_municipal')}
            </span>
            <input name="inscricao_municipal" maxLength={20} />
          </label>
          <label className={s.campo}>
            <span>
              Ramo de atividade {opc('ramo')}
            </span>
            <input name="ramo" maxLength={80} placeholder="Ex.: Restaurante" />
          </label>
        </div>
        <input type="hidden" name="cnae" />
        <input type="hidden" name="situacao_receita" />

        <h2 className={s.secaoForm}>Endereço</h2>
        <div className={s.grade2}>
          <label className={s.campo}>
            <span>CEP {opc('cep')}</span>
            <span className={s.comBotao}>
              <input name="cep" inputMode="numeric" maxLength={9} placeholder="00000-000" className="mono" readOnly={travado('cep')} />
              <button type="button" className={`${s.botao} ${s.mini}`} disabled={buscando || travado('cep')} onClick={buscarCepForm}>
                <Search size={14} /> Buscar CEP
              </button>
            </span>
          </label>
          <label className={s.campo}>
            <span>Logradouro {opc('logradouro')}</span>
            <input name="logradouro" maxLength={120} placeholder="Ex.: Rua do Engenho Novo" readOnly={travado('logradouro')} />
          </label>
          <label className={s.campo}>
            <span>Número {opc('endereco_numero')}</span>
            <input name="endereco_numero" maxLength={10} readOnly={travado('endereco_numero')} />
          </label>
          <label className={s.campo}>
            <span>
              Complemento {opc('complemento')}
            </span>
            <input name="complemento" maxLength={60} placeholder="Ex.: Loja B" readOnly={travado('complemento')} />
          </label>
          <label className={s.campo}>
            <span>Bairro {opc('bairro')}</span>
            <input name="bairro" maxLength={60} readOnly={travado('bairro')} />
          </label>
          <label className={s.campo}>
            Cidade
            <input name="cidade" required maxLength={60} readOnly={travado('cidade')} />
          </label>
          <label className={s.campo}>
            <span>Estado (UF) {opc('uf')}</span>
            <input name="uf" maxLength={2} placeholder="RJ" style={{ textTransform: 'uppercase' }} readOnly={travado('uf')} />
          </label>
        </div>
        <CamposEntrega valor={entrega} mudar={setEntrega} />

        <h2 className={s.secaoForm}>Contato e crédito</h2>
        <div className={s.grade2}>
          <label className={s.campo}>
            <span>
              Nome do contato {opc('contato')}
            </span>
            <input name="contato" maxLength={80} />
          </label>
          <label className={s.campo}>
            <span>
              E-mail do cliente {opc('email_cliente')}
            </span>
            <input name="email" type="email" maxLength={120} />
          </label>
          <label className={s.campo}>
            <span>
              E-mail para envio da NF-e {opc('email_nfe')}
            </span>
            <input name="email_nfe" type="email" maxLength={120} placeholder="Se for outro" />
          </label>
          <CamposPagamento modo={modo} prazo={prazo} mudarModo={setModo} mudarPrazo={setPrazo} opcional={!ob.has('condicao_solicitada')} />
          <label className={s.campo}>
            Limite de crédito solicitado (R$)
            <CampoMoeda name="limite" valor={null} placeholder="0,00" />
          </label>
          <label className={s.campo}>
            <span>
              Compra mensal prevista (R$) {opc('compra_mensal')}
            </span>
            <CampoMoeda name="mensal" valor={null} placeholder="0,00" />
          </label>
        </div>
        <CamposTelefones valor={telefones} mudar={setTelefones} obrigatorio={ob.has('telefone') || ob.has('whatsapp')} />
        <CamposReferencias valor={referencias} mudar={setReferencias} obrigatorio={tipo === 'PJ'} />
        <label className={s.campo}>
          <span>
            Observações para o cadastro {opc('observacoes')}
          </span>
          <textarea name="obs" maxLength={1500} />
        </label>

        <h2 className={s.secaoForm}>Documentos</h2>
        <p className={s.sub}>PDF ou foto legível, até {MAX_MB} MB por arquivo. Depois de enviar, você só anexa de novo quando o cadastro devolver a solicitação pedindo algo.</p>
        <div>
          {nomesDocs.map((doc) => (
            <div key={doc} className={s.docNovo}>
              <span className={s.docNome}>
                {doc}
                {docsObrigatorios.includes(doc) && <span className={s.docObrig}>obrigatório</span>}
                {incluidos.includes(doc) && <span className={s.docIncluido}>incluído por você</span>}
              </span>
              <div className={s.docCtl}>
                {incluidos.includes(doc) && (
                  <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => excluir(doc)} aria-label={`Tirar ${doc}`}>
                    <Close size={14} /> Tirar
                  </button>
                )}
                <label className={`${s.botao} ${s.mini}`}>
                  Anexar
                  <input type="file" multiple accept={ACEITOS} hidden onChange={(e) => (anexar(doc, e.target.files), (e.target.value = ''))} />
                </label>
              </div>
              {(anexos[doc] ?? []).length > 0 && (
                <ul>
                  {(anexos[doc] ?? []).map((a, i) => (
                    <li key={`${a.name}-${i}`}>
                      {a.name} ({(a.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB){' '}
                      <button type="button" className={s.linkArquivo} onClick={() => tirar(doc, i)} aria-label={`Tirar ${a.name}`}>
                        <Close size={12} /> tirar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        <div className={s.incluirDoc}>
          <input
            value={novoDoc}
            onChange={(e) => setNovoDoc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                incluir();
              }
            }}
            maxLength={80}
            placeholder="Outro documento? Escreva o título"
            aria-label="Título do documento novo"
          />
          <button type="button" className={`${s.botao} ${s.mini}`} onClick={incluir}>
            <Add size={14} /> Incluir documento
          </button>
        </div>

        {erro && <div className={s.erro}>{erro}</div>}
        {enviando && progresso && <div className={s.aviso}>{progresso}</div>}
        <div className={s.acoes} style={{ justifyContent: 'flex-end' }}>
          <Link href="/clientes" className={s.botao}>
            Cancelar
          </Link>
          <button type="submit" className={s.botaoPrim} disabled={enviando}>
            <Send size={16} /> {enviando ? 'Enviando...' : 'Enviar solicitação'}
          </button>
        </div>
      </form>
      {janelaSig && noSig && (
        <div className={s.modalFundo}>
          <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="titulo-no-sig">
            <h2 id="titulo-no-sig">Este cliente já está no SIG</h2>
            <p>
              Código <b className="mono">{noSig.codigo}</b> ({noSig.razao}), cadastrado em {dataCurta(noSig.cadastro)}
              {noSig.vendedor ? (
                <>
                  , associado à vendedora <b>{noSig.vendedor}</b>
                </>
              ) : null}
              {noSig.status ? ', com status diferente de Normal' : ''}.
            </p>
            <p>Deseja recriar ou atualizar esse cadastro?</p>
            <div className={s.acoes}>
              <button type="button" className={s.botaoPrim} onClick={() => (setMotivo('atualizacao'), setJanelaSig(false))}>
                Atualizar cadastro
              </button>
              <button type="button" className={s.botao} onClick={() => (setMotivo('recriacao'), setJanelaSig(false))}>
                Recriar cadastro
              </button>
              <button type="button" className={s.botao} onClick={() => setJanelaSig(false)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
