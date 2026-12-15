# Estoque: telas e regras

Módulo criado em 07/12/2026. É o quarto sistema do portal, com capa na tela Sistemas e acesso por usuário na tela Usuários (Leitor, Operador, Administrador). Foi feito para ser leve e de pouco acesso:

- não há robô nem tarefa em segundo plano;
- o SIG2000 só é consultado quando alguém digita um código.

## Picking (`/estoque/picking`)

Substitui a aba **PICKING** das planilhas "GP 85 / GP 101 / GP 661 Armazenagem & Endereçamento" (cópias locais em `dados-locais/estoque/`, fora do git).

- **Aba Galpões** (a primeira, e onde a tela abre): a ilustração de cada galpão (imagens do setor, desde 08/12/2026, em `public/estoque/galpoes/gp-85.webp`, `gp-101.webp`, `gp-661.webp`), lado a lado, as três no mesmo formato 4:3 (1600 × 1200) com o mesmo fundo verde contínuo (09/12/2026: o desenho recortado do fundo original e posto sobre um degradê verde, sem borda esticada nem desfoque) e um logo só (o de cima à esquerda; o de baixo à direita saiu). Passar o mouse destaca o cartão e cobre o desenho com uma máscara teal com o número do galpão em fonte grande; clicar abre a aba do galpão. O "Ver endereço" continua com o desenho 3D, que marca a rua e o prédio.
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
- **Ver endereço** (todos, ícone de local em cada linha): pop-up com o desenho do galpão, a rua pintada e a caixa do prédio marcada, mais o endereço por extenso e os outros endereços do mesmo produto no galpão.
- **Imprimir etiqueta** (todos, ícone de impressora nas linhas com produto; 08/12/2026): pop-up que pede altura, lastro, ponta, fração, chegada (hoje), validade, conferente e armazenista, mostra a prévia e imprime a **etiqueta de recebimento**, cópia da aba ETIQUETA ARMAZENAGEM da planilha do GP 85: mesmas colunas, linhas, fontes, cores, bordas, caixas e logo, em A4 paisagem a 62%, com as medidas tiradas do arquivo e do print da planilha. Da linha vêm a descrição, o código e o endereço (85 . 4 . 5 . 0 . 1). **Quantidade** = lastro × altura + ponta, a fórmula da planilha (G10 = J11*J10+J8). LOTE fica em branco. Conferente e armazenista ficam lembrados no navegador para a próxima etiqueta. Nada é gravado. Desenho em [lib/estoque/etiqueta.ts](../../src/lib/estoque/etiqueta.ts); pop-up em [components/estoque/EtiquetaRecebimento.tsx](../../src/components/estoque/EtiquetaRecebimento.tsx); logo em `public/estoque/etiqueta-logo.png` (o da planilha).
- **Apagar** (operador e administrador): lixeira com confirmação.
- **Leitor:** só consulta.

### Layout dos galpões

O desenho de cada galpão fica em [lib/estoque/layouts.ts](../../src/lib/estoque/layouts.ts). Ele foi redesenhado a partir das imagens "LAYOUT GALPÃO 85 / 101 / 661 JAE" do setor, nas mesmas coordenadas.

- **3D:** a planta gira 30° e é vista de cima, inclinada. As estantes ficam em pé, com as caixas dos prédios na tampa, e as áreas (recebimento, escritório...) são paredes baixas. No "Ver endereço", o corredor da rua fica pintado e a caixa do prédio sobe em teal, acima das estantes. O desenho fica em [components/estoque/MapaGalpao.tsx](../../src/components/estoque/MapaGalpao.tsx).
- **Estantes:** cada estante é dividida em lados de rua. Uma estante dupla tem o lado ímpar da rua da esquerda e o lado par da rua da direita.
- **Prédios:** cada prédio é uma caixa. Os prédios 1 e 2 ficam na primeira linha, o 3 e o 4 na segunda, e assim por diante. O número de linhas de cada rua vem do maior prédio da rua no WMS (07/12/2026).
- **Lados:** o lado par fica à esquerda do corredor e o ímpar à direita (confirmado pelo setor em 08/12/2026; `IMPAR_A_ESQUERDA = false`).
- **A confirmar com o setor:** o prédio 1 fica em cima. Para inverter, mude `PREDIO_1_EM_CIMA` no arquivo.
- **Fora do desenho:** as ruas abaixo não aparecem nas imagens. No pop-up, elas aparecem com o aviso "não está no desenho".
  - GP 85: ruas 05, 06, 08, 09 e 10 (381 das 675 posições);
  - GP 101: ruas 55, 56 e 57;
  - GP 661: o desenho não tem o nome das ruas (20 a 26), então ainda não marca nada.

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

