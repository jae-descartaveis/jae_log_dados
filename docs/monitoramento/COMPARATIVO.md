# Comparativo entre períodos

Menu **Comparativo** (barra de cima). Item 52 da lista. Código: `src/lib/monitoramento/dados/comparativo.ts` (regras) e `src/components/monitoramento/comparativo/` (tela).

## Como funciona

1. **Escolha dos períodos** (topo): Meses, Semanas, Dias ou Intervalo livre; Período A × Período B. Cada lado aceita vários valores (ex.: a 1ª quinzena de outubro × a 1ª de novembro; REGRAS, regra 47).
   - Atalhos: mês × anterior, semana × anterior, último dia × mesmo dia da semana anterior.
   - O padrão é o período do último dia com operação (B) × o anterior (A).
   - Os períodos ficam no endereço (`/comparativo?tipo=mes&a=2026-10&b=2026-11`): dá para salvar ou mandar o link.
2. **Período em andamento**: se um dos lados ainda não terminou (vai além do último dia com dados), os dois são cortados no **mesmo intervalo** (ex.: 01–17/10 × 01–17/11). Um aviso mostra o corte e permite comparar os períodos inteiros. Não vale para Dias nem Intervalo livre.
3. **Filtros** de rota, motorista e ajudante valem para os dois lados (mesma regra do dashboard: nas devoluções, só a rota filtra).
4. **Quadro geral**: cada indicador com A, B, diferença, variação e o **proporcional** (por dia corrido do período, até o último dia com dados, ou a cada 100 pedidos; decisão de 26/11/2026: dias sem operação contam, para o período com menos dias de operação aparecer em baixa).
   - Cor: verde = melhorou, vermelho = piorou, cinza = indicador neutro (só informa, ex.: pedidos).
   - Total e proporcional têm cor própria: podem apontar para lados opostos quando os períodos têm tamanhos diferentes.
5. **O que explica a diferença**: clicar num indicador abre a quebra por motivo, setor, rota, cliente ou motorista (devoluções) ou por rota, motorista ou ajudante (operação), do maior impacto para o menor. Nas devoluções, clicar num item lista as notas dos dois períodos.

## Indicadores (primeira versão)

| Grupo | Indicador | Melhor quando | Proporcional |
|---|---|---|---|
| Operação | Pedidos, Realizadas, Operações | (neutro) | por dia corrido |
| Operação | Eficiência; Rotas no verde | sobe | — |
| Operação | Rotas no vermelho | desce | — |
| Devoluções | Ocorrências; Cancelamentos (qtd.); Reentregas (qtd.) | desce | a cada 100 pedidos |
| Devoluções | Cancelamentos (R$); Reentregas (R$); Valor arriscado | desce | por dia corrido |
| Devoluções | Reentregas em aberto (NFs) | desce | — |

"Reentregas em aberto" é medido até hoje: períodos mais antigos tiveram mais tempo para se resolver. Enquanto não houver fonte de confirmação de entrega (item 40), toda reentrega não cancelada conta como em aberto.

## Próximos passos

- Vários períodos lado a lado (ex.: últimos 6 meses), item 61.
- Linha do tempo com os dois períodos sobrepostos (1º dia de operação, 2º, ...).
- Bloco do comparativo no relatório PDF.
- Novas quebras conforme o uso mostrar necessidade.
