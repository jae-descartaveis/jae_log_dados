// Opções das listas suspensas da tela Clientes 1/11 do SIG2000, lidas da própria tela em 14/12/2026
// (public/robo-sig/sig-tela.ps1 -Modo foto-lista). São cadastros do SIG, não dados de cliente.
// Se o SIG ganhar uma opção nova, ela aparece na lista ao reler a tela; até lá, o campo aceita o código digitado.
// Descrições que o SIG corta na tela terminam em "…".

export interface OpcaoSig {
  codigo: string;
  descricao: string;
}

const lista = (t: string): OpcaoSig[] =>
  t
    .trim()
    .split('\n')
    .map((l) => {
      const [codigo, descricao] = l.split('|');
      return { codigo: codigo.trim(), descricao: (descricao ?? '').trim() };
    });

/** Ficha Financeira → Modo de Cobrança. */
export const MODOS_COBRANCA = lista(`
BLO|BOLETO OBJETIVA
BLT|BOLETO
BON|BONIFICAÇÃO
CAC|CARTAO C/D
CHQ|CHEQUE
COM|COMODATO
DEB|DEBITO C/C
DEP|DEPOSITO
DIN|DINHEIRO
FAT|FATURAMENTO
LIC|LICITACAO
MAS|MASAN
PER|PERDA POR INADIMPLEN…
SOD|BOLETO SODEXO
[/:|BOLETO JAE
`);

