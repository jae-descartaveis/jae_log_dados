<#
  Robô do SIG2000, parte que mexe na tela (14/12/2026). Ver docs/clientes/ROBO_SIG.md.

  Lê e preenche a tela Clientes 1/11 (Cadastro de Clientes) do Clientes.exe pelo Windows, sem instalar nada:
  acha cada campo pelo tipo e pela posição dentro do formulário (mapa-sig.json), nunca pela posição na tela.

  Modos:
    listar      Todos os controles do formulário aberto, com posição relativa e valor (para atualizar o mapa).
    inspecionar Valor atual de cada campo do mapa (confere se o mapa bate com a tela).
    foto-lista  Abre a lista suspensa de um campo (-Campo modo_cobranca), fotografa (-Saida arquivo.png; com
                -Paginas N desce a lista com PageDown e tira N fotos), fecha com Esc e confere que o valor não mudou.
                Serve para levantar as opções das listas (o SIG não as entrega pela API).
    preencher   Preenche o plano (-Plano arquivo.json: [{ campo, valor }]) e relê cada campo.
                NUNCA salva: na fase 1 quem confere e salva é a pessoa do cadastro.

  Saída: JSON no console. Erro: { "erro": "..." } e código de saída 1.
  Uso: powershell -NoProfile -ExecutionPolicy Bypass -File sig-tela.ps1 -Modo inspecionar
