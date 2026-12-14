'use client';

import { Add, Close, Search, Send } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { buscarCep, buscarCnpj, buscarCpfNoSig, criarSolicitacao } from '@/app/(clientes)/clientes/acoes';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { enviarArquivos, type ItemEnvio } from '@/lib/clientes/enviarArquivos';
import { camposEmBranco, type CampoObrigatorio } from '@/lib/clientes/obrigatorios';
import { EXTENSOES, MAX_MB, OUTROS, dataCurta, lerMoeda, problemaArquivo, tituloDocumento, type DocumentoExigido, type Perfil, type Pessoa } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

const ACEITOS = EXTENSOES.map((e) => `.${e}`).join(',');

/**
 * Nova solicitação: dados do cliente e anexos por documento da lista exigida (PJ ou PF), mais documentos com título
 * próprio incluídos aqui (viram linhas da solicitação, migração 0058). O cadastro pode abrir em
 * nome de um vendedor. "Buscar na Receita" (CNPJ) e "Buscar CEP" preenchem os campos com a base pública e avisam se o
 * cliente já existe no SIG2000; os campos seguem a tela Clientes 1/11 do SIG (migração 0059). Primeiro cria a solicitação (o banco valida CNPJ/CPF e duplicidade); depois envia os arquivos.
 */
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

  const campo = (nome: string) => formRef.current?.elements.namedItem(nome) as HTMLInputElement | null;
  /** Preenche com o que a consulta trouxe. Telefone e e-mail só se estiverem em branco (o vendedor pode ter um melhor). */
  const preencher = (dados: Record<string, string>) => {
    for (const [nome, valor] of Object.entries(dados)) {
      const c = campo(nome);
      if (!c || !valor) continue;
      if ((nome === 'telefone' || nome === 'email') && c.value.trim()) continue;
      const v = nome === 'cep' && valor.length === 8 ? `${valor.slice(0, 5)}-${valor.slice(5)}` : valor;
      // Preencher por código passa por cima do maxLength: corta aqui (a Receita às vezes manda complemento longo).
      c.value = c.maxLength > 0 ? v.slice(0, c.maxLength) : v;
    }
  };
  const textoSig = (x: { codigo: string; razao: string; cadastro: string; status: number }) =>
    `Já é cliente no SIG: código ${x.codigo} (${x.razao}), cadastrado em ${dataCurta(x.cadastro)}${x.status ? ', com status diferente de Normal' : ''}. Confira com o cadastro antes de abrir.`;

  async function buscarDoc() {
    const doc = campo('doc')?.value ?? '';
    setBuscando(true);
    setConsulta(null);
    try {
      if (tipo === 'PF') {
        const sig = await chamarAcao(() => buscarCpfNoSig(doc));
        setConsulta(sig ? { tipo: 'aviso', texto: textoSig(sig) } : { tipo: 'ok', texto: 'CPF ainda não é cliente no SIG.' });
        return;
      }
      const r = await chamarAcao(() => buscarCnpj(doc));
      if (r.ok) {
        const { email_cliente, ...resto } = r.dados;
        preencher({ ...resto, email: email_cliente, ramo: campo('ramo')?.value ? '' : r.dados.cnae.replace(/^\d+ - /, '').slice(0, 80) });
        const partes = [`Dados da Receita preenchidos. Situação: ${r.dados.situacao_receita || 'não informada'}.`];
        if (r.dados.situacao_receita && r.dados.situacao_receita !== 'ATIVA') partes.push('Atenção: o CNPJ não está ativo.');
        if (r.sig) partes.push(textoSig(r.sig));
        partes.push('A inscrição estadual não vem da Receita: preencha à mão.');
        setConsulta({ tipo: r.sig || (r.dados.situacao_receita && r.dados.situacao_receita !== 'ATIVA') ? 'aviso' : 'ok', texto: partes.join(' ') });
      } else {
        setConsulta({ tipo: 'erro', texto: r.erro + (r.sig ? ` ${textoSig(r.sig)}` : '') });
      }
    } catch (e) {
      setConsulta({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    } finally {
      setBuscando(false);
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
    const dados = {
      tipo,
      doc: v('doc'),
      razao: v('razao'),
      fantasia: v('fantasia'),
      cidade: v('cidade'),
      ramo: v('ramo'),
      contato: v('contato'),
      telefone: v('telefone'),
      email_cliente: v('email'),
      limite_solicitado: limite,
      compra_mensal: mensal,
      condicao_solicitada: v('condicao'),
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
      whatsapp: v('whatsapp'),
      cnae: v('cnae'),
      situacao_receita: v('situacao_receita'),
      // Um incluído com o mesmo nome de um da lista do tipo escolhido (trocou PJ/PF depois) já está coberto.
      documentos: incluidos.filter((n) => !daLista.some((d) => d.toLowerCase() === n.toLowerCase())),
    };
    // Campos e documentos marcados como obrigatórios nos Parâmetros (0068).
    const faltam = camposEmBranco(obrigatorios, dados);
    if (faltam.length) return setErro(`Preencha: ${faltam.join(', ')}.`);
    if (dados.uf && !/^[A-Z]{2}$/.test(dados.uf)) return setErro('Informe o estado com 2 letras (ex.: RJ).');
    const semArquivo = docsObrigatorios.filter((d) => !(anexos[d] ?? []).length);
    if (semArquivo.length) return setErro(`Anexe ${semArquivo.length > 1 ? 'os documentos obrigatórios' : 'o documento obrigatório'}: ${semArquivo.join(', ')}.`);
    // Só os documentos da lista do tipo escolhido (se trocou de PJ para PF, os anexos do outro tipo ficam de fora).
    const itens: ItemEnvio[] = nomesDocs.flatMap((doc) => (anexos[doc] ?? []).map((arquivo) => ({ documento: doc, arquivo })));
    setEnviando(true);
    try {
      const r = await chamarAcao(() => criarSolicitacao(dados));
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
              <input name="doc" autoComplete="off" required placeholder={tipo === 'PF' ? '000.000.000-00' : '00.000.000/0000-00'} className="mono" />
              <button type="button" className={`${s.botao} ${s.mini}`} disabled={buscando} onClick={buscarDoc}>
                <Search size={14} /> {tipo === 'PF' ? 'Conferir no SIG' : 'Buscar na Receita'}
              </button>
            </span>
          </label>
        </div>
        {consulta && <div className={consulta.tipo === 'ok' ? s.ok : consulta.tipo === 'aviso' ? s.aviso : s.erro}>{consulta.texto}</div>}
        <div className={s.grade2}>
          <label className={s.campo}>
            {tipo === 'PF' ? 'Nome completo' : 'Razão social'}
            <input name="razao" autoComplete="off" required maxLength={150} />
          </label>
          <label className={s.campo}>
            <span>
              Nome fantasia {opc('fantasia')}
            </span>
            <input name="fantasia" autoComplete="off" maxLength={100} />
          </label>
          <label className={s.campo}>
            <span>
              {tipo === 'PF' ? 'Data de nascimento' : 'Data de fundação'} {opc('fundacao')}
            </span>
            <input name="fundacao" type="date" />
          </label>
          <label className={s.campo}>
            <span>
              Inscrição estadual {opc('inscricao_estadual')}
            </span>
            <input name="inscricao_estadual" maxLength={20} placeholder="Ou ISENTO" />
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
              <input name="cep" inputMode="numeric" maxLength={9} placeholder="00000-000" className="mono" />
              <button type="button" className={`${s.botao} ${s.mini}`} disabled={buscando} onClick={buscarCepForm}>
                <Search size={14} /> Buscar CEP
              </button>
            </span>
          </label>
          <label className={s.campo}>
            <span>Logradouro {opc('logradouro')}</span>
            <input name="logradouro" maxLength={120} placeholder="Ex.: Rua do Engenho Novo" />
          </label>
          <label className={s.campo}>
            <span>Número {opc('endereco_numero')}</span>
            <input name="endereco_numero" maxLength={10} />
          </label>
          <label className={s.campo}>
            <span>
              Complemento {opc('complemento')}
            </span>
            <input name="complemento" maxLength={60} placeholder="Ex.: Loja B" />
          </label>
          <label className={s.campo}>
            <span>Bairro {opc('bairro')}</span>
            <input name="bairro" maxLength={60} />
          </label>
          <label className={s.campo}>
            Cidade
            <input name="cidade" required maxLength={60} />
          </label>
          <label className={s.campo}>
            <span>Estado (UF) {opc('uf')}</span>
            <input name="uf" maxLength={2} placeholder="RJ" style={{ textTransform: 'uppercase' }} />
          </label>
        </div>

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
              Telefone {opc('telefone')}
            </span>
            <input name="telefone" type="tel" maxLength={40} />
          </label>
          <label className={s.campo}>
            <span>
              WhatsApp {opc('whatsapp')}
            </span>
            <input name="whatsapp" type="tel" maxLength={40} />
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
          <label className={s.campo}>
            <span>
              Condição de pagamento desejada {opc('condicao_solicitada')}
            </span>
            <input name="condicao" maxLength={80} placeholder="Ex.: 28 dias, boleto" />
          </label>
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
    </div>
  );
}
