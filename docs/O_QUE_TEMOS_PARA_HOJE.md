# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 1 | **Significado do texto entre parênteses nos nomes** (ex.: `AG. MAURICIO (MARCONI)`, `CAIO DIAS (CONECTA)`) e diferença entre `AG.` × `AGR.`. Você vai verificar. | Filtros e relatórios por esse campo |
| 2 | **Logo em vetor** (SVG, PDF ou AI). As imagens recebidas servem de referência, mas ficam serrilhadas no PDF e em telas de alta resolução. | Logo final na barra superior e nos relatórios |
| 2b | **Manual de marca / fonte institucional**, se existir (opcional). Sem ele, fica a Source Sans 3. | Nada; só ajuste fino |
| 3 | **Solicitar ao pessoal do monitoramento acesso às planilhas Google** e levantar links, abas e o que cada uma contém. | Módulo de sincronização |
| 3b | **Buscar com o pessoal do monitoramento os dashboards diários anteriores** (planilhas de dias passados), para carregar o histórico. | Gráficos de evolução, visões semanal e mensal |
| 4 | **ROTA na base de devoluções**: é o bairro do cliente ou o nome da rota? | Cruzamento devoluções × operações |
| 5 | **"APOIO X"** deve ser agrupado com a rota "X"? | Ranking de rotas |
| 6 | **Catálogo de motivos**: o código 29 está duplicado e o 30 não existe. Qual é o correto? | Só a exibição do código |
| 7 | **Reimportar um dia já existente** deve atualizar os números? (proposta: sim) | Regra de importação |
| 18 | **Relatório PDF: 5 decisões** em [RELATORIOS_PDF.md §6](RELATORIOS_PDF.md#6-decisões-pendentes-com-você) (pré-seleção, modelos salvos, tabelas longas, "gerado por", envio automático). | Módulo de PDF |

## Contas a criar

| # | Item |
|---|---|
| 8 | Projeto no **Supabase** (banco + login). **Passo a passo em [SUPABASE.md](SUPABASE.md)**; ao terminar, mande "Supabase pronto". |
| 9 | Conta na **Vercel** ligada ao GitHub (hospedagem). Só quando formos publicar. |
| 10 | **Conta de serviço Google** (leitura das planilhas). Depende do item 3. |

## Para você conferir

| # | Item |
|---|---|
| 17 | **Navegar pela visualização parcial** (`npm run dev` → http://localhost:3000) e dizer o que mudar: conteúdo, ordem, visual. |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 12 | Login e perfis (admin / operador / leitor). | 8 |
| 13 | Importação do `.xlsx` pela tela, com prévia, relatório de validação e gravação no banco. **Primeira carga: a planilha de 13/11, pelo mesmo fluxo** (porta única de dados, REGRAS §5). | 8 |
| 14 | Dashboard lendo **só do banco**; remover o modo local. Histórico acumulado de vários dias. | 13 |
| 15 | Relatório PDF com blocos escolhidos ([proposta](RELATORIOS_PDF.md)). | 14, 18 |
| 15b | Exportação em Excel (CSV de operações já existe). | 14 |
| 19 | Carga do histórico de dashboards anteriores, pelo fluxo de importação. | 3b, 13 |
| 16 | Sincronização com Google Sheets. | 3, 10 |

## Concluídos recentemente

- Estrutura do projeto, README e regras de negócio (16/11/2026).
- Semáforo definido: régua única do PARÂMETRO do Excel, 98% / 95% (16/11/2026).
- Node.js v26 confirmado na máquina (16/11/2026).
- DESIGN.md criado (16/11/2026).
- Logo recebida; cores medidas e DESIGN.md refeito com a identidade JAE: teal, lima, cinza e papel (16/11/2026).
- Visualização parcial no ar em modo local: 6 abas com os dados do HTML inicial, lendo a planilha de 13/11 (16/11/2026).
- Cancelamentos/Reentregas do painel seguem a base de devoluções, como o Excel (16/11/2026).