#>
param(
  [ValidateSet('listar', 'inspecionar', 'preencher', 'foto-lista', 'foto-aba', 'caixas', 'popups')] [string]$Modo = 'inspecionar',
  [string]$Plano = '',
  [string]$Campo = '',
  [string]$Saida = '',
  [int]$Paginas = 1,
  [int]$Altura = 0,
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
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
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

  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  static string Titulo(IntPtr h) { var s = new StringBuilder(300); GetWindowText(h, s, 300); return s.ToString(); }

  /// Janelas do SIG abertas por cima do cadastro (consulta da Receita pelo CNPJ, consulta do CEP, mensagens):
  /// visíveis, com título, do mesmo processo, que não sejam a principal nem as listas suspensas e dicas.
  public static List<string[]> Popups(long janela) {
    var r = new List<string[]>();
    uint pid; GetWindowThreadProcessId(new IntPtr(janela), out pid);
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p != pid || h.ToInt64() == janela || !IsWindowVisible(h)) return true;
      string c = Classe(h), tt = Titulo(h);
      if (c == "TApplication" || c.Contains("Popup") || c.Contains("Hint") || c.Contains("IME") || c.Contains("MSCTF")) return true;
      if (tt.Length == 0 && c != "#32770" && c != "TMessageForm") return true;
      r.Add(new string[] { h.ToInt64().ToString(), c, tt });
      return true;
    }, IntPtr.Zero);
    return r;
  }

  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr d, int x, int y, int cx, int cy, uint f);
  /// Lista suspensa aberta do SIG (janela "Popup" visível do processo), ou 0.
  public static long ListaAberta(long janela) {
    long achada = 0; uint pid; GetWindowThreadProcessId(new IntPtr(janela), out pid);
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h) && Classe(h).Contains("Popup")) { achada = h.ToInt64(); return false; }
      return true;
    }, IntPtr.Zero);
    return achada;
  }
  /// Estica a lista suspensa (só a janela da lista; não mexe em dado) para caber mais linhas por foto.
  /// Arrasta a alça do canto inferior direito (o DevExpress ignora SetWindowPos).
  public static void Esticar(long h, int altura, int largura) {
    Conferir();
    R r = Ret(h);
    int x0 = r.Rt - 4, y0 = r.B - 4;
    int x1 = largura > 0 ? r.L + largura : x0, y1 = r.T + altura;
    SetCursorPos(x0, y0); Thread.Sleep(150);
    var d = new INPUT[1]; d[0].type = 0; d[0].u.m.flags = 2; Enviar(d); Thread.Sleep(150);
    for (int n = 1; n <= 10; n++) { SetCursorPos(x0 + (x1 - x0) * n / 10, y0 + (y1 - y0) * n / 10); Thread.Sleep(40); }
    var u = new INPUT[1]; u[0].type = 0; u[0].u.m.flags = 4; Enviar(u); Thread.Sleep(300);
  }

  /// Aperta um botão sem mover o mouse. Botão do Windows responde a BM_CLICK; o do DevExpress (TcxButton, o OK das
  /// mensagens do SIG) não: recebe o clique como mensagem de mouse no meio dele (16/12/2026).
  public static void ApertarBotao(IntPtr b) {
    if (Classe(b) == "Button" || Classe(b) == "TButton") { PostMessage(b, 0x00F5, IntPtr.Zero, IntPtr.Zero); return; }
    R r; GetWindowRect(b, out r);
    IntPtr pos = new IntPtr((((r.B - r.T) / 2) << 16) | ((r.Rt - r.L) / 2));
    PostMessage(b, 0x0201, new IntPtr(1), pos); Thread.Sleep(60);
    PostMessage(b, 0x0202, IntPtr.Zero, pos);
  }

  /// Fecha uma janela por cima sem mouse nem teclado: aperta o botão de recusar/fechar (BM_CLICK); sem botão
  /// conhecido, pede para fechar (WM_CLOSE). Devolve o que fez.
  public static string FecharPopup(long popup) {
    var h = new IntPtr(popup);
    string[] ordem = { "não", "nao", "no", "cancelar", "cancel", "fechar", "sair", "ok" };
    var botoes = new List<IntPtr>();
    EnumChildWindows(h, delegate(IntPtr b, IntPtr l) {
      string c = Classe(b);
      if ((c.Contains("Button") || c.Contains("BitBtn") || c == "Button") && IsWindowVisible(b) && IsWindowEnabled(b)) botoes.Add(b);
      return true;
    }, IntPtr.Zero);
    foreach (string o in ordem) {
      foreach (IntPtr b in botoes) {
        string tx = Titulo(b).Replace("&", "").Trim().ToLowerInvariant();
        if (tx.Length == 0) tx = Texto(b.ToInt64()).Replace("&", "").Trim().ToLowerInvariant();
        if (tx == o || tx.StartsWith(o + " ")) { ApertarBotao(b); return "botão " + tx; }
      }
    }
    PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
    return "fechar janela";
  }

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

  /// Processo do SIG: tecla e clique só saem se a janela da frente for dele (trava contra digitar em outro programa).
  static uint alvo = 0;
  public static bool NaFrente() {
    uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid);
    return alvo != 0 && pid == alvo;
  }
  static void Conferir() { if (!NaFrente()) throw new InvalidOperationException("O SIG saiu da frente; parei para não digitar em outro programa."); }

  /// Traz o SIG para a frente (restaura se minimizado). Devolve se conseguiu.
  /// No Delphi, minimizar esconde a janela principal e minimiza a janela oculta TApplication: restaura por ela.
  public static bool Ativar(long janela) {
    var h = new IntPtr(janela);
    uint pid; GetWindowThreadProcessId(h, out pid); alvo = pid;
    if (!IsWindowVisible(h) || IsIconic(h)) {
      long app = Janela((int)pid, "TApplication");
      if (app != 0) PostMessage(new IntPtr(app), 0x0112, new IntPtr(0xF120), IntPtr.Zero); // SC_RESTORE
      if (IsIconic(h)) ShowWindow(h, 9);
      for (int n = 0; n < 20 && !IsWindowVisible(h); n++) Thread.Sleep(100);
    }
    // Já na frente: nada a fazer. O Alt abaixo, com o SIG na frente, abre o menu Arquivo e as teclas seguintes vão
    // para o menu (16/12/2026: logradouro sem espaços e "3000" na Conta Corrente depois de fechar uma mensagem).
    if (GetForegroundWindow() == h && IsWindowVisible(h) && !IsIconic(h)) return true;
    // Truque do Alt: o Windows só deixa trocar a janela da frente logo depois de uma tecla.
    Teclas(new ushort[] { 0x12 }, true); Teclas(new ushort[] { 0x12 }, false);
    SetForegroundWindow(h);
    Thread.Sleep(300);
    return GetForegroundWindow() == h && IsWindowVisible(h) && !IsIconic(h);
  }

  static void Enviar(INPUT[] i) { SendInput((uint)i.Length, i, Marshal.SizeOf(typeof(INPUT))); }

  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint t);
  /// Delete, Home, End, setas, PageUp/Down e Insert são teclas "estendidas": sem a marca, com o NumLock ligado o Windows
  /// as trata como o teclado numérico (16/12/2026: Delete virava vírgula e o limite 3000,00 entrava 300,00).
  static bool Estendida(ushort vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E; }
  static void Teclas(ushort[] vks, bool descer) {
    var i = new INPUT[vks.Length];
    for (int n = 0; n < vks.Length; n++) {
      i[n].type = 1; i[n].u.k.vk = vks[n]; i[n].u.k.scan = (ushort)MapVirtualKey(vks[n], 0);
      i[n].u.k.flags = (descer ? 0u : 2u) | (Estendida(vks[n]) ? 1u : 0u);
    }
    Enviar(i);
  }

  /// Aperta uma tecla (com Ctrl/Shift/Alt opcionais).
  public static void Tecla(ushort vk, bool ctrl, bool shift) {
    Conferir();
    if (ctrl) Teclas(new ushort[] { 0x11 }, true);
    if (shift) Teclas(new ushort[] { 0x10 }, true);
    Teclas(new ushort[] { vk }, true); Teclas(new ushort[] { vk }, false);
    if (shift) Teclas(new ushort[] { 0x10 }, false);
    if (ctrl) Teclas(new ushort[] { 0x11 }, false);
    Thread.Sleep(60);
  }

  /// Digita o texto como teclado (Unicode), um caractere por vez.
  public static void Digitar(string t) { Digitar(t, 15); }
  /// Idem, com pausa entre os caracteres (ms): mais devagar na segunda tentativa, quando o SIG perdeu tecla.
  public static void Digitar(string t, int pausa) {
    Conferir();
    char antes = '\0';
    foreach (char c in t) {
      // Quebra de linha: um Enter só ("\r\n" virava duas linhas). Espaço: a tecla de verdade; no Logradouro o SIG
      // ignora o espaço mandado como caractere (16/12/2026: "RUADOENGENHONOVO").
      if (c == '\n' && antes == '\r') { antes = c; continue; }
      antes = c;
      if (c == ' ') { Teclas(new ushort[] { 0x20 }, true); Teclas(new ushort[] { 0x20 }, false); Thread.Sleep(pausa); continue; }
      var i = new INPUT[2];
      i[0].type = 1; i[0].u.k.scan = c; i[0].u.k.flags = 4;
      i[1].type = 1; i[1].u.k.scan = c; i[1].u.k.flags = 4 | 2;
      Enviar(i);
      Thread.Sleep(pausa);
    }
    Thread.Sleep(80);
  }

  /// Clique com o botão esquerdo no ponto (x, y) da tela.
  public static void Clicar(int x, int y) {
    Conferir();
    SetCursorPos(x, y); Thread.Sleep(60);
    var i = new INPUT[2];
    i[0].type = 0; i[0].u.m.flags = 2; i[1].type = 0; i[1].u.m.flags = 4;
    Enviar(i);
    Thread.Sleep(200);
  }

  /// Janela que está de fato no ponto da tela (para não clicar em algo que cobre o alvo).
  public static long NoPonto(int x, int y) { var p = new P(); p.X = x; p.Y = y; return WindowFromPoint(p).ToInt64(); }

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

