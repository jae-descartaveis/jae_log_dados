# Corte das 22h (planilha Google → banco)

Todo dia às 22h17 (horário de Brasília) o GitHub roda `npm run corte-google`, que lê as abas de **ontem e hoje** (`DD-MM-AAAA`) da planilha Google "ENTREGAS" e grava no banco pela **mesma importação do upload**: só o que mudou, com antes/depois no histórico de importações.

- Arquivo do agendamento: `.github/workflows/corte-22h.yml`.
- Não depende do site estar no ar (roda nos servidores do GitHub, no plano gratuito do repositório privado).
- O GitHub pode atrasar o início (já atrasou horas). Por isso o corte grava **ontem e hoje**: mesmo que rode depois da meia-noite, o dia certo é gravado, e repetir não estraga nada (só grava o que mudou).
- Dia sem aba (fim de semana, feriado): o corte só registra "nada a gravar".
- O log do GitHub mostra só datas, IDs de carga, rotas e números; nomes de pessoas não são impressos.

## Prioridade entre as fontes (decisão de 18/11/2026)

A planilha Google é a **mesma** planilha "diária" que antes chegava baixada (`ENTREGAS - 22.09-16.11.xlsx`), só que em tempo real. Ela e o **dashboard Excel** têm a **mesma prioridade**:

- operações das duas fontes entram (nada é apagado);
- num mesmo campo com valores diferentes, vale a **importação mais recente**, e a mudança fica registrada com antes/depois;
- campo vazio nunca apaga um valor já gravado.

Fluxo normal: 22h a planilha Google grava o dia; de manhã o dashboard Excel é importado e grava só o que tiver de diferente ou a mais (placa, recebido por, base de devoluções).

Conferência em 18/11/2026: de 22/09 a 17/11 (39 dias), planilha Google e banco **não têm nenhuma diferença**.

## Configurar (uma vez, uns 5 minutos)

Os valores ficam guardados criptografados no GitHub e só o agendamento consegue lê-los. **Não cole esses valores no chat.**

1. Abra **github.com/jae-desenvolvimento/jae_log_dados** → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Crie estes 4 segredos (nome exatamente como abaixo; o valor vem dos seus arquivos locais):

| Nome do segredo | Valor |
|---|---|
| `SUPABASE_URL` | o valor de `NEXT_PUBLIC_SUPABASE_URL` no `.env.local` |
| `SUPABASE_SECRET_KEY` | o valor de `SUPABASE_SECRET_KEY` no `.env.local` |
| `GOOGLE_PLANILHA_DIARIA_ID` | o valor de `GOOGLE_PLANILHA_DIARIA_ID` no `.env.local` |
| `GOOGLE_CREDENCIAIS_JSON` | o **conteúdo inteiro** do arquivo `credenciais-google.json` (abra no Bloco de Notas, Ctrl+A, Ctrl+C) |

3. **Teste**: aba **Actions** → **Corte das 22h** → **Run workflow** → em "Dia a gravar" coloque `2026-11-17` → **Run workflow**. Em 1 a 2 minutos deve terminar verde com "0 nova(s), 0 alterada(s)" (o dia 17 já está igual no banco).
4. Pronto: a partir daí roda sozinho às 22h. Avise o Claude: **"corte configurado"**.

## Rodar à mão (no seu computador)

```
npm run corte-google                         # hoje
npm run corte-google -- --data 2026-11-18    # um dia
npm run corte-google -- --de 2026-11-01 --ate 2026-11-18 --previa   # só mostra o que mudaria
```

## Planilha de custos da equipe (pedágio, item 78)

A "PLANILHA DE CUSTOS DIARIO" é lida no mesmo agendamento, logo depois do corte. Ela relê os **últimos 7 dias**, porque o UTILIZADO é preenchido ao longo do dia e às vezes depois. O arquivo é um .xlsx no Drive, baixado pela API do Drive, que já está ativada no projeto do robô.

- **Segredo no GitHub**: `GOOGLE_PLANILHA_CUSTOS_ID`, com o ID do arquivo (o trecho entre `/d/` e `/edit` da URL). Sem ele, o passo só avisa e não falha.
- **No computador**: a mesma variável no `.env.local`.
- **Custo real** = UTILIZADO. Todos os tipos da coluna CUSTO entram: pedágio, estacionamento, abastecimento, descarga etc. UTILIZADO vazio = ainda não informado.
- **Rota**: vem do nome da pessoa na equipe do dia na planilha diária. Quando o nome não casa com uma operação só, o lançamento fica "sem rota definida" e o total do dia continua certo. Regras em `src/lib/monitoramento/importacao/custos.ts`.

