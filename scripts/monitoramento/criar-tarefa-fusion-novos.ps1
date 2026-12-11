# Cria (ou recria) a tarefa "JAE - Fusion romaneios novos" no Agendador de Tarefas deste computador (11/12/2026).
# Ela captura o custo dos romaneios assim que saem no Fusion: a cada 15 minutos, de segunda a sabado, das 5h
# as 21h, roda scripts\monitoramento\fusion-novos.bat sem abrir janela (conhost --headless).
# Uso (PowerShell, na pasta do projeto): powershell -ExecutionPolicy Bypass -File scripts\monitoramento\criar-tarefa-fusion-novos.ps1
# Atencao: o caminho do projeto tem espaco ("dashboard mod"); por isso o .bat vai entre aspas no argumento.

$nome = 'JAE - Fusion romaneios novos'
$pasta = (Resolve-Path "$PSScriptRoot\..\..").Path
$bat = Join-Path $pasta 'scripts\monitoramento\fusion-novos.bat'

$acao = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless cmd /c "' + $bat + '"') -WorkingDirectory $pasta
$gatilho = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday, Saturday -At '05:00'
$gatilho.Repetition = (New-ScheduledTaskTrigger -Once -At '05:00' -RepetitionInterval (New-TimeSpan -Minutes 15) -RepetitionDuration (New-TimeSpan -Hours 16)).Repetition
$conf = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$princ = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

if (Get-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $nome -Confirm:$false }
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Settings $conf -Principal $princ -Description 'Captura o custo dos romaneios assim que saem no Fusion (scripts\monitoramento\fusion-novos.bat).' | Out-Null

$t = Get-ScheduledTask -TaskName $nome
"Tarefa criada: $nome"
"Acao: $($t.Actions[0].Execute) $($t.Actions[0].Arguments)"
"Proxima execucao: $(($t | Get-ScheduledTaskInfo).NextRunTime)"