## Mapa de pallets (`/estoque/pallets`, 08/12/2026)

Ficou em espera por algumas horas em 08/12/2026 e voltou no mesmo dia, com o desenho abaixo.

Segunda feature do Estoque, no modelo da tela "Mapa de Pallets" do WMS Nexus. Mostra a ocupação de todos os endereços do galpão, e não só os de picking.

**O consolidado é o nosso sistema** (decisão de 08/12/2026): ele faz o papel que a planilha fazia, juntando saldo ao vivo, movimentação do WMS quase ao vivo e a facilidade de editar. Nada é mudado no WMS. Três fontes:

| O quê | De onde vem | Por quê |
|---|---|---|
| Posições de picking (nível 0) | Tela Picking do sistema, por cima do WMS | É a designação, editada aqui |
| Pallets aéreos e os demais endereços (produto, lote, saldo, empenho) | WMS, lido de hora em hora das 7h às 19h pelo robô e na hora pelo botão **Atualizar do WMS** | Entradas e mudanças de endereço continuam no coletor |
| Saldo do produto | SIG ao vivo (a mesma consulta do pop-up do Picking; sem resposta do SIG, a última coleta do Compras) | É o estoque da empresa |

- A aba PORTA PALETE da planilha **não entra mais** no mapa: os aéreos vêm do WMS. A importação da aba continua existindo, mas o mapa não a usa.
- **Endereço de picking que o WMS não tem** também aparece (conta em "Picking fora do WMS").
- **Reaproveitamento:** a leitura do WMS do Agendamento não serve aqui (ela traz a conferência por nota, sem endereço). O saldo do SIG reaproveita a consulta do Picking e a coleta do Compras.

- **Abas dos galpões:** GP 85, GP 101 e GP 661 (`?galpao=101` abre direto).
- **Indicadores** (do mapa combinado): endereços, ocupados, vagos, ocupação, posições de picking e saldo no WMS.
- **Ruas** (coluna da esquerda): ocupados / endereços de cada rua, com barra. Clicar abre a rua.
- **Prédios da rua** (centro): um quadro por prédio, com os níveis de cima para baixo e os apartamentos coloridos:
  - **Ocupado** (escuro): com saldo;
  - **Empenhado** (amarelo): com saldo e parte reservada (empenho; só nos endereços que vêm do WMS);
  - **Hachurado:** sem posição de picking, mostrando o WMS;
  - **Vazio** (verde claro);
  - **Posição de picking** (canto teal): o endereço está na tela Picking.
- **Filtros:** busca de produto (código ou descrição; no Picking e, nos demais endereços, no WMS; buscando um código, aparece o quadro de saldo SIG × WMS do produto), que apaga os apartamentos sem o produto e mostra quantos achou em cada rua, e filtro de prédio.
- **Lateral:** ocupação, resumo e os 10 produtos com mais saldo no galpão. Clicar num produto busca onde ele está.
- **Clique no apartamento:** pop-up com a posição de picking (código, descrição, situação), o que diz o WMS (código, descrição, unidade, saldo, empenho, priorização) e o quadro **Saldo do produto: SIG × WMS**: saldo no SIG ao vivo, soma no WMS dos três galpões, quanto em cada galpão e a diferença (em vermelho se não é zero). O SIG não separa galpão, por isso a comparação soma os três. Se o Picking e o WMS não batem, aparece o aviso de divergência.

De onde vêm os dados:

