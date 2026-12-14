<#
  Robô do SIG2000, parte que mexe na tela (14/12/2026). Ver docs/clientes/ROBO_SIG.md.

  Lê e preenche a tela Clientes 1/11 (Cadastro de Clientes) do Clientes.exe pelo Windows, sem instalar nada:
  acha cada campo pelo tipo e pela posição dentro do formulário (mapa-sig.json), nunca pela posição na tela.

  Modos:
    listar      Todos os controles do formulário aberto, com posição relativa e valor (para atualizar o mapa).
    inspecionar Valor atual de cada campo do mapa (confere se o mapa bate com a tela).
    preencher   Preenche o plano (-Plano arquivo.json: [{ campo, valor }]) e relê cada campo.
                NUNCA salva: na fase 1 quem confere e salva é a pessoa do cadastro.

  Saída: JSON no console. Erro: { "erro": "..." } e código de saída 1.
  Uso: powershell -NoProfile -ExecutionPolicy Bypass -File sig-tela.ps1 -Modo inspecionar
#>
param(
  [ValidateSet('listar', 'inspecionar', 'preencher')] [string]$Modo = 'inspecionar',
  [string]$Plano = '',
  [string]$ArquivoMapa = (Join-Path $PSScriptRoot 'mapa-sig.json')
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Threading;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class SigTela {
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, StringBuilder l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);

  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MOUSEINPUT m; [FieldOffset(0)] public KEYBDINPUT k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }

  public class Controle {
    public long Handle; public long Pai; public string Classe; public int X, Y, L, A; public bool Visivel;
  }

  static string Classe(IntPtr h) { var s = new StringBuilder(200); GetClassName(h, s, 200); return s.ToString(); }

  public static string Texto(long h) {
    var s = new StringBuilder(4000); IntPtr r;
    SendMessageTimeout(new IntPtr(h), 0x000D, new IntPtr(4000), s, 2, 3000, out r);
    return s.ToString();
  }

  /// Janela principal do processo (classe dada), ou 0.
  public static long Janela(int pid, string classe) {
    long achada = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && Classe(h) == classe) { achada = h.ToInt64(); return false; }
      return true;
    }, IntPtr.Zero);
    return achada;
  }

  public static long Filho(long pai, string classe) {
    long achado = 0;
    EnumChildWindows(new IntPtr(pai), delegate(IntPtr h, IntPtr l) {
      if (Classe(h) == classe) { achado = h.ToInt64(); return false; }
      return true;
    }, IntPtr.Zero);
    return achado;
  }

  public static R Ret(long h) { R r; GetWindowRect(new IntPtr(h), out r); return r; }

  /// Todos os controles abaixo do formulário, com posição relativa ao canto dele.
  public static List<Controle> Controles(long form) {
    var lista = new List<Controle>();
    R f = Ret(form);
    EnumChildWindows(new IntPtr(form), delegate(IntPtr h, IntPtr l) {
      R r; GetWindowRect(h, out r);
      lista.Add(new Controle { Handle = h.ToInt64(), Pai = GetParent(h).ToInt64(), Classe = Classe(h), X = r.L - f.L, Y = r.T - f.T, L = r.Rt - r.L, A = r.B - r.T, Visivel = IsWindowVisible(h) });
      return true;
    }, IntPtr.Zero);
    return lista;
  }

  public static bool Visivel(long h) { return IsWindowVisible(new IntPtr(h)); }
  public static bool Habilitado(long h) { return IsWindowEnabled(new IntPtr(h)); }

  /// Traz o SIG para a frente (restaura se minimizado). Devolve se conseguiu.
  public static bool Ativar(long janela) {
    var h = new IntPtr(janela);
    if (IsIconic(h)) ShowWindow(h, 9);
    // Truque do Alt: o Windows só deixa trocar a janela da frente logo depois de uma tecla.
    Teclas(new ushort[] { 0x12 }, true); Teclas(new ushort[] { 0x12 }, false);
    SetForegroundWindow(h);
    Thread.Sleep(300);
    return GetForegroundWindow() == h;
  }

  static void Enviar(INPUT[] i) { SendInput((uint)i.Length, i, Marshal.SizeOf(typeof(INPUT))); }

  static void Teclas(ushort[] vks, bool descer) {
    var i = new INPUT[vks.Length];
    for (int n = 0; n < vks.Length; n++) { i[n].type = 1; i[n].u.k.vk = vks[n]; i[n].u.k.flags = descer ? 0u : 2u; }
    Enviar(i);
  }

  /// Aperta uma tecla (com Ctrl/Shift/Alt opcionais).
  public static void Tecla(ushort vk, bool ctrl, bool shift) {
    if (ctrl) Teclas(new ushort[] { 0x11 }, true);
    if (shift) Teclas(new ushort[] { 0x10 }, true);
    Teclas(new ushort[] { vk }, true); Teclas(new ushort[] { vk }, false);
    if (shift) Teclas(new ushort[] { 0x10 }, false);
    if (ctrl) Teclas(new ushort[] { 0x11 }, false);
    Thread.Sleep(60);
  }

  /// Digita o texto como teclado (Unicode), um caractere por vez.
  public static void Digitar(string t) {
    foreach (char c in t) {
      var i = new INPUT[2];
      i[0].type = 1; i[0].u.k.scan = c; i[0].u.k.flags = 4;
      i[1].type = 1; i[1].u.k.scan = c; i[1].u.k.flags = 4 | 2;
      Enviar(i);
      Thread.Sleep(15);
    }
    Thread.Sleep(80);
  }

  /// Clique com o botão esquerdo no ponto (x, y) da tela.
  public static void Clicar(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(60);
    var i = new INPUT[2];
    i[0].type = 0; i[0].u.m.flags = 2; i[1].type = 0; i[1].u.m.flags = 4;
    Enviar(i);
    Thread.Sleep(200);
  }

  public static void ClicarNo(long h) { R r = Ret(h); Clicar((r.L + r.Rt) / 2, (r.T + r.B) / 2); }
}
'@