$tolerancia = 8

# O SIG (Delphi) só cria as janelas dos campos de uma aba quando ela é aberta pela primeira vez: num cadastro novo, a
# lista de controles muda depois de cada troca de aba. Por isso a lista é relida (15/12/2026: a aba Observações "não
# foi encontrada" no primeiro teste real, porque a lista era lida uma vez só, no começo).
function Ler-Controles() {
  $script:controles = [SigTela]::Controles($form)
  $script:porHandle = @{}
  foreach ($x in $script:controles) { $script:porHandle[$x.Handle] = $x }
}
Ler-Controles

# Título (sem &) da aba do rodapé onde o controle está; '' = cabeçalho. Sobe pelos pais até a folha de aba; folha de
# dentro de outra (ex.: Débitos, na Ficha Financeira) conta como a de fora.
function Aba-Do($ctl) {
  $t = @($mapa.abas.titulos); $p = $ctl.Pai; $achada = ''
  for ($n = 0; $n -lt 30 -and $p; $n++) {
    $x = $script:porHandle[$p]
    if (-not $x) { break }
    if ($x.Classe -eq 'TcxTabSheet') { $tit = [SigTela]::Texto($x.Handle) -replace '&', ''; if ($t -contains $tit) { $achada = $tit } }
    $p = $x.Pai
  }
  return $achada
}

