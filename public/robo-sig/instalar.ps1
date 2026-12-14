# Instala o JAE Robo SIG neste computador (docs/clientes/ROBO_SIG.md). Nao precisa de administrador.
# Uso, numa janela do PowerShell:
#   iex (New-Object Net.WebClient).DownloadString('https://jae-dados.vercel.app/robo-sig/instalar.ps1')
# Copia o robo para %LOCALAPPDATA%\JaeRoboSig e registra o link jae-sig:// para o usuario atual.
# (Arquivo so com letras sem acento: e lido como texto puro pelo PowerShell.)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$site = 'https://jae-dados.vercel.app'
if ($env:JAE_ROBO_SITE) { $site = $env:JAE_ROBO_SITE.TrimEnd('/') }
$pasta = Join-Path $env:LOCALAPPDATA 'JaeRoboSig'

Write-Host 'Instalando o JAE Robo SIG...'
New-Item -ItemType Directory -Force -Path $pasta | Out-Null
foreach ($a in @('robo-sig-local.ps1', 'sig-tela.ps1', 'mapa-sig.json')) {
  Invoke-WebRequest "$site/robo-sig/$a" -OutFile (Join-Path $pasta $a) -UseBasicParsing
}
Set-Content -Path (Join-Path $pasta 'config.json') -Value ('{ "site": "' + $site + '" }') -Encoding ASCII

$k = 'HKCU:\Software\Classes\jae-sig'
if (-not (Test-Path $k)) { New-Item -Path $k | Out-Null }
Set-Item -Path $k -Value 'URL:JAE Robo SIG'
New-ItemProperty -Path $k -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null
foreach ($sub in @("$k\shell", "$k\shell\open", "$k\shell\open\command")) { if (-not (Test-Path $sub)) { New-Item -Path $sub | Out-Null } }
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
Set-Item -Path "$k\shell\open\command" -Value ('"' + $ps + '" -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $pasta 'robo-sig-local.ps1') + '" "%1"')

Write-Host ''
Write-Host 'Pronto: JAE Robo SIG instalado.' -ForegroundColor Green
Write-Host 'Teste: abra o SIG em Clientes 1/11 com um cliente na tela e, no portal, clique em "Testar o robo".'