- **Rota do WMS:** `nexus/v1/wms_endereco/portal?deposito=<galpão>&armazem=01&tipo=estoque`, a mesma da tela do Nexus (achada no código público do site em 08/12/2026). Uma linha por produto em endereço; endereço vazio vem sem produto. Só leitura, com o login e as tentativas do robô do Agendamento (`getNexus` em [lib/agendamento/wms.ts](../../src/lib/agendamento/wms.ts)).
- **Porta única:** a leitura é guardada no banco e a tela lê do banco. O robô [estoque-wms-mapa.yml](../../.github/workflows/estoque-wms-mapa.yml) ([scripts/estoque/wms-mapa.ts](../../scripts/estoque/wms-mapa.ts)) lê os três galpões de hora em hora, das 07h às 19h, de segunda a sábado (em teste desde 08/12/2026; o GP 661 leva cerca de 3 s). A tela lê sozinha só se a cópia passou de 70 minutos, e o botão **Atualizar do WMS** lê na hora. Duas leituras em menos de 1 minuto viram uma.
- **Contagens diferentes das do Nexus**, de propósito: os números contam o mapa combinado (Picking por cima do WMS), e as ruas contam endereços ocupados / endereços, enquanto o Nexus conta linhas produto × endereço (ex.: rua 50 "380 / 653").
  - **Endereço repetido no WMS:** o 101.52.16.00.25 está cadastrado duas vezes, com códigos diferentes; aqui conta uma vez (3.373 endereços; o Nexus mostra 3.374).
- **Ainda não tem:** a visão 3D e o zoom da tela do Nexus.

## Menus (09/12/2026)

Na ordem da barra: **Picking**, **Aéreo**, **Mapa de pallets**, **Alerta de saldo**, **Consulta** e **Divergências**. A tela **Importar** saiu; a carga da planilha do galpão continua pelo terminal (ver "Carga da planilha" abaixo). Aéreo, Alerta de saldo e Consulta são só leitura e juntam o SIG2000 com o WMS: nada é gravado em nenhum dos dois.

### Base comum (Aéreo, Alerta de saldo e Consulta)

- **WMS:** a última leitura guardada no banco (`est_wms_posicoes`, robô de hora em hora, a mesma do Mapa de pallets). Nenhuma dessas telas lê o WMS na hora.
- **SIG2000:** a coleta do Compras (`cp_produtos`, `cp_estoque`, `cp_vendas_mes`, `cp_vendas_dia`, `cp_feriados`). Só o detalhe da Consulta consulta o SIG na hora.
- **Picking × aéreo:** picking é o nível 0 (a aba PICKING das planilhas só tem nível 0); **aéreo (pulmão) é do nível 1 para cima**.
- **Média diária:** como no Compras, vendas dos 3 meses fechados + mês atual até ontem ÷ dias úteis do mesmo período (sem sábado, domingo e feriados), só que por código (o Compras agrupa por Código Compras).
- **Curva ABC:** pelo valor vendido nos 7 meses, por código (A até 80% do total, B até 95%, C o resto), como no Compras.
- **Dias de estoque e categorias:** as faixas do Compras: ruptura (< 1 dia ou sem saldo), crítico (< 10), atenção (< 40), estoque ok (< 65), excesso (65 ou mais). Sem venda no período = **sem giro**.
- **Cópia de 5 minutos:** o servidor guarda a base por 5 minutos (abrir o detalhe de um produto não relê tudo). O botão Recalcular / Recarregar relê na hora.
- Código em [lib/estoque/consolidado.ts](../../src/lib/estoque/consolidado.ts) (regras e tipos) e [lib/estoque/consolidadoBanco.ts](../../src/lib/estoque/consolidadoBanco.ts) (leitura).

## Aéreo (`/estoque/aereo`, 09/12/2026)

Mesmo formato do Picking, para os endereços de pulmão.