/** Ficha Financeira → Prazo de Pagamento (ordem do SIG). */
export const PRAZOS_PAGAMENTO = lista(`
001|A VISTA
002|2DD
004|10 DD
006|06 DD
007|07 DD
008|28/35/45 DD
009|14/21/28 DD
014|14 DD
015|15 DD
016|17DD
017|30/45 DD
018|28/35/42 DD
019|30/40 DD
021|21 DD
022|21/28 DD
023|22 DD
024|28 DD E
025|34 DD
026|21 DD
027|21/49DD
028|28 DD
029|28/35 DD
030|30 DD
031|30/40 DD
032|30/40/50 DD
033|30/45/60 DD
034|30/50 DD
035|35 DD
036|35/42/56 DD
037|35/56 DD
038|38/45/52 DD
039|35/45/55 DD E
040|40 DD
041|40/50/60 DD
042|42/49 DD
043|40/50 DD
044|28/35/45 DD
045|45 DD
046|45/60 DD
047|45/55/65 DD
048|40/50/60/70
049|36 DD
050|50 DD
051|50/60/70 DD E
053|30 DD
054|35/42 DD
055|ANTECIPADO
056|57DD
057|40/50/60 DD
059|50/60 DD
060|35/65 DD
061|59DD
062|10/30 DD
098|15 + FEC.07 DD
099|7/21
10|16 DD
10 D|10 MES SEGUINTE
100|7/14DD
101|37DD
102|48 DD
103|50/70 DD
104|14 DD
105|20 DD
106|45/60/75 DD
107|65/75/85 DD
108|55/65/75 DD
109|30/50 DD
110|21/28/35 DD
111|7/14/21/28DD
114|21/35/42 DD
115|21/35 DD
116|14/35 DD
120|70 DD
121|30/60/90/120DD
13 D|13 MES SEGUINTE
16 D|16 MES SEGUINTE
22D|22 MES SEGUINTE
25|25 DD
25 d|25 MES SEGUINTE
26 D|26 MES SEGUINTE
28 D|28 MES SEGUINTE
30 D|30 MES SEGUINTE
35|35/45 DD
46|46 DD
47|35/40 DD
60|37/44/51/58 DD
64|64 DD
65|65 DD
66|66
90|90 DD
99|SAPORE
BON|BONIFICAÇÃO
C01|42 DD E
C02|60 DD C
C05|45/55/65 DD
C06|14/21 DD
C07|5 MES SEGUINTE
C08|20 MES SEGUINTE
C09|20/05
C10|5DD
C11|28/43 DD
C16|14/21/30DD
C20|30/60 DD
C23|15 MES SEGUINTE
C24|14/28 DD
C25|28/35/42/49DD
C26|28/42/56 DD
C27|21/28/35/42/49 DD
C28|25/35/45/55 DD
C29|15/28/35 DD
C30|A VISTA/30/60 DD
C32|28/35/42/49/56DD
C33|A VISTA/15/30/45/60/6…
C34|14/21/28 DD
C35|40/50/60/70/80DD
C36|35/48/60DD
C37|7/14/21DD
C38|40/50/65/85DD
C39|10/17 DD
C40|42/49/56 DD
C41|35/42/49/56 DD
C42|28/56/84D
C43|30/40/50/60
C44|49 DD
C45|14/21/28/35/42/49/56…
C46|30/40/50/60DD
C47|30/34/45DD
C48|14/21/28/35/42/49…
C49|40/50/60/70DD
C50|26/33/40/47 DD
C51|60/75/90/105 DD
C52|60/70/80/90DD
C53|14/21/28/35DD
C54|15/30/45
C55|30/45/60DD
C56|28/35/42 DD
C57|7/14/21/28/35DD
C58|21/28/35/42/49/56/63…
C59|56/60/70/80DD
C60|04DD
C61|14/21/28/35/42DD
C62|20/40/60 DD
C63|15/30 DD
C64|28/35/42/49/54DD
C65|21/28/35/49DD
C66|28/56 DD
C67|21/28/35/42
C68|21/42DD
C69|30/60/90
C70|42/56 DD
C71|49/56/63 DD
C72|42/49/56/63 DD
C75|45/75D
C76|21/42/60
C77|60/70/80 DD
C78|50/65 DD
C79|14/28/42DD
C80|28/45DD
C81|59/67/77/87D
C82|65/95 D
C83|45/55 D
C84|9/16
C85|50/60/70/80D
C86|49/56D
C87|55/65
C88|52/63/78/83D
C89|A VISTA/28/35/42DD
C90|26 DD
C91|A VISTA /7/14DD
C92|38DD
D01|35/45/55/65D
D02|35/42/50D
D03|34/41/49D
D04|55 D
D05|43D
D06|28/42DD
D07|14/21/28/42DD
D08|45/52/59/71
D09|35/42/49
D10|A VISTA / 14 / 21DD
D11|48/55/62/69D
D12|53 DD
D13|60/90/120DD
D14|30/45/60/75/90
D15|A VISTA / 7DD
D16|25/35 DD
D17|28/49DD
D18|17/48
D19|45/65/85/105/125DD
D20|30/60/90/120
D21|35/42DD
D22|8DD
D23|30/45/60/75/90/105
D24|14/28/35
D25|30/45/60/75
D26|45/52/59
D27|28/35/42/49/56/63/70/…
D28|7/28DD
D29|58DD
D30|47DD
D31|35/42/49/56/63
D32|11DD
D33|27 DD
D38|12DD
D39|33DD
D40|A VISTA 14/21 33%
D41|23DD
D42|26/33/40/47/54
D43|32DD
D44|39DD
D45|15/35
D46|25/35/45
D47|30/35/45
D49|12 MES SEGUINTE
D50|DIA FIXO
D51|25/45DD
D52|A VISTA/14DD
D53|15/45DD
D54|28/35/42/56DD
D55|ANALISE
D56|56DD
D57|14/42
D58|25/35/45/60
D59|14/21/42
D60|20/30
D61|34DD
D62|52DD
D63|17/38DD
D64|40/60/75
D66|20/39/49
D67|A VISTA  28DD
D68|50/62DD
D69|25/45/52DD
D70|20/30/40
D71|14/42/55 DD
D72|21/28/35/42/49/56DD
FAT|FAT
`);

