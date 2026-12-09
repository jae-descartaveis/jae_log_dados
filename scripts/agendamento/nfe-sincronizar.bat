@echo off
rem Robo da API de NF-e rodando NESTE computador (02/12/2026): a API so aceita conexoes do Brasil, entao
rem nao roda no GitHub Actions nem na Vercel (EUA). Chamado pelo Agendador de Tarefas do Windows, tarefa
rem "JAE - NF-e do Agendamento 09h" / 10h30 / 12h / 15h / 16h / 17h, de segunda a sabado (uma tarefa por horario).
rem Credenciais no .env.local. Log em dados-locais\nfe\sincronizacao.log (fora do git).
cd /d "%~dp0..\.."
if not exist "dados-locais\nfe" mkdir "dados-locais\nfe"
echo [%date% %time%] >> "dados-locais\nfe\sincronizacao.log"
call "C:\Program Files\nodejs\npx.cmd" tsx scripts\agendamento\nfe-sincronizar.ts >> "dados-locais\nfe\sincronizacao.log" 2>&1
