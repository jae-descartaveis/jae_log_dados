# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 1 | **Significado do texto entre parênteses nos nomes** (ex.: `AG. MAURICIO (MARCONI)`, `CAIO DIAS (CONECTA)`) e diferença entre `AG.` × `AGR.`. Você vai verificar. | Filtros e relatórios por esse campo |
| 2 | **Logo em vetor** (SVG, PDF ou AI). As imagens recebidas servem de referência, mas ficam serrilhadas no PDF e em telas de alta resolução. | Logo final na barra superior e nos relatórios |
| 2b | **Manual de marca / fonte institucional**, se existir (opcional). Sem ele, fica a Source Sans 3. | Nada; só ajuste fino |
| 3 | **Planilhas Google**: links, abas e o que cada uma contém. | Módulo de sincronização |
| 4 | **ROTA na base de devoluções**: é o bairro do cliente ou o nome da rota? | Cruzamento devoluções × operações |
| 5 | **"APOIO X"** deve ser agrupado com a rota "X"? | Ranking de rotas |
| 6 | **Catálogo de motivos**: o código 29 está duplicado e o 30 não existe. Qual é o correto? | Só a exibição do código |
| 7 | **Reimportar um dia já existente** deve atualizar os números? (proposta: sim) | Regra de importação |

## Contas a criar (quando formos para produção)

| # | Item |
|---|---|
| 8 | Projeto no **Supabase** (banco + login). |
| 9 | Conta na **Vercel** ligada ao GitHub (hospedagem). |
| 10 | **Conta de serviço Google** (leitura das planilhas). |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 11 | Instalar dependências e montar o esqueleto Next.js (layout, tokens do DESIGN.md, fontes Plex, ícones Carbon). | — |
| 12 | Login e perfis (admin / operador / leitor). | 8 |
| 13 | Importação do `.xlsx` com prévia e relatório de validação. | 8 |
| 14 | Dashboard com paridade de dados com o HTML inicial (Resumo, Por dia, Rotas, Equipe, Devoluções, Registros). | 13 |
| 15 | Exportação de relatórios (Excel / PDF / CSV). | 14 |
| 16 | Sincronização com Google Sheets. | 3, 10 |

## Concluídos recentemente

- Estrutura do projeto, README e regras de negócio (16/11/2026).
- Semáforo definido: régua única do PARÂMETRO do Excel, 98% / 95% (16/11/2026).
- Node.js v26 confirmado na máquina (16/11/2026).
- DESIGN.md criado (16/11/2026).
- Logo recebida; cores medidas e DESIGN.md refeito com a identidade JAE: teal, lima, cinza e papel (16/11/2026).