/** Ficha Financeira → Flag de Orçamento. */
export const FLAGS_ORCAMENTO = ['Sem ou Com Orçamento', 'Com Orçamento', 'Sem Orçamento'];
/** Ficha Financeira → Tipo de Contribuinte. */
export const TIPOS_CONTRIBUINTE = ['Todos/CONTRB', 'Pessoa Jurídica Ltda.', 'Não Contrib PJ S/A', 'CONSUMIDOR FINAL'];
/** Ficha Financeira → CST do Cliente. */
export const CSTS_CLIENTE = ['0 - Contribuinte do Imposto', '1 - Contribuinte do Imposto como Consumidor Final', '2 - Não Contribuinte do Imposto'];

/** Aba Parâmetros → ATIVIDADE (lida da tela em 15/12/2026; o SIG mostra a descrição, que é o que o robô digita). */
export const ATIVIDADES = lista(`
13|BANCOS
4|CLIENTES COORPORATIVOS
8|CLINICAS E HOSPITAIS
23|CLINICAS-LOJA
20|CLUBES
15|COLEGIOS/FACULD/CURSO/CRECHES
28|COMERCIO ATACADISTA
10|COMERCIO VAREJISTA
6|CONCESSIONÁRIA
18|CONDOMINIOS
14|CONSERVADORA DE LIMPEZA
19|CONSTRUTORAS
1|COZINHAS INDUSTRIAIS
2|GERAL
27|HORTIFRUTI
16|HOTEL/PENSAO/POUSADA/MOTEL
21|IGREJAS
17|INDUSTRIA
7|LANCHONETES
9|LOJAS DE RUA
25|MERCADOS
11|ORGAO PUBLICO
5|OUTROS
24|PADARIA/PANIFICADORA
26|PESSOA FISICA
12|POSTO DE GASOLINA
3|RESTAURANTES/BARES
22|REVENDAS
`);
/** Cabeçalho → Grau de Risco (lida em 15/12/2026). */
export const GRAUS_RISCO = ['A', 'B', 'C', 'NIVEL'];
/** Aba Vendas → Isento PIS/COFINS. */
export const SIM_NAO = ['Não', 'Sim'];

/**
 * Valores que o robô põe em todo cadastro novo, iguais aos do cliente modelo (31077) que o cadastro enviou em
 * 15/12/2026. Exceção de cliente (tabela de rede, outro grupo) o cadastro ajusta no SIG antes de salvar.
 */
export const FIXOS_SIG = {
  status: 'Normal',
  tituloEndereco: 'Endereço Comercial',
  pais: '1058',
  fone1Tipo: 'Comercial',
  fone2Tipo: 'WhatsApp',
  flagOrcamento: 'Sem ou Com Orçamento',
  transportadora: '1',
  tabelaPrecos: '001',
  grupoClientes: '2',
  pedidoWeb: 'Sim',
  aceitarTroca: 'Não',
  depositarComissao: 'Não',
  /** Vencimento do limite sugerido na aprovação (o do cliente modelo). */
  vencimentoLimite: '2052-05-23',
};
/** Tarifa Bancária (aba Vendas): 1,90 quando o modo de cobrança é FAT (pedido de 15/12/2026); senão fica como o SIG sugere. */
export const TARIFA_FATURADO = { modo: 'FAT', valor: '1,90' };

/** Sugestão de Tipo de Contribuinte e CST pela inscrição estadual: com IE, contribuinte; sem IE, não contribuinte. */
export const contribuintePorIE = (ie: string) =>
  /\d/.test(ie) && !/isent/i.test(ie)
    ? { tipo: 'Todos/CONTRB', cst: '0 - Contribuinte do Imposto' }
    : { tipo: 'CONSUMIDOR FINAL', cst: '2 - Não Contribuinte do Imposto' };

/** Aba Vendas → Tipo de Saída Padrão: sempre 512 (pedido da gerência). */
export const TIPO_SAIDA_PADRAO = '512';

export const descricaoModo = (c: string) => MODOS_COBRANCA.find((o) => o.codigo === c)?.descricao ?? '';
export const descricaoPrazo = (c: string) => PRAZOS_PAGAMENTO.find((o) => o.codigo === c)?.descricao ?? '';
export const rotuloOpcao = (c: string, d: string) => (d ? `${c} — ${d}` : c);