- **Aba Galpões:** as mesmas ilustrações do Picking; clicar abre o galpão. `?galpao=101` abre direto.
- **Lista:** uma linha por produto em endereço do WMS do nível 1 para cima, em ordem de endereço, mais os endereços vazios da última leitura ("Vazio"). Colunas: endereço, lado, código, descrição, saldo WMS (com a unidade), empenho, dias (saldo do endereço ÷ média diária) e estoque do SIG.
- **Filtros:** busca (código, descrição ou endereço), rua, nível e situação (ocupadas ou vazias).
- **Ver endereço:** o mesmo pop-up do Picking, com a rua e o prédio marcados no desenho e os outros endereços do mesmo produto no galpão.
- **Só leitura:** quem muda o pulmão é o WMS. O GP 661 quase não tem aéreo no WMS (8 linhas em 09/12/2026).

## Alerta de saldo (`/estoque/alertas`, 09/12/2026)

Duas vistas, com filtro de galpão e busca:

- **Picking (reposição):** um alerta por produto quando o saldo do picking fica **abaixo da faixa de alerta** (amarelo, padrão 75%) ou **abaixo da faixa crítica** (vermelho, padrão 50%) da capacidade de referência. Mostra os galpões e endereços de picking do sistema, a curva, a média diária, a capacidade, o saldo, o percentual e, para repor, o saldo do aéreo (WMS) e os 3 endereços com mais saldo ("sem aéreo" quando o pulmão não tem o produto).
  - **Capacidade de referência** = a **capacidade definida no produto**, se houver; senão, média diária × dias da curva (padrão **A 5, B 12, C 20 dias**, do quadro "Classificação ABC / DD.Estoque" da aba Apoio da planilha do GP 85). As colunas CAP. PICKING, MAX PICKING e MINIMO PICKING da aba PICKING existem, mas estão vazias nas três planilhas. A coluna Capacidade fica em negrito teal quando vem do produto.
  - **Parâmetros** (botão no topo da tela, 09/12/2026; operador e administrador gravam, leitor só vê): dias de estoque no picking de cada curva (A, B, C) e as duas faixas do alerta (alerta e crítica, em %, a crítica menor que a de alerta). Embaixo, a lista dos produtos com capacidade definida (com quem alterou), cada um com o lápis para editar. Tabela `est_parametros` (migração 0048); enquanto a migração não roda, valem os padrões e a tela avisa que não dá para gravar.
  - **Capacidade do produto** (lápis na coluna Capacidade do alerta, ou no detalhe do produto na Consulta, seção "Picking"): quantidade que cabe no picking do produto, na unidade de venda. Vale no lugar da curva, também para produto sem venda no período. **Usar a curva** apaga a capacidade e volta ao cálculo. Tabela `est_capacidade_picking` (por código, vale para os três galpões).
  - Parâmetros e capacidades valem na hora (não entram na cópia de 5 minutos).
  - **Picking = planilha + SIG** (decisão do usuário, 09/12/2026: "não quero saber de saldo e endereço do WMS" no picking). Os endereços são os do sistema (carregados da aba PICKING) e o **saldo é o estoque do SIG2000** (última coleta), que não separa galpão: por isso o alerta é **por produto**, com todos os galpões onde ele tem picking. Do WMS, só o aéreo (para saber de onde repor).
  - Produto sem venda no período e sem capacidade definida não entra.
- **Aéreo (dias de estoque):** um alerta por produto e galpão com saldo no aéreo: saldo no aéreo, endereços, média diária, **dias de estoque do pulmão** (saldo no aéreo ÷ média diária), **categoria** do Compras e estoque do SIG. Ordem: ruptura primeiro, depois crítico, atenção, ok, excesso e sem giro.
- Clicar no código abre o produto na Consulta.
- Leitura de 09/12/2026, já com o saldo do SIG: 270 alertas de picking (217 abaixo de 50%, 70 com aéreo para repor) e 681 produtos no aéreo.

## Consulta (`/estoque/consulta`, 09/12/2026)

Todos os produtos com saldo no SIG, no aéreo do WMS ou com endereço de picking (cerca de 2.250 em 09/12/2026), numa busca direta. Picking = endereços da planilha + saldo do SIG; do WMS só entra o aéreo.

