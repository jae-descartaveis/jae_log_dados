@echo off
rem Transportadoras (11/12/2026): captura o CUSTO / FRETE do romaneio assim que ele sai no Fusion (o valor
rem que vale; depois o Fusion muda sozinho). Le so os romaneios de ontem e hoje que ainda nao tem o custo
rem congelado no banco. Chamado pelo Agendador de Tarefas, tarefa "JAE - Fusion romaneios novos", a cada
rem 15 minutos, de segunda a sabado, das 5h as 21h. Roda neste computador porque o agendamento do GitHub
rem atrasa ate 2 horas. Log em dados-locais\fusion\novos.log (fora do git).
cd /d "%~dp0..\.."
if not exist "dados-locais\fusion" mkdir "dados-locais\fusion"
echo ==== %date% %time% >> "dados-locais\fusion\novos.log"
call "C:\Program Files\nodejs\npx.cmd" tsx scripts\monitoramento\fusion-romaneios.ts --automatico --novos >> "dados-locais\fusion\novos.log" 2>&1
