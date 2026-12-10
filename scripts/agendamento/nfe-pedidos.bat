@echo off
rem Botao "Buscar agora" dos itens da NF-e (10/12/2026): atende os pedidos da tela. Chamado pelo Agendador de
rem Tarefas, tarefa "JAE - NF-e pedidos da tela", a cada 2 minutos de segunda a sexta, das 7h as 19h.
rem A API de NF-e so aceita conexoes do Brasil, por isso roda neste computador (ver nfe-sincronizar.bat).
rem Log em dados-locais\nfe\pedidos.log (fora do git); so escreve quando ha pedido.
cd /d "%~dp0..\.."
if not exist "dados-locais\nfe" mkdir "dados-locais\nfe"
call "C:\Program Files\nodejs\npx.cmd" tsx scripts\agendamento\nfe-pedidos.ts >> "dados-locais\nfe\pedidos.log" 2>&1