```
npm run custos                                          # últimos 7 dias
npm run custos -- --de 2026-09-22 --ate 2026-11-19 --previa
```

## Planilha de vales (itens 47 e 54)

Lida no mesmo agendamento, depois da planilha de custos, relendo os **últimos 7 dias** (o STATUS é preenchido ao longo do dia). Planilha Google nativa "VALES (ACOMPANHAMENTO)", já compartilhada com o robô.

- **Segredo no GitHub**: `GOOGLE_PLANILHA_VALES_ID` (sem ele, o passo só avisa).
- **Na Vercel** (para o Ao vivo): variável `GOOGLE_PLANILHA_VALES_ID` com o mesmo ID.
- **No computador**: a mesma variável no `.env.local`.

```
npm run vales                                           # últimos 7 dias
npm run vales -- --de 2026-09-22 --ate 2026-11-23 --previa   # nada antes de 22/09/2026
```

## Planilha de devoluções (item 66)

Cópia online do "Dashboard de Entregas JAE" (planilha Google nativa, compartilhada com o robô). São lidas só as abas **BASE DEV-REENT** e **MOTIVOS RETORNOS**, pela mesma importação do upload: grava só o que é novo ou mudou, com antes/depois, e sem mudança não registra nada. A BASE_DIARIA dessa cópia fica de fora: as operações vêm do corte das 22h. As abas DASHBOARD são só fórmulas.

Roda 4 vezes por dia: 06:23, 10:13 e 22:43 (antes do robô do Fusion) e no corte das 22h. A importação nunca apaga: uma NF que está no banco e sumiu da planilha aparece no log como "no banco e não mais na planilha (mantidas)", para conferir.

- **Segredo no GitHub**: `GOOGLE_PLANILHA_DEVOLUCOES_ID` (sem ele, o passo só avisa).
- **Ocorrências do SAC** (01/12/2026): passo no corte das 22h e depois do Fusion; segredo `GOOGLE_PLANILHA_OCORRENCIAS_ID` (sem ele, só avisa).
- **Na Vercel** (para o Ao vivo e o botão Enviar para o dashboard): variável `GOOGLE_PLANILHA_DEVOLUCOES_ID` com o mesmo ID.
- **No computador**: a mesma variável no `.env.local` (já configurada).

## Enviar para o dashboard (item 84)

No Ao vivo, o botão **Enviar para o dashboard** (admin e operador) grava o dia como está agora: operações (planilha diária), devoluções, vales e custos da equipe, pela mesma importação do corte, com autoria de quem clicou. Serve para gerar o PDF do dia no fim do expediente, sem horário fixo. O corte das 22h roda depois e corrige o que ainda estiver incompleto (só grava o que mudou). Cada fonte é um passo independente: se uma falhar, as outras seguem e o resultado mostra qual falhou. Os custos só entram se `GOOGLE_PLANILHA_CUSTOS_ID` também estiver na Vercel; sem ela, o passo é pulado e os custos chegam no corte.

```
npm run devolucoes                                      # grava o que mudou
npm run devolucoes -- --previa                          # só mostra
```

## Robô do Fusion no GitHub (item 67)

Arquivo: `.github/workflows/fusion-diario.yml`. Roda às **06:23** (rotas saem às 6h), às **10:13** (rotas criadas durante a manhã) e às **22:43** (depois do corte), lê os romaneios de ontem e hoje e grava as NFs de cada rota. Enquanto os segredos do Fusion não existirem, só avisa e termina verde.

1. **Teste antes no computador**: no `.env.local`, acrescente duas linhas (fora do git; não cole no chat):
   ```
   FUSION_USUARIO=seu_usuario
   FUSION_SENHA=sua_senha
   ```
   e rode `npm run fusion -- --testar-login` (sem janela e sem a sessão salva, para testar o login de verdade). Se aparecer "Sessão do Fusion ok", o login automático funciona. Se não, avise o Claude: a estrutura do formulário (só nomes de campos) fica em `dados-locais/fusion/login-formulario.json` para o ajuste.
2. No GitHub (mesma tela dos outros segredos), crie mais dois: **`FUSION_USUARIO`** e **`FUSION_SENHA`**.
3. Teste: **Actions → Romaneios do Fusion → Run workflow** (dia vazio = hoje). Deve terminar verde com "Sessão do Fusion ok" e a contagem gravada.
   - Se falhar só no GitHub (e funcionar no computador), o Fusion pode estar bloqueando acessos de fora do Brasil (os servidores do GitHub ficam nos EUA). Nesse caso fica a tarefa agendada no computador.
