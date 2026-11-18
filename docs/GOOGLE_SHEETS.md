# Conectando a planilha Google (conta de serviço)

Passo a passo para o sistema **ler** a planilha "diária" do Google Sheets (uma aba por dia, nomeada `DD-MM-AAAA`).
Usado pelo botão **Ao vivo** e, depois, pelo corte automático das 22h. Leva uns 15 minutos.

A "conta de serviço" é um **usuário robô** do Google: a planilha é compartilhada com ele só para **leitura**, e o sistema usa a chave dele para ler. Ninguém precisa entregar senha pessoal, e os dados continuam privados (nada de "publicar na web" ou "qualquer pessoa com o link").

> **Regra de ouro:** o arquivo de chave (JSON) é uma senha. Ele fica só no seu computador, na pasta do projeto, com o nome `credenciais-google.json` (já protegido pelo `.gitignore`). Nunca no chat, e-mail, WhatsApp ou print.

---

## 1. Criar o projeto no Google Cloud

1. Acesse **console.cloud.google.com** com a conta Google que você usa no trabalho.
   - Se for a primeira vez, aceite os termos. **Não** precisa cadastrar cartão: tudo aqui é gratuito.
2. No topo da tela, clique no seletor de projeto (ao lado do logo "Google Cloud") → **Novo projeto**.
   - **Nome:** `jae-dados`
   - **Organização/Local:** deixe o que vier preenchido.
   - **Criar**. Espere alguns segundos e confira se o projeto `jae-dados` ficou selecionado no topo.

## 2. Ativar a API do Google Sheets

1. Menu (☰, canto superior esquerdo) → **APIs e serviços** → **Biblioteca**.
2. Busque **Google Sheets API** → clique nela → **Ativar**.

## 3. Criar a conta de serviço (o usuário robô)

1. Menu → **IAM e administrador** → **Contas de serviço** → **+ Criar conta de serviço**.
2. **Nome:** `jae-dados-leitor` (o ID é preenchido sozinho) → **Criar e continuar**.
3. Na tela "Conceder acesso a esta conta de serviço ao projeto": **não escolha nenhum papel**. Clique em **Continuar** e depois em **Concluir**.
   - Ela não precisa de permissão no Google Cloud: o único acesso dela será a planilha que você compartilhar no passo 5.
4. Na lista, anote o **e-mail** da conta. Ele tem este formato:
   `jae-dados-leitor@jae-dados-XXXXXX.iam.gserviceaccount.com` 

## 4. Gerar a chave (arquivo JSON)

1. Clique no e-mail da conta → aba **Chaves** → **Adicionar chave** → **Criar nova chave** → **JSON** → **Criar**.
2. O navegador baixa um arquivo `.json`.
3. **Mova** esse arquivo para a pasta do projeto (`Desktop\dashboard mod`) e **renomeie** para:
   ```
   credenciais-google.json
   ```
4. Apague a cópia que ficou em Downloads.

> **Se aparecer "A criação de chaves de conta de serviço está desativada"**: a empresa bloqueia isso por política do Google Workspace. Nesse caso, quem administra o Google da JAE precisa liberar para o projeto `jae-dados` (política `iam.disableServiceAccountKeyCreation`). Me avise que eu explico a alternativa.

## 5. Compartilhar a planilha diária com o robô

1. Abra a planilha "diária" no Google Sheets.
2. **Compartilhar** → cole o **e-mail da conta de serviço** (passo 3.4). "jae-dados-leitor@jae-dados.iam.gserviceaccount.com"
3. Permissão: **Leitor**.
4. **Desmarque** "Notificar pessoas" (o robô não lê e-mail) → **Compartilhar**.
   - Se o compartilhamento for bloqueado ("fora da organização"), é a mesma política do Workspace: precisa da liberação do administrador.
   - Se você não tem permissão de editar a planilha, peça para quem administra (monitoramento) fazer este passo.

## 6. Pegar o ID da planilha

Na barra de endereço da planilha:
```
https://docs.google.com/spreadsheets/d/ ESTE_TRECHO_É_O_ID /edit#gid=0
```
Copie o trecho entre `/d/` e `/edit` e cole no `.env.local`, numa linha nova:
```
GOOGLE_PLANILHA_DIARIA_ID=1dVW2qgJFOPptNR6p_kZVrKNn5xUiy72E0yZvZY4ZOzo
```
(sem espaço depois do `=`). O ID não é segredo, mas fica no mesmo arquivo por organização.

## 7. Avisar o Claude

Mande apenas: **"credencial Google pronta"**. Sem chave, sem conteúdo do JSON.
O Claude confere localmente (sem exibir a chave) se o robô consegue ler a planilha e as abas `DD-MM-AAAA`, e segue com o botão **Ao vivo**.

---

## Resumo do que fica onde

| Item | Onde | Segredo? |
|---|---|---|
| Arquivo de chave | `credenciais-google.json` na pasta do projeto (fora do git) | **Sim** |
| E-mail da conta de serviço | Dentro do JSON (`client_email`) | Não |
| ID da planilha | `.env.local` → `GOOGLE_PLANILHA_DIARIA_ID` | Não |
| Permissão do robô na planilha | Compartilhamento do Google Sheets: **Leitor** | — |

Quando o sistema for para a Vercel (corte das 22h), o conteúdo da chave vai para as variáveis de ambiente de lá; o Claude orienta nesse momento.

## Como saber se o acesso já foi liberado

No terminal, dentro da pasta do projeto:
```
npm run checar-google
```
Ele confere três coisas, sem exibir a chave: (1) o arquivo de chave, (2) o login do robô no Google, (3) o acesso à planilha.
- **"AINDA SEM ACESSO"**: o compartilhamento ainda não foi aprovado. Rode de novo mais tarde.
- **"ACESSO LIBERADO"**: mostra o nome da planilha e as últimas abas `DD-MM-AAAA`. Avise o Claude: "acesso Google liberado".

Outra forma: abra a planilha → **Compartilhar** e veja se o e-mail do robô aparece na lista de pessoas com acesso.

## Testar o painel Ao vivo antes da liberação

O painel (menu **Ao vivo**) já está pronto. Enquanto o Google não libera, ele pode ler um `.xlsx` local no mesmo formato (uma aba por dia):
```
AO_VIVO_ARQUIVO_TESTE=planilhas carga/ENTREGAS - 22.09-16.11(1).xlsx
```
no `.env.local`. **Quando o acesso sair, apague essa linha** e reinicie o `npm run dev`: o painel passa a ler a planilha Google.
