# Robô do SIG2000: cadastro do cliente aprovado

Criado em 14/12/2026. O acesso ao SIG2000 pelo IntegradorERP **só lê** clientes (não há rota para incluir). Para tirar a digitação do setor de cadastro, um robô preenche a tela **Clientes 1/11** (Cadastro de Clientes) do programa do SIG (`C:\SIG2000\EXECUTAVEIS\Clientes.exe`) com os dados da solicitação aprovada.

## Fases

| Fase | O que o robô faz | Quem salva |
|---|---|---|
| **1. Assistida** (atual) | Preenche a tela e relê cada campo. Nunca clica em salvar | A pessoa do cadastro confere e salva |
| **2. Automática** | Clica em Inserir, preenche, salva e confere | O robô |

A passagem para a fase 2 acontece quando **o setor de cadastro** definir quantas solicitações seguidas preenchidas sem correção bastam (o usuário avisa o Claude). Depois de salvo no SIG, a **baixa automática** (ESPECIFICACAO, item 10) acha o código pelo CNPJ/CPF e marca a solicitação como Cadastrada no SIG.

## Como funciona

| Peça | Arquivo | Papel |
|---|---|---|
| Mapa da tela | [scripts/clientes/robo-sig/mapa-sig.json](../../scripts/clientes/robo-sig/mapa-sig.json) | Cada campo da tela 1/11: aba, posição dentro do formulário, modo de digitação e de qual dado da solicitação vem |
| Mãos | [scripts/clientes/robo-sig/sig-tela.ps1](../../scripts/clientes/robo-sig/sig-tela.ps1) | PowerShell + Windows (sem instalar nada). Acha o formulário `TfrmClientesClientes`, acha cada campo pelo tipo e posição (tolerância 8 px), digita como teclado e relê |
| Cérebro | [scripts/clientes/robo-sig.ts](../../scripts/clientes/robo-sig.ts) | Lê a solicitação no banco (chave secreta do `.env.local`), monta o plano na ordem da tela, chama as mãos e mostra o que conferir |

Leitura da tela: o SIG é feito em Delphi com componentes DevExpress (`TcxDBTextEdit`, `TcxDBLookupComboBox`...). Cada campo tem janela própria e responde à leitura do Windows, inclusive nas abas escondidas. Na inspeção de 14/12 (cliente 31077) os **64 campos do mapa** foram achados e lidos com os valores certos.

**Trava de segurança:** o preenchimento só começa se o CNPJ/CPF e a razão social da tela estiverem **em branco** (cadastro novo, depois de Inserir). Com cliente carregado, o robô para sem digitar nada. Testado em 14/12 com o 31077 aberto: recusou.

## Uso (fase 1)

No computador com o SIG aberto na tela Clientes 1/11:

1. No SIG, clique em **Inserir** (cadastro em branco).
2. `npm run robo-sig -- CAD-0012` (o número da solicitação aprovada). Para só ver o plano, sem mexer no SIG: `npm run robo-sig -- CAD-0012 --ensaio`.
3. Não mexa no mouse nem no teclado enquanto ele digita (alguns segundos).
4. O robô lista o que ficou diferente do esperado e o que falta preencher à mão. Confira a tela e **salve**.

Outros modos das mãos, para manutenção: `powershell -File scripts\clientes\robo-sig\sig-tela.ps1 -Modo inspecionar` (valor de cada campo do mapa) e `-Modo listar` (todos os controles, para atualizar o mapa depois de uma versão nova do SIG).

Plano e resultado ficam em `dados-locais/clientes/robo/` (fora do git).

## Campos

| Tela do SIG | Vem de | Situação |
|---|---|---|
| Pessoa | Tipo (PJ = Jurídica, PF = Física) | No plano; antes do CNPJ (muda a máscara) |
| C.N.P.J / C.P.F. | CNPJ/CPF | No plano |
| Nascimento / Fundação | Fundação (Receita) | No plano |
| Razão Social, Nome Fantasia | Solicitação, em maiúscula | No plano |
| Inscrição Estadual / Municipal | Solicitação | No plano |
| E-Mail; E-Mail envio NF-e | E-mail do cliente; e-mail da NF-e (ou o do cliente) | No plano |
| CEP, Logradouro, Número, Complemento, Estado | Endereço da solicitação | No plano |
| Pessoa Contato | Contato | No plano |
| Telefone 1 (Comercial), Telefone 2 (WhatsApp) | Telefone, WhatsApp | No plano |
| Limite Crédito | Limite aprovado | No plano |
| Observações | **Parecer** escrito na aprovação (decisão de 14/12). Sem parecer: "dd/mm/aaaa- LIBERADO LIMITE DE R$ X/CONDIÇÃO" | No plano. O preenchimento vai só até a aba Observações (decisão de 14/12) |
| Bairro e Cidade | Códigos do SIG (ex.: 12282 SAMPAIO, 7043 RIO DE JANEIRO), aprendidos dos endereços dos clientes do SIG ([enderecos.ts](../../scripts/clientes/robo-sig/enderecos.ts)): 1º CEP exato; 2º cidade pela região do CEP (5 primeiros números) e bairro pelo nome dentro dela; só com 70% ou mais de concordância. Depois de digitar, relê o nome que o SIG mostra e compara | No plano. Sem decisão ou nome diferente = CONFERIR/lupa. Testado em 14/12: 22.079 endereços (2 min, cópia local renovada a cada 7 dias; `--atualizar-enderecos` força) |
| Vendedor | Código do vendedor no SIG (ex.: 242) | **Em aberto**: tabela usuário do portal → código do SIG |
| Modo de Cobrança, Prazo de Pagamento, Vencimento do Limite | Ex.: BLT, 028, 23/05/2052 | **Em aberto**: padrão ou condição aprovada? |
| Roteiro, Grau de Risco, Status, Tipo de Contribuinte, CST, Transportadora, Parâmetros (ex.: REVENDAS), Título do Endereço, País | - | **Em aberto**: o SIG sugere ou o cadastro define? |
| Ficha Cadastral | Caminho `\\Jae-srv-bd\SIG2000\ARQUIVOS\FICHA_CADASTRAL\<código>.htm` | Ideia: o robô gerar a ficha com os dados e documentos da solicitação |

O usuário está alinhando com o cadastro para onde vai cada dado em aberto. Mudança de destino = só o `mapa-sig.json` (coluna `origem`) e a função `montarPlano` do `robo-sig.ts`.

## Limites conhecidos

- Precisa da sessão do Windows **desbloqueada** e do SIG visível (o robô traz a janela para a frente e digita como teclado). Na fase 2, o computador do robô fica logado e sem bloqueio de tela.
- Campos de lista (Pessoa, Estado...) são preenchidos digitando o texto; confirmar no primeiro teste real se o SIG aceita assim ou se precisa abrir a lista.
- Mensagem do SIG no meio do preenchimento (ex.: CNPJ já cadastrado) ainda não é tratada: o campo aparece em "CONFERIR" e a pessoa resolve. Na fase 2, cada mensagem conhecida vira uma regra (parar e devolver o erro para a solicitação).
- Versão nova do SIG pode mexer nas posições: rodar `-Modo inspecionar`; campo não achado aparece em `naoAchados`.
