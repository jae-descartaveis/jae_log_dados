# Cria (ou recria) a tarefa "JAE - NF-e pedidos da tela" no Agendador de Tarefas deste computador (10/12/2026).
# Ela atende o botao "Buscar agora" dos itens da NF-e: a cada 2 minutos, de segunda a sexta, das 7h as 19h,
# roda scripts\agendamento\nfe-pedidos.bat sem abrir janela (conhost --headless).
# Uso (PowerShell, na pasta do projeto): powershell -ExecutionPolicy Bypass -File scripts\agendamento\criar-tarefa-pedidos.ps1
# Atencao: o caminho do projeto tem espaco ("dashboard mod"); por isso o .bat vai entre aspas no argumento.

$nome = 'JAE - NF-e pedidos da tela'
$pasta = (Resolve-Path "$PSScriptRoot\..\..").Path
$bat = Join-Path $pasta 'scripts\agendamento\nfe-pedidos.bat'

$acao = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless cmd /c "' + $bat + '"') -WorkingDirectory $pasta
$gatilho = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday -At '07:00'
$gatilho.Repetition = (New-ScheduledTaskTrigger -Once -At '07:00' -RepetitionInterval (New-TimeSpan -Minutes 2) -RepetitionDuration (New-TimeSpan -Hours 12)).Repetition
$conf = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$princ = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

if (Get-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $nome -Confirm:$false }
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Settings $conf -Principal $princ -Description 'Atende o botao Buscar agora dos itens da NF-e (scripts\agendamento\nfe-pedidos.bat).' | Out-Null

$t = Get-ScheduledTask -TaskName $nome
"Tarefa criada: $nome"
"Acao: $($t.Actions[0].Execute) $($t.Actions[0].Arguments)"
"Proxima execucao: $(($t | Get-ScheduledTaskInfo).NextRunTime)"
