# Estoque: telas e regras

Módulo criado em 07/12/2026. É o quarto sistema do portal, com capa na tela Sistemas e acesso por usuário na tela Usuários (Leitor, Operador, Administrador). Foi feito para ser leve e de pouco acesso:

- não há robô nem tarefa em segundo plano;
- o SIG2000 só é consultado quando alguém digita um código.

## Picking (`/estoque/picking`)

Substitui a aba **PICKING** das planilhas "GP 85 / GP 101 / GP 661 Armazenagem & Endereçamento" (cópias locais em `dados-locais/estoque/`, fora do git).

- **Abas dos galpões:** GP 85, GP 101 e GP 661. O endereço `?galpao=101` abre direto na aba.
- **Lista:** uma linha por posição de picking, em ordem de endereço, com uma linha mais forte separando as ruas.
  - **Endereço:** rua-prédio-nível-apto (ex.: `01-05-00-01`). Ao passar o mouse aparecem o endereço completo `85 . 1 . 5 . 0 . 1` e quem alterou por último.
  - **Lado:** ímpar ou par, pelo número do prédio (aba LADOS DE RUA da planilha).
  - **Código:** sem código, a posição aparece como **DISPONÍVEL** (o "DISPONIVEL" da planilha).
  - **Descrição, Estoque e Último recebimento:** do SIG2000, explicados abaixo.
  - **REPETIDO:** marca o endereço que tem mais de uma posição.
- **Filtros:**
  - busca por código, descrição ou endereço;
  - rua;
  - situação: todas, ocupadas ou disponíveis.
  
  O contador mostra quantas posições aparecem e quantas estão disponíveis.
- **Nova posição / Editar** (operador e administrador): pop-up com Rua, Prédio, Nível, Apartamento e Código do produto.
  - **Código vazio:** a posição fica disponível.
  - **Formato:** o código é o reduzido do SIG (`000479-0`). A tela aceita `479-0` ou `4790` e completa sozinha.
  - **Consulta ao SIG:** meio segundo depois de parar de digitar, o pop-up mostra descrição, estoque e último recebimento.
  - **Código inexistente:** se o código não existe no SIG, não grava.
  - **Endereço ocupado:** se o endereço já tem outra posição no galpão, a tela avisa e pede confirmação. Um endereço com dois produtos fica marcado como REPETIDO.
  - **Mudar o endereçamento:** é editar a posição. Para trocar o endereço, mude os números; para trocar o produto, mude o código.
- **Apagar** (operador e administrador): lixeira com confirmação.
- **Leitor:** só consulta.

### De onde vêm descrição, estoque e último recebimento

Os três dados vêm do SIG2000, da empresa 1 e do almoxarifado AMC:

| Dado | Origem no SIG |
|---|---|
| Descrição | `PRO_DESC` |
| Estoque | saldo físico no AMC, com a unidade de venda |
| Último recebimento | data (`ULT_DAT`) e quantidade (`ULT_QTD`) da última entrada |

- **Na lista:** os dados vêm das tabelas `cp_produtos` e `cp_estoque`, preenchidas pela coleta do Compras (06:30 e 19:00, segunda a sábado). Abrir a lista não consulta o SIG.
- **Ao digitar um código:** os dados vêm direto do SIG (`produtos_consultar` e `produtos_estoques`, cerca de 0,6 s). Se o SIG não responder, a tela usa a última coleta e avisa.
- **Sem estoque no AMC:** o saldo aparece como 0.

Esses dados não são gravados na posição; a posição guarda só o endereço e o código.

A coluna "ULTIMO REC" da planilha vinha de outra planilha (RESUMO). No sistema, o último recebimento é o do SIG.

## Importar (`/estoque/importar`, só administrador)

Carrega a aba PICKING de uma planilha "GP xx Armazenagem & Endereçamento" (.xlsx ou .xlsm).