- **Lista:** código, descrição, estoque SIG, aéreo do WMS (com o número de endereços), endereços de picking do sistema, curva, média diária, dias de estoque (pelo saldo do SIG) e categoria. Mostra até 300 linhas; a busca filtra as demais.
- **Busca:** código (aceita 4790 ou 479-0), descrição ou endereço de picking. **Mostrar:** todos, com endereço de picking, com saldo no aéreo, ou com saldo no SIG e sem picking. Filtro de categoria.
- **Detalhe** (clicar na linha; `?codigo=000479-0` abre direto): painel lateral com
  - **Saldo:** estoque SIG (ao vivo), aéreo por galpão (saldo e número de endereços), dias de estoque e categoria;
  - **SIG2000:** grupo/subgrupo, situação/tipo, cadastro, custo de aquisição, preço, último recebimento e última venda;
  - **Compras:** comprador, família, fornecedor, Código Compras, observação, curva e média, vendas dos 7 meses (barras) e pedidos em aberto com a previsão;
  - **Picking:** capacidade do picking (a definida no produto ou a da curva, com o lápis para definir) e os endereços de picking do sistema por galpão;
  - **Aéreo (WMS):** os endereços do produto do nível 1 para cima nos três galpões (nível, saldo, empenho).

## Divergências (`/estoque/divergencias`, 08/12/2026)

Aba ao lado do Picking. Confronta o Picking (planilha, a base consolidada) com o WMS.

- **Os três galpões juntos:** a lista mostra GP 85, 101 e 661 ao mesmo tempo, com a coluna Galpão. O filtro de galpão (Todos, GP 85, GP 101, GP 661) é opcional; `?galpao=85` abre já filtrado. Cada galpão mostra a data da sua última comparação.
- **Só quando alguém clica:** o botão **Comparar** (operador e administrador) lê o WMS na hora e compara. Com "Todos", compara os três galpões em sequência, um por vez. Nada roda sozinho.
- **Tipos de divergência** (posição a posição do Picking, mais o nível 0 do WMS):

| Tipo | Quando |
|---|---|
| Produto diferente | A planilha diz um produto e o WMS tem outro produto com saldo no endereço |
| Disponível × WMS ocupado | A planilha diz DISPONÍVEL e o WMS tem produto com saldo |
| Sem saldo no WMS | A planilha diz um produto e o endereço está vazio no WMS |
| Endereço não existe no WMS | O endereço do Picking não está cadastrado no WMS |
| Picking só no WMS | Endereço de nível 0 com saldo no WMS que não está na planilha |

  O WMS ter o produto da planilha junto com outros produtos no mesmo endereço não é divergência.
- **Decisão** em cada divergência aberta:
  - **Planilha certa:** fica em "Planilha certa: corrigir no WMS". A correção no WMS é feita lá, à mão: o sistema só encontra as divergências e não grava nada no WMS (decisão de 08/12/2026).
  - **WMS certo:** corrige o Picking na hora: troca o código, grava o produto do WMS, deixa a posição disponível, apaga a posição (endereço que não existe no WMS) ou cria a posição (picking só no WMS). Quando o WMS tem mais de um produto no endereço, escolhe-se qual.
  - Quem decidiu e quando fica registrado.
- **Comparação seguinte:** as abertas são refeitas do zero; as "planilha certa" que continuam iguais ficam esperando; as que sumiram (corrigidas no WMS) vão para **Resolvidas no WMS**.
- **Filtros:** situação (abertas, planilha certa, WMS certo, resolvidas), tipo e busca por código, descrição ou endereço.

Primeira medição (08/12/2026, antes da aba existir):

| Galpão | Produto diferente | Disponível × ocupado | Sem saldo | Não existe | Só no WMS |
|---|---|---|---|---|---|
| GP 85 | 80 | 149 | 39 | 29 | 731 |
| GP 101 | 62 | 32 | 24 | 39 | 112 |
| GP 661 | 21 | 12 | 123 | 59 | 19 |

### Gravar no WMS: o que existe (levantamento de 08/12/2026)

Levantado no código público do site do WMS (jae.wmsnexus.com.br). Só a leitura do JavaScript da página; nenhuma gravação foi feita.