function Sair-ComErro([string]$m) { @{ erro = $m } | ConvertTo-Json -Compress; exit 1 }

$mapa = Get-Content $ArquivoMapa -Raw -Encoding UTF8 | ConvertFrom-Json
$proc = Get-Process -Name ($mapa.processo -replace '\.exe$', '') -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Sair-ComErro 'O módulo Clientes do SIG2000 não está aberto neste computador.' }
$janela = [SigTela]::Janela($proc.Id, $mapa.janelaPrincipal)
if (-not $janela) { Sair-ComErro 'Não achei a janela principal do SIG2000 (Clientes).' }
$form = [SigTela]::Filho($janela, $mapa.formulario)
if (-not $form) { Sair-ComErro 'A tela Cadastro de Clientes (1/11) não está aberta no SIG.' }

$controles = [SigTela]::Controles($form)
$tolerancia = 8

# Campo do mapa → controle de digitação (classe com "Inner") na posição relativa, com tolerância.
function Achar-Campo($c) {
  $cands = $controles | Where-Object { $_.Classe -match 'Inner' -and [math]::Abs($_.X - $c.x) -le $tolerancia -and [math]::Abs($_.Y - $c.y) -le $tolerancia }
  $cands | Sort-Object { [math]::Abs($_.X - $c.x) + [math]::Abs($_.Y - $c.y) } | Select-Object -First 1
}

if ($Modo -eq 'listar') {
  $controles | ForEach-Object {
    [ordered]@{ handle = $_.Handle; pai = $_.Pai; classe = $_.Classe; x = $_.X; y = $_.Y; largura = $_.L; altura = $_.A; visivel = $_.Visivel; valor = $(if ($_.Classe -match 'Inner|TcxTabSheet|TcxButton') { [SigTela]::Texto($_.Handle) } else { '' }) }
  } | ConvertTo-Json -Depth 3
  exit 0
}