# Campo do mapa → controle de digitação (classe com "Inner") na posição relativa, com tolerância, DENTRO da aba do
# mapa (campos de abas diferentes ficam quase no mesmo lugar: Tabela de Preços e Limite Crédito, a 4 px).
function Achar-Campo($c) {
  $classe = $(if ($c.modo -eq 'caixa') { '^TcxDBCheckBox$' } else { 'Inner' })
  $aba = $(if ($null -eq $c.aba) { '' } else { [string]$mapa.abas.titulos[[int]$c.aba] })
  $cands = $script:controles | Where-Object { $_.Classe -match $classe -and [math]::Abs($_.X - $c.x) -le $tolerancia -and [math]::Abs($_.Y - $c.y) -le $tolerancia }
  $cands | Where-Object { (Aba-Do $_) -eq $aba } | Sort-Object { [math]::Abs($_.X - $c.x) + [math]::Abs($_.Y - $c.y) } | Select-Object -First 1
}

if ($Modo -eq 'listar') {
  $script:controles | ForEach-Object {
    [ordered]@{ handle = $_.Handle; pai = $_.Pai; classe = $_.Classe; x = $_.X; y = $_.Y; largura = $_.L; altura = $_.A; visivel = $_.Visivel; valor = $(if ($_.Classe -match 'Inner|TcxTabSheet|TcxButton') { [SigTela]::Texto($_.Handle) } else { '' }) }
  } | ConvertTo-Json -Depth 3
  exit 0
}

# popups: lista as janelas do SIG abertas por cima do cadastro (só lê; para conferir o que o robô fecharia).
if ($Modo -eq 'popups') {
  @([SigTela]::Popups($janela) | ForEach-Object { [ordered]@{ handle = $_[0]; classe = $_[1]; titulo = $_[2] } }) | ConvertTo-Json -Depth 3
  exit 0
}

if ($Modo -eq 'inspecionar') {
  $valores = [ordered]@{}
  $faltando = @()
  foreach ($c in ($mapa.campos | Where-Object { $_.modo -ne 'caixa' })) {
    $ctl = Achar-Campo $c
    if ($ctl) { $valores[$c.campo] = [SigTela]::Texto($ctl.Handle) } else { $faltando += $c.campo }
  }
  [ordered]@{ formulario = $form; campos = $valores; naoAchados = $faltando } | ConvertTo-Json -Depth 3
  exit 0
}