| O quê | Rota | Serve para |
|---|---|---|
| Cadastro de endereços | `api/wms/v3/enderecos` (POST cria, PUT altera, DELETE apaga; a tela deles também importa em lote de um Excel) | Criar os endereços que a planilha tem e o WMS não (divergência "endereço não existe no WMS"). Campos: local (armazém), código, descrição, prioridade, depósito, rua, prédio, nível, apartamento |
| Acerto de inventário rotativo | `inventario/rotativo/acerto` (entrada ou saída de quantidade num endereço, processada depois) | Corrigir o saldo de um produto num endereço. Mexe no estoque do WMS e do Protheus |
| Transferência entre endereços | não está no site: é feita no app do coletor | Mudar um produto de endereço junto com o pallet |

Usado pelo sistema: **nada**. Em 08/12/2026 chegou a existir um botão "Criar no WMS" (cadastro de endereços); o usuário decidiu tirar a subida ao WMS e ficar só com o encontro das divergências.

O que o WMS mostra num endereço é o **saldo** (estoque), não uma designação. Mudar o produto de um endereço no WMS sem mover o pallet de verdade deixa o WMS diferente do galpão. Por isso a correção de produto é uma transferência ou um acerto, e não um cadastro.

Não achamos no site onde fica o "produto de picking do endereço" (se existe como cadastro). Decidido em 08/12/2026: não precisa.

Observação: o endereço 101.52.16.00.25 está cadastrado duas vezes no WMS, uma delas com o código no formato errado (com pontos). Corrigir no WMS à mão.

## Pedido de venda (`/estoque/pedidos`, 15/12/2026)

Aba com o marcador de ao vivo. Traz a tela Separação / Pedido de venda / Listagem do WMS Nexus, só leitura.

- **De onde vem:** rota `WMS_MOV_PEDVENDA?dataDe=&dataAte=` do WMS, pelo mesmo `getNexus` e o mesmo token (`ag_wms_token`) do Agendamento e do Mapa de pallets. Cada pedido tem carga, cliente, transportadora, emissão e itens; um item está separado quando tem o separador (`user_separacao`).
- **Leitura compartilhada:** uma cópia por dia de emissão em `est_pv_leituras`. Quem abrir a tela usa a mesma cópia; o WMS só é lido de novo se a cópia tiver mais de 55 s, e só com a tela aberta (seg a sex, 6h às 19h, aba visível). Os pedidos só são regravados quando mudam (assinatura sha1), e a tela só baixa a lista quando a versão muda. Hoje e ontem se atualizam; dias anteriores ficam na cópia (botão Atualizar relê). Cópias com mais de 60 dias são apagadas.
- **Indicadores:** na primeira linha, maiores, pedidos e andamento (itens separados / itens); na segunda, não iniciados → em separação → separados, ligados por setas. Clicar filtra a lista. Separadores ativos (separaram nos últimos 30 min) e itens na última hora ficam em texto em cima da tabela Por conferente.
- **Papelaria:** cada item é batido com o grupo do produto no SIG (`cp_produtos.grupo`, que o Compras já puxa). O pedido fica **só papelaria**, **contém papelaria** ou **sem papelaria**; Indicadores no formato número / total: só, contém e sem papelaria sobre todos os pedidos; com papelaria finalizados (já separados) e com papelaria a separar sobre os pedidos com papelaria (só + contém). Conta como papelaria o grupo 125 PAPELARIA (em `est_pv_parametros`, sem tela para mudar: o botão saiu em 15/12/2026, porque os grupos de marca não são papelaria). O SIG tem um campo **tipo de separação** no produto que pode substituir o grupo, mas ele não vem na API (cadastro, estoques e itens de pedido conferidos em 15/12/2026).
- **CSV:** botão no topo, no formato da exportação do Monitoramento (BOM, `;`, campos entre aspas), com a lista como está filtrada: uma linha por pedido (emissão, pedido, carga, cliente, transportadora, itens, separados, andamento, situação, papelaria, itens de papelaria, conferentes, última separação).
- **Lista:** com altura própria (mín. 520 px), pedido, carga, cliente, transportadora, itens separados/total, andamento, situação, papelaria e última separação; busca, filtros por situação, papelaria e carga; clicar abre os itens (grupo do SIG, quem separou e quando).
- **Por conferente** (abaixo da lista): uma linha por quem separou no WMS (`user_separacao`): pedidos em que separou, pedidos concluídos (fez a última separação de um pedido já todo separado), itens, parte dos itens separados do dia, itens de papelaria, itens na última hora, itens/hora entre a primeira e a última separação (a partir de 15 min de trabalho), primeira e última separação e se está ativo (separou nos últimos 30 min). Respeita o filtro de carga; clicar filtra a lista pelos pedidos daquele conferente; clicar no cabeçalho ordena a coluna (padrão: mais itens primeiro).
- **Dia:** navegação pelo dia de emissão (anterior, data, próximo, Hoje); `?dia=AAAA-MM-DD` abre direto.