if ($Modo -eq 'inspecionar') {
  $saida = [ordered]@{}
  $faltando = @()
  foreach ($c in $mapa.campos) {
    $ctl = Achar-Campo $c
    if ($ctl) { $saida[$c.campo] = [SigTela]::Texto($ctl.Handle) } else { $faltando += $c.campo }
  }
  [ordered]@{ formulario = $form; campos = $saida; naoAchados = $faltando } | ConvertTo-Json -Depth 3
  exit 0
}

# ---------- preencher ----------
if (-not $Plano -or -not (Test-Path $Plano)) { Sair-ComErro 'Informe o plano de preenchimento (-Plano arquivo.json).' }
$itens = Get-Content $Plano -Raw -Encoding UTF8 | ConvertFrom-Json
$pagina = $controles | Where-Object { $_.Classe -eq 'TcxPageControl' } | Sort-Object Y | Select-Object -First 1

function Abrir-Aba([int]$indice) {
  $r = [SigTela]::Ret($pagina.Handle)
  [SigTela]::Clicar($r.L + 80 + 152 * $indice, $r.T + 8)
  Start-Sleep -Milliseconds 250
}

# Trava: só preenche um cadastro NOVO e em branco (depois de "Inserir"). Com um cliente carregado na tela, para:
# o robô nunca altera cliente existente.
function Valor-Do([string]$nome) {
  $c = $mapa.campos | Where-Object { $_.campo -eq $nome } | Select-Object -First 1
  $ctl = Achar-Campo $c
  if ($ctl) { [SigTela]::Texto($ctl.Handle) } else { $null }
}
$docNaTela = (Valor-Do 'doc') -replace '[^0-9A-Za-z]', ''
$razaoNaTela = (Valor-Do 'razao').Trim()
if ($docNaTela -or $razaoNaTela) {
  Sair-ComErro "A tela do SIG está com um cliente carregado ($razaoNaTela). Clique em Inserir (cadastro novo, em branco) e chame o robô de novo."
}

if (-not [SigTela]::Ativar($janela)) { Sair-ComErro 'Não consegui trazer o SIG para a frente. Deixe a tela desbloqueada e o SIG visível.' }

$resultado = @()
foreach ($i in $itens) {
  $c = $mapa.campos | Where-Object { $_.campo -eq $i.campo } | Select-Object -First 1
  if (-not $c) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo fora do mapa' }; continue }
  if ($c.modo -eq 'so_leitura') { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo só de leitura' }; continue }
  if ($null -ne $c.aba) { Abrir-Aba ([int]$c.aba) }
  $ctl = Achar-Campo $c
  if (-not $ctl) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo não achado na tela' }; continue }
  if (-not [SigTela]::Visivel($ctl.Handle)) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo não ficou visível (aba?)' }; continue }
  if (-not [SigTela]::Habilitado($ctl.Handle)) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo bloqueado (o SIG está em modo de inclusão?)' }; continue }

  [SigTela]::ClicarNo($ctl.Handle)
  [SigTela]::Tecla(0x41, $true, $false)   # Ctrl+A
  [SigTela]::Tecla(0x2E, $false, $false)  # Delete
  $valor = [string]$i.valor
  if ($c.modo -in @('mascara', 'data')) { $valor = $valor -replace '[^0-9A-Za-z]', '' }
  [SigTela]::Digitar($valor)
  [SigTela]::Tecla(0x09, $false, $false)  # Tab: o SIG valida o campo ao sair
  Start-Sleep -Milliseconds 300

  # Se o SIG abriu uma mensagem (janela da frente mudou), para tudo: a pessoa resolve.
  $lido = [SigTela]::Texto($ctl.Handle)
  $resultado += [ordered]@{ campo = $i.campo; ok = $true; enviado = [string]$i.valor; lido = $lido }
}
[ordered]@{ preenchidos = $resultado } | ConvertTo-Json -Depth 4