- **Leitura:** o Excel é lido no navegador e só as posições vão ao servidor.
- **Troca o galpão inteiro:** a importação apaga todas as posições do galpão e grava as da planilha. Antes, a tela pede confirmação mostrando quantas posições existem hoje.
- **Registro:** cada carga fica em `est_importacoes`.
- **Terminal:** `npm run estoque-picking -- "dados-locais/estoque/GP 85 Armazenagem & Endereçamento.xlsm" [outros] [--previa]` faz o mesmo, com a mesma leitura e a mesma gravação (`lerPlanilhaPicking` e `importarGalpao`). Foi assim que entrou a base inicial.

Regras de leitura:

- **Colunas:** achadas pelo nome do cabeçalho (CODIGO, DEP ou GALPÃO, RUA, PRED, NIV, APT), porque cada galpão tem uma ordem diferente.
- **Colunas ignoradas:** as demais colunas da planilha não são lidas (descrição, saldo, lado, verificação, pulmão, porta-palete, curva). Elas vêm do SIG ou são calculadas.
- **Galpão:** cada planilha é de um galpão. A linha com a coluna do galpão vazia assume o galpão do arquivo.
- **Endereço incompleto:** se falta rua, prédio, nível ou apartamento, a linha não entra (com aviso).
- **Código:** "DISPONIVEL" ou vazio vira posição disponível. Código fora do formato `000000-0` também vira disponível (com aviso).
- **Repetidas:** linhas iguais (mesmo endereço e código) entram uma vez.

Base inicial, das planilhas de 27/11 a 02/12/2026:

| Galpão | Posições | Disponíveis | Produtos |
|---|---|---|---|
| GP 85 | 675 | 171 | 491 |
| GP 101 | 736 | 58 | 668 |
| GP 661 | 426 | 23 | 394 |

## Banco (migração 0043)

- `perfis.papel_estoque` e `papel_estoque_atual()`: acesso ao módulo. Quem administra usuários já entra como administrador.
- `est_picking`: galpão, rua, prédio, nível, apto, código (null = disponível), quem alterou e quando. O endereço não é único, porque um mesmo endereço pode ter dois produtos.
- `est_importacoes`: cargas da planilha (galpão, arquivo, posições, avisos, quem).
- **Leitura:** RLS libera para quem tem papel no Estoque.
- **Gravação:** só pelo servidor (chave secreta), depois de conferir o papel.
- **Dados do produto:** a lista e a consulta usam a chave secreta, porque `cp_produtos` e `cp_estoque` são do Compras.

## Arquivos

| O quê | Onde |
|---|---|
| Tela Picking | [src/app/(estoque)/estoque/picking/page.tsx](../../src/app/(estoque)/estoque/picking/page.tsx) · [components/estoque/Picking.tsx](../../src/components/estoque/Picking.tsx) · [components/estoque/estoque.module.css](../../src/components/estoque/estoque.module.css) |
| APIs | [api/estoque/picking](../../src/app/api/estoque/picking/route.ts) (listar, criar, editar, apagar) · [api/estoque/produto](../../src/app/api/estoque/produto/route.ts) (produto pelo código) |
| Regras e tipos | [lib/estoque/picking.ts](../../src/lib/estoque/picking.ts) |
| Banco | [lib/estoque/pickingBanco.ts](../../src/lib/estoque/pickingBanco.ts) · [lib/estoque/produtoSig.ts](../../src/lib/estoque/produtoSig.ts) |
| Importação | [src/app/(estoque)/estoque/importar/](../../src/app/(estoque)/estoque/importar/) · [lib/estoque/planilha.ts](../../src/lib/estoque/planilha.ts) · [scripts/estoque/importar-picking.ts](../../scripts/estoque/importar-picking.ts) |
| Migração | [supabase/migrations/0043_estoque.sql](../../supabase/migrations/0043_estoque.sql) |
| Capa | [public/sistemas/estoque.webp](../../public/sistemas/estoque.webp) |