## Carga da planilha (terminal)

A tela Importar saiu do menu em 09/12/2026. A carga das abas PICKING e PORTA PALETE de uma planilha "GP xx Armazenagem & Endereçamento" (.xlsx ou .xlsm) continua pelo terminal.

- **Troca o galpão inteiro:** a importação apaga todas as posições do galpão e grava as da planilha (o porta-palete também, se a planilha tem a aba; sem a aba, o porta-palete fica como está).
- **Registro:** cada carga fica em `est_importacoes`.
- **Comando:** `npm run estoque-picking -- "dados-locais/estoque/GP 85 Armazenagem & Endereçamento.xlsm" [outros] [--previa]` (`lerPlanilhaPicking` e `importarGalpao`). `--previa` só mostra o que seria gravado. Foi assim que entrou a base inicial. Com `--so-porta-palete`, grava só a aba PORTA PALETE e não mexe no Picking (que pode ter sido editado na tela).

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

## Banco (migrações 0043, 0046, 0047, 0048 e 0072)

- `perfis.papel_estoque` e `papel_estoque_atual()`: acesso ao módulo. Quem administra usuários já entra como administrador.
- `est_picking`: galpão, rua, prédio, nível, apto, código (null = disponível), quem alterou e quando. O endereço não é único, porque um mesmo endereço pode ter dois produtos.
- `est_importacoes`: cargas da planilha (galpão, arquivo, posições, avisos, quem).
- `est_wms_posicoes` (0046): cópia do WMS, uma linha por produto em endereço (código, descrição, unidade, saldo, empenho, priorização). Trocada a cada leitura do galpão.
- `est_porta_palete` (0047): aba PORTA PALETE da planilha (galpão, endereço, código, status, lastro, altura, PLT).
- `est_comparacoes` e `est_divergencias` (0047): cada comparação com o WMS e as divergências (tipo, endereço, código da planilha, produtos do WMS, situação, quem decidiu e quando).
- `est_parametros` (0048): uma linha com os dias de estoque no picking por curva (A, B, C), as faixas do alerta (alerta e crítica) e quem alterou.
- `est_capacidade_picking` (0048): capacidade do picking definida à mão por código, com quem alterou e quando.
- `est_wms_mapas` (0046): resumo de cada galpão na última leitura (indicadores, ruas, estado de cada endereço, produtos com mais saldo), quando e por quem.
- `est_pv_leituras` e `est_pv_parametros` (0072): cópia do Pedido de venda por dia de emissão (pedidos em jsonb, assinatura, quando leu, quando mudou) e os grupos do SIG que contam como papelaria.
- **Leitura:** RLS libera para quem tem papel no Estoque.
- **Gravação:** só pelo servidor (chave secreta), depois de conferir o papel.
- **Dados do produto:** a lista e a consulta usam a chave secreta, porque `cp_produtos` e `cp_estoque` são do Compras.

## Arquivos

