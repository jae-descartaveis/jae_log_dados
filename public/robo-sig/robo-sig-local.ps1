# JAE Robô SIG: roda no computador de quem clicou em "Preencher no SIG" no portal (docs/clientes/ROBO_SIG.md).
# O navegador abre jae-sig://preencher/<senha> (ou jae-sig://testar) e o Windows chama este arquivo com o link.
# Ele baixa a versão atual das mãos e do mapa, troca a senha pelo plano no portal, preenche o SIG e mostra o resumo.
# Nunca salva no SIG. Instalação: instalar.ps1, na mesma pasta do portal.
param([string]$Url = '')

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Host.UI.RawUI.WindowTitle = 'JAE Robô SIG'
$pasta = $PSScriptRoot
try { Start-Transcript -Path (Join-Path $pasta 'ultimo-uso.txt') -Force | Out-Null } catch {}

function Encerrar([string]$texto, [bool]$ok) {
  Write-Host ''
  Write-Host $texto -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
  # Aviso por cima de tudo: a janela do robô fica atrás do SIG.
  if ($env:JAE_ROBO_SEM_ESPERA) { try { Stop-Transcript | Out-Null } catch {}; exit }  # testes automáticos: sem aviso nem espera
  try { (New-Object -ComObject WScript.Shell).Popup($texto, 0, 'JAE Robô SIG', 4096 + $(if ($ok) { 64 } else { 16 })) | Out-Null } catch {}
  try { Stop-Transcript | Out-Null } catch {}
  Read-Host 'Pressione Enter para fechar'
  exit
}

# Lê uma resposta do portal como UTF-8 (o Windows PowerShell 5.1 erra os acentos se deixar por conta dele).
function Ler-Json($resposta) {
  $ms = New-Object IO.MemoryStream
  $resposta.RawContentStream.CopyTo($ms)
  [Text.Encoding]::UTF8.GetString($ms.ToArray()) | ConvertFrom-Json
}

$site = (Get-Content (Join-Path $pasta 'config.json') -Raw | ConvertFrom-Json).site.TrimEnd('/')

# Atualiza as mãos e o mapa pela versão do portal (sem internet, segue com a cópia local).
foreach ($a in @('sig-tela.ps1', 'mapa-sig.json', 'robo-sig-local.ps1')) {
  try {
    Invoke-WebRequest "$site/robo-sig/$a" -OutFile (Join-Path $pasta "$a.novo") -UseBasicParsing -TimeoutSec 15
    Move-Item -Force (Join-Path $pasta "$a.novo") (Join-Path $pasta $a)
  } catch {}
}
$maos = Join-Path $pasta 'sig-tela.ps1'
function Rodar-Maos([string[]]$argumentos) {
  $saida = & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $maos @argumentos
  $texto = ($saida | Out-String).Trim()
  try { return ($texto | ConvertFrom-Json) } catch { return [pscustomobject]@{ erro = $texto } }
}
function Normal([string]$t) {
  $d = $t.Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}', ''
  ($d.ToUpper() -replace '[^A-Z0-9@.]', '')
}

Write-Host 'JAE Robô SIG' -ForegroundColor Cyan
Write-Host ''

# ---------- testar: só lê a tela ----------
if ($Url -match '^jae-sig://testar') {
  Write-Host 'Teste: lendo a tela Clientes 1/11 do SIG (não digita nada)...'
  $r = Rodar-Maos @('-Modo', 'inspecionar')
  if ($r.erro) { Encerrar "Teste falhou: $($r.erro)" $false }
  $achados = @($r.campos.PSObject.Properties).Count
  $faltam = @($r.naoAchados)
  Write-Host "Campos achados na tela: $achados de $($achados + $faltam.Count)."
  Write-Host "Cliente na tela: $($r.campos.razao)"
  if ($faltam.Count) { Encerrar "Não achei: $($faltam -join ', '). Avise quem cuida do portal (pode ser o tamanho da letra do Windows diferente de 100%)." $false }
  Encerrar 'Robô instalado e lendo o SIG. Pode usar o "Preencher no SIG".' $true
}

# ---------- preencher ----------
if ($Url -notmatch '^jae-sig://preencher/([A-Za-z0-9_\-\.]+)/?$') { Encerrar "Link desconhecido: $Url" $false }
$senha = $Matches[1]

Write-Host 'Buscando o cadastro aprovado no portal...'
try {
  $plano = Ler-Json (Invoke-WebRequest "$site/api/clientes/robo-sig?t=$senha" -UseBasicParsing -TimeoutSec 40)
} catch {
  $falha = $_.Exception
  $msg = $falha.Message
  # Resposta de erro do portal (401/403/400) traz o motivo em português no JSON.
  try {
    $sr = New-Object IO.StreamReader($falha.Response.GetResponseStream(), [Text.Encoding]::UTF8)
    $m = ($sr.ReadToEnd() | ConvertFrom-Json).erro
    if ($m) { $msg = $m }
  } catch {}
  Encerrar "Portal: $msg" $false
}
Write-Host "$($plano.codigo) · $($plano.razao) · $(@($plano.plano).Count) campos" -ForegroundColor White
Write-Host "Bairro/cidade: $($plano.fonteEndereco)"
Write-Host ''
Write-Host 'Começando em 3 segundos. NÃO mexa no mouse nem no teclado até terminar.' -ForegroundColor Yellow
Start-Sleep -Seconds 3

$arq = Join-Path $env:TEMP 'jae-robo-sig-plano.json'
ConvertTo-Json -InputObject @($plano.plano) -Depth 3 | Set-Content -Path $arq -Encoding UTF8
$r = Rodar-Maos @('-Modo', 'preencher', '-Plano', $arq)
Remove-Item $arq -ErrorAction SilentlyContinue
if ($r.erro -and -not $r.preenchidos) { Encerrar "SIG: $($r.erro)" $false }

$feitos = @($r.preenchidos)
$conferir = @()
foreach ($x in $feitos) {
  if (-not $x.ok) { $conferir += "$($x.campo): $(if ($x.erro) { $x.erro } else { "na tela: $($x.lido)" })"; continue }
  if ($x.campo -ne 'observacoes' -and (Normal $x.lido) -ne (Normal $x.enviado)) { $conferir += "$($x.campo): enviado ""$($x.enviado)"", na tela ""$($x.lido)""" }
}
# Confere o nome que o SIG mostra ao lado dos códigos de cidade e bairro.
$tela = Rodar-Maos @('-Modo', 'inspecionar')
foreach ($par in @(@('cidade', 'cidade_nome', 'Cidade'), @('bairro', 'bairro_nome', 'Bairro'))) {
  $esperado = [string]$plano.conferir.($par[0])
  if (-not $esperado) { continue }
  $lido = [string]$tela.campos.($par[1])
  if ((Normal $lido) -ne (Normal $esperado)) { $conferir += "$($par[2]): o SIG mostra ""$lido"", a solicitação diz ""$esperado"". Confira pela lupa." }
}

Write-Host ''
Write-Host "Preenchidos $($feitos.Count - $conferir.Count) de $($feitos.Count)."
foreach ($c in $conferir) { Write-Host "  CONFERIR $c" -ForegroundColor Yellow }
Write-Host 'Falta preencher à mão:'
foreach ($p in @($plano.pendentes)) { Write-Host "  - $p" }
if ($r.erro) { Encerrar "Parei no meio: $($r.erro) Confira a tela; o que falta está na lista acima." $false }
Encerrar "Pronto: $($plano.codigo). Confira a tela (veja a lista nesta janela) e SALVE no SIG." ($conferir.Count -eq 0)