# Abre a aba do rodapé pelo título (mapa: abas.titulos, na ordem da barra). A barra rola e pode estar coberta pelo
# painel Navegador, então: clica num título descoberto, vê qual aba abriu (a janela da aba fica visível), calcula onde
# está o título certo (todos têm a mesma largura) e clica nele; fora da barra, rola com as setinhas da própria barra.
function Folha-Da([string]$titulo) {
  $script:controles | Where-Object { $_.Classe -eq 'TcxTabSheet' -and ([SigTela]::Texto($_.Handle) -replace '&', '') -eq $titulo } | Select-Object -First 1
}
function Aba-EstaAberta([string]$titulo) {
  Ler-Controles
  $f = Folha-Da $titulo
  return [bool]($f -and [SigTela]::Visivel($f.Handle))
}
function Aba-Aberta() {
  $t = @($mapa.abas.titulos)
  for ($k = 0; $k -lt $t.Count; $k++) {
    $f = $script:controles | Where-Object { $_.Classe -eq 'TcxTabSheet' -and ([SigTela]::Texto($_.Handle) -replace '&', '') -eq $t[$k] } | Select-Object -First 1
    if ($f -and [SigTela]::Visivel($f.Handle)) { return $k }
  }
  return -1
}
function Abrir-Aba([int]$indice) {
  $titulo = [string]$mapa.abas.titulos[$indice]
  if (Aba-EstaAberta $titulo) { return }
  $pg = $script:controles | Where-Object { $_.Classe -eq 'TcxPageControl' } | Sort-Object Y | Select-Object -First 1
  $r = [SigTela]::Ret($pg.Handle)
  $y = $r.T + 10; $larg = [int]$mapa.abas.largura; $esq = $r.L + 4; $dir = $r.Rt - 40
  $livre = { param($x) $x -ge $esq -and $x -le $dir -and [SigTela]::NoPonto($x, $y) -eq $pg.Handle }
  # Começa por um título do meio da barra (clicar num título cortado na ponta faz a barra rolar e erra a conta).
  $meio = [int](($esq + $dir) / 2); $x = $null
  for ($k = 0; $k -lt 12 -and $null -eq $x; $k++) { foreach ($c in @(($meio - $k * $larg), ($meio + $k * $larg))) { if ($null -eq $x -and (& $livre $c)) { $x = [int]$c } } }
  if ($null -eq $x) { Sair-ComErro 'A barra de abas do SIG está coberta por outra janela.' }
  for ($tentativa = 0; $tentativa -lt 12; $tentativa++) {
    [SigTela]::Clicar($x, $y); Start-Sleep -Milliseconds 300
    if (Aba-EstaAberta $titulo) { return }
    $v = Aba-Aberta
    if ($v -lt 0) { $x = $x - $larg; if (-not (& $livre $x)) { $x = $meio }; continue }  # aba que o SIG só cria ao abrir: anda uma
    $tx = $x + $larg * ($indice - $v)
    if (& $livre $tx) { $x = [int]$tx; continue }
    # Fora da barra (ou coberto): rola com as setinhas da barra na direção certa e mede de novo pelo mesmo ponto.
    $seta = $(if ($indice -lt $v) { $r.Rt - 22 } else { $r.Rt - 9 })
    for ($n = 0; $n -lt [math]::Abs($indice - $v); $n++) { [SigTela]::Clicar($seta, $r.T + 6) }
  }
  Start-Sleep -Milliseconds 300
  if (-not (Aba-EstaAberta $titulo)) { Sair-ComErro "Não consegui abrir a aba '$titulo'." }
}

# Caixa de marcar do DevExpress não responde a BM_GETCHECK: lê pela imagem. Marcada = traço escuro dentro do quadrado.
function Caixa-Marcada($ctl) {
  Add-Type -AssemblyName System.Drawing
  $r = [SigTela]::Ret($ctl.Handle)
  $lado = [math]::Min($r.Rt - $r.L, $r.B - $r.T)
  $bmp = New-Object System.Drawing.Bitmap $lado, $lado
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size); $g.Dispose()
  $escuros = 0
  for ($x = 4; $x -lt $lado - 4; $x++) { for ($y = 4; $y -lt $lado - 4; $y++) { $p = $bmp.GetPixel($x, $y); if ($p.R + $p.G + $p.B -lt 240) { $escuros++ } } }
  $bmp.Dispose()
  return $escuros
}