| O quê | Onde |
|---|---|
| Tela Picking | [src/app/(estoque)/estoque/picking/page.tsx](../../src/app/(estoque)/estoque/picking/page.tsx) · [components/estoque/Picking.tsx](../../src/components/estoque/Picking.tsx) · [components/estoque/MapaGalpao.tsx](../../src/components/estoque/MapaGalpao.tsx) · [components/estoque/estoque.module.css](../../src/components/estoque/estoque.module.css) |
| APIs | [api/estoque/picking](../../src/app/api/estoque/picking/route.ts) (listar, criar, editar, apagar) · [api/estoque/produto](../../src/app/api/estoque/produto/route.ts) (produto pelo código) |
| Divergências | [src/app/(estoque)/estoque/divergencias/page.tsx](../../src/app/(estoque)/estoque/divergencias/page.tsx) · [components/estoque/Divergencias.tsx](../../src/components/estoque/Divergencias.tsx) · [api/estoque/divergencias](../../src/app/api/estoque/divergencias/route.ts) · [lib/estoque/divergencias.ts](../../src/lib/estoque/divergencias.ts) · [lib/estoque/divergenciasBanco.ts](../../src/lib/estoque/divergenciasBanco.ts) · [migração 0047](../../supabase/migrations/0047_estoque_porta_palete_divergencias.sql) |
| Mapa de pallets | [src/app/(estoque)/estoque/pallets/page.tsx](../../src/app/(estoque)/estoque/pallets/page.tsx) · [components/estoque/MapaPallets.tsx](../../src/components/estoque/MapaPallets.tsx) · [components/estoque/pallets.module.css](../../src/components/estoque/pallets.module.css) · [api/estoque/pallets](../../src/app/api/estoque/pallets/route.ts) · [lib/estoque/pallets.ts](../../src/lib/estoque/pallets.ts) · [lib/estoque/palletsBanco.ts](../../src/lib/estoque/palletsBanco.ts) · [migração 0046](../../supabase/migrations/0046_estoque_mapa_pallets.sql) |
| Pedido de venda | [src/app/(estoque)/estoque/pedidos/page.tsx](../../src/app/(estoque)/estoque/pedidos/page.tsx) · [components/estoque/PedidosVenda.tsx](../../src/components/estoque/PedidosVenda.tsx) · [components/estoque/pedidos.module.css](../../src/components/estoque/pedidos.module.css) · [api/estoque/pedidos](../../src/app/api/estoque/pedidos/route.ts) · [lib/estoque/pedidosVenda.ts](../../src/lib/estoque/pedidosVenda.ts) · [lib/estoque/pedidosVendaBanco.ts](../../src/lib/estoque/pedidosVendaBanco.ts) · [migração 0072](../../supabase/migrations/0072_estoque_pedidos_venda.sql) |
| Regras e tipos | [lib/estoque/picking.ts](../../src/lib/estoque/picking.ts) · [lib/estoque/layouts.ts](../../src/lib/estoque/layouts.ts) (desenho dos galpões) |
| Banco | [lib/estoque/pickingBanco.ts](../../src/lib/estoque/pickingBanco.ts) · [lib/estoque/produtoSig.ts](../../src/lib/estoque/produtoSig.ts) |
| Aéreo, Alerta de saldo e Consulta | [components/estoque/Aereo.tsx](../../src/components/estoque/Aereo.tsx) · [components/estoque/Alertas.tsx](../../src/components/estoque/Alertas.tsx) · [components/estoque/Consulta.tsx](../../src/components/estoque/Consulta.tsx) · [api/estoque/aereo](../../src/app/api/estoque/aereo/route.ts) · [api/estoque/alertas](../../src/app/api/estoque/alertas/route.ts) · [api/estoque/consulta](../../src/app/api/estoque/consulta/route.ts) · [api/estoque/parametros](../../src/app/api/estoque/parametros/route.ts) · [components/estoque/ParametrosPicking.tsx](../../src/components/estoque/ParametrosPicking.tsx) · [migração 0048](../../supabase/migrations/0048_estoque_parametros_picking.sql) · [lib/estoque/consolidado.ts](../../src/lib/estoque/consolidado.ts) · [lib/estoque/consolidadoBanco.ts](../../src/lib/estoque/consolidadoBanco.ts) |
| Carga da planilha (terminal) | [lib/estoque/planilha.ts](../../src/lib/estoque/planilha.ts) · [scripts/estoque/importar-picking.ts](../../scripts/estoque/importar-picking.ts) |
| Migração | [supabase/migrations/0043_estoque.sql](../../supabase/migrations/0043_estoque.sql) |
| Capa | [public/sistemas/estoque.webp](../../public/sistemas/estoque.webp) |