function Salvar-Foto([string]$arq) {
  Add-Type -AssemblyName System.Drawing
  $jr = [SigTela]::Ret($janela)
  $bmp = New-Object System.Drawing.Bitmap ($jr.Rt - $jr.L), ($jr.B - $jr.T)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($jr.L, $jr.T, 0, 0, $bmp.Size)
  $bmp.Save($arq, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
}

# ---------- foto-aba: abre a aba (-Campo = título, sem &) e fotografa a janela; só lê ----------
if ($Modo -eq 'foto-aba') {
  $i = [array]::IndexOf(@($mapa.abas.titulos), $Campo)
  if ($i -lt 0) { Sair-ComErro "Aba '$Campo' fora do mapa (abas.titulos)." }
  if (-not [SigTela]::Ativar($janela)) { Sair-ComErro 'Não consegui trazer o SIG para a frente.' }
  for ($n = 0; $n -lt 20 -and -not [SigTela]::Visivel($form); $n++) { Start-Sleep -Milliseconds 150 }
  Abrir-Aba $i
  Start-Sleep -Milliseconds 400
  Salvar-Foto $Saida
  [ordered]@{ aba = $Campo; foto = $Saida } | ConvertTo-Json -Compress
  exit 0
}

# ---------- caixas: lê o estado de todas as caixas do mapa (só troca de aba; não clica nelas) ----------
if ($Modo -eq 'caixas') {
  if (-not [SigTela]::Ativar($janela)) { Sair-ComErro 'Não consegui trazer o SIG para a frente.' }
  for ($n = 0; $n -lt 20 -and -not [SigTela]::Visivel($form); $n++) { Start-Sleep -Milliseconds 150 }
  $estados = [ordered]@{}
  foreach ($c in ($mapa.campos | Where-Object { $_.modo -eq 'caixa' })) {
    Abrir-Aba ([int]$c.aba); Start-Sleep -Milliseconds 300
    $ctl = Achar-Campo $c
    $estados[$c.campo] = $(if ($ctl) { Caixa-Marcada $ctl } else { 'não achada' })
  }
  $estados | ConvertTo-Json -Compress
  exit 0
}

# ---------- foto-lista ----------
if ($Modo -eq 'foto-lista') {
  Add-Type -AssemblyName System.Drawing
  $c = $mapa.campos | Where-Object { $_.campo -eq $Campo } | Select-Object -First 1
  if (-not $c) { Sair-ComErro "Campo '$Campo' fora do mapa." }
  $ctl = Achar-Campo $c
  if (-not $ctl) { Sair-ComErro 'Campo não achado na tela.' }
  $antes = [SigTela]::Texto($ctl.Handle)
  if (-not [SigTela]::Ativar($janela)) { Sair-ComErro 'Não consegui trazer o SIG para a frente.' }
  for ($n = 0; $n -lt 20 -and -not [SigTela]::Visivel($form); $n++) { Start-Sleep -Milliseconds 150 }  # restaurando de minimizado
  if ($null -ne $c.aba) { Abrir-Aba ([int]$c.aba) }
  if (-not [SigTela]::Visivel($ctl.Handle)) { Sair-ComErro 'O campo não ficou visível.' }
  # Seta da lista: lado direito do controle de fora (pai do campo de digitação).
  $fora = [SigTela]::Ret($ctl.Pai)
  [SigTela]::Clicar($fora.Rt - 8, [int](($fora.T + $fora.B) / 2))
  Start-Sleep -Milliseconds 700
  # -Altura: estica a lista aberta (ex.: 900 px) para ler muitas linhas por foto.
  $listaAberta = [SigTela]::ListaAberta($janela)
  if (-not $listaAberta) { Sair-ComErro 'A lista suspensa não abriu; nada foi feito.' }
  if ($Altura -gt 0) { [SigTela]::Esticar($listaAberta, $Altura, 460); Start-Sleep -Milliseconds 500 }
  # Volta ao topo da lista (Esc no fim desfaz qualquer seleção).
  if ($Paginas -gt 1) { for ($n = 0; $n -lt 40; $n++) { [SigTela]::Tecla(0x21, $false, $false) }; Start-Sleep -Milliseconds 400 }
  $jr = [SigTela]::Ret($janela)
  $fotos = @()
  for ($n = 1; $n -le $Paginas; $n++) {
    $bmp = New-Object System.Drawing.Bitmap ($jr.Rt - $jr.L), ($jr.B - $jr.T)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($jr.L, $jr.T, 0, 0, $bmp.Size)
    $arq = $Saida
    if ($Paginas -gt 1) { $arq = $Saida.Replace('.png', "-$n.png") }
    $bmp.Save($arq, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
    $fotos += $arq
    if ($n -lt $Paginas) { [SigTela]::Tecla(0x22, $false, $false); Start-Sleep -Milliseconds 400 }
  }
  # Esc só com a lista ainda aberta: com o cadastro em inclusão, Esc fora da lista poderia cancelar a inclusão.
  if ([SigTela]::ListaAberta($janela)) { [SigTela]::Tecla(0x1B, $false, $false) }  # Esc: fecha a lista sem escolher
  Start-Sleep -Milliseconds 300
  $depois = [SigTela]::Texto($ctl.Handle)
  [ordered]@{ campo = $Campo; antes = $antes; depois = $depois; igual = ($antes -eq $depois); fotos = $fotos } | ConvertTo-Json -Compress
  exit 0
}

# ---------- pop-ups do SIG ----------
# CNPJ e CEP abrem consultas (Receita, endereço) em janela própria; mensagens também. O robô não fica preso: fecha cada
# janela por cima (botão Não/Cancelar/Fechar/Sair/OK, senão "fechar janela", senão Esc), traz o cadastro de volta e
# anota. Espera até $espera ms pela janela aparecer (as consultas demoram; nos outros campos, só confere).
function Fechar-Popups([int]$espera = 0) {
  $fechados = @()
  $fim = (Get-Date).AddMilliseconds($espera)
  do {
    $abertas = @([SigTela]::Popups($janela))
    if ($abertas.Count) { break }
    if ((Get-Date) -ge $fim) { return $fechados }
    Start-Sleep -Milliseconds 250
  } while ($true)
  for ($rodada = 0; $rodada -lt 6; $rodada++) {
    $abertas = @([SigTela]::Popups($janela))
    if (-not $abertas.Count) { break }
    $p = $abertas[0]
    $como = [SigTela]::FecharPopup([long]$p[0])
    Start-Sleep -Milliseconds 600
    if (@([SigTela]::Popups($janela) | Where-Object { $_[0] -eq $p[0] }).Count) {
      [SigTela]::Tecla(0x1B, $false, $false); $como += ' + Esc'; Start-Sleep -Milliseconds 500
    }
    $fechados += "'$($p[2])' ($como)"
  }
  if (-not [SigTela]::Ativar($janela)) { throw 'Não consegui trazer o cadastro do SIG de volta depois de fechar uma janela por cima.' }
  return $fechados
}

# ---------- preencher ----------
if (-not $Plano -or -not (Test-Path $Plano)) { Sair-ComErro 'Informe o plano de preenchimento (-Plano arquivo.json).' }
$itens = Get-Content $Plano -Raw -Encoding UTF8 | ConvertFrom-Json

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
$popups = @(Fechar-Popups 0)
$limiteCaixa = 18  # pontos escuros dentro do quadrado: ~9 desmarcada (borda), ~29 marcada (lido em 14/12/2026)
try {
foreach ($i in $itens) {
  $c = $mapa.campos | Where-Object { $_.campo -eq $i.campo } | Select-Object -First 1
  if (-not $c) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo fora do mapa' }; continue }
  if ($c.modo -eq 'so_leitura') { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo só de leitura' }; continue }
  $popups += @(Fechar-Popups 0)
  if ($null -ne $c.aba) { Abrir-Aba ([int]$c.aba) }
  $ctl = Achar-Campo $c
  if (-not $ctl) { Start-Sleep -Milliseconds 500; Ler-Controles; $ctl = Achar-Campo $c }
  if (-not $ctl) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo não achado na tela' }; continue }
  if (-not [SigTela]::Visivel($ctl.Handle)) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo não ficou visível (aba?)' }; continue }
  if (-not [SigTela]::Habilitado($ctl.Handle)) { $resultado += [ordered]@{ campo = $i.campo; ok = $false; erro = 'campo bloqueado (o SIG está em modo de inclusão?)' }; continue }

  # Caixa de marcar: só clica se estiver desmarcada, e confere pela imagem depois.
  if ($c.modo -eq 'caixa') {
    if ((Caixa-Marcada $ctl) -le $limiteCaixa) { [SigTela]::ClicarNo($ctl.Handle); Start-Sleep -Milliseconds 250 }
    $marcada = (Caixa-Marcada $ctl) -gt $limiteCaixa
    $resultado += [ordered]@{ campo = $i.campo; ok = $marcada; enviado = 'marcada'; lido = $(if ($marcada) { 'marcada' } else { 'desmarcada' }) }
    continue
  }

  $valor = [string]$i.valor
  if ($c.modo -in @('mascara', 'data')) { $valor = $valor -replace '[^0-9A-Za-z]', '' }
  # Relê depois do Tab; se o SIG perdeu tecla (16/12: limite 3000,00 entrou 300,00), apaga e digita de novo mais
  # devagar, até 2 vezes. Número, data e máscara comparam só os dígitos (o SIG formata: 3.000,00, 23/05/2052);
  # texto compara letras e números. Lista não é conferida aqui (a tela mostra a descrição, não o que se digitou).
  $tentativas = 0
  do {
    [SigTela]::ClicarNo($ctl.Handle)
    [SigTela]::Tecla(0x41, $true, $false)   # Ctrl+A
    [SigTela]::Tecla(0x2E, $false, $false)  # Delete
    $pausa = $(if ($tentativas -eq 0) { 15 } else { 90 })
    # Ctrl+A não seleciona nos campos de texto do SIG (16/12/2026: o texto novo entrava junto do antigo). Ctrl+Home,
    # Ctrl+Shift+End e Delete apagam tudo, inclusive no campo de várias linhas (Observações). Lista fica de fora:
    # nela Ctrl+Home pode trocar a opção.
    if ($c.modo -in @('texto', 'mascara', 'data')) {
      [SigTela]::Tecla(0x24, $true, $false); [SigTela]::Tecla(0x23, $true, $true); [SigTela]::Tecla(0x2E, $false, $false)
    }
    if ($c.modo -eq 'moeda') {
      # Campo de moeda do SIG (Limite Crédito): depois do Delete fica "0,00" com o cursor no começo e cada dígito entra
      # antes do zero (3000 virava 30.000,00; com a vírgula, 300,00). Segundo Delete tira o zero (",00"), digita a parte
      # inteira; centavos: seta para a direita (passa a vírgula), Shift+End e os centavos. Testado em 16/12/2026.
      [SigTela]::Tecla(0x2E, $false, $false)
      $partes = ($valor -replace '\.', '') -split ','
      [SigTela]::Digitar(($partes[0] -replace '\D', ''), $pausa)
      $cent = $(if ($partes.Count -gt 1) { ($partes[1] -replace '\D', '').PadRight(2, '0').Substring(0, 2) } else { '00' })
      if ($cent -ne '00') { [SigTela]::Tecla(0x27, $false, $false); [SigTela]::Tecla(0x23, $false, $true); [SigTela]::Digitar($cent, $pausa) }
    } else {
      [SigTela]::Digitar($valor, $pausa)
    }
    [SigTela]::Tecla(0x09, $false, $false)  # Tab: o SIG valida o campo ao sair
    Start-Sleep -Milliseconds 300
    # CNPJ/CPF e CEP chamam consultas que abrem janela por cima: espera um pouco por elas e fecha.
    $popups += @(Fechar-Popups $(if ($c.campo -in @('doc', 'cep') -and $tentativas -eq 0) { 3000 } else { 0 }))
    $lido = [SigTela]::Texto($ctl.Handle)
    $confere = $true
    if ($c.modo -ne 'lista') {
      if ($valor -match '^[\d.,/ -]+$') { $confere = (($lido -replace '\D', '') -eq ($valor -replace '\D', '')) }
      else {
        # Letras, números e espaços (espaço sumido também é erro: "RUADOENGENHONOVO").
        $n1 = (($lido -replace '[^0-9A-Za-z ]', '') -replace '\s+', ' ').Trim().ToUpper()
        $n2 = (($valor -replace '[^0-9A-Za-z ]', '') -replace '\s+', ' ').Trim().ToUpper()
        $confere = ($n1 -eq $n2)
      }
    }
    $tentativas++
  } while (-not $confere -and $tentativas -lt 3)
  $resultado += [ordered]@{ campo = $i.campo; ok = $confere; enviado = [string]$i.valor; lido = $lido; tentativas = $tentativas }
}
} catch {
  # O SIG saiu da frente (ou outra falha): para no meio e devolve o que já foi feito.
  [ordered]@{ preenchidos = $resultado; popups = $popups; erro = $_.Exception.Message } | ConvertTo-Json -Depth 4
  exit 1
}
[ordered]@{ preenchidos = $resultado; popups = $popups } | ConvertTo-Json -Depth 4
