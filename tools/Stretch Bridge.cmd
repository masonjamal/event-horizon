<# :
@echo off
set "BRIDGE=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex (Get-Content -Raw -LiteralPath $env:BRIDGE)"
if errorlevel 1 pause
exit /b
#>
# Event Horizon: stretch the game window across the side-by-side monitors. Open the game first, then double-click this file.
# Asks which screens to use, then full screen or a normal window. It only moves and resizes that one window.
# Full screen keeps the window on top and pushes its title bar off the top edge. To undo, run this again and type X.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Win {
  public delegate bool Cb(IntPtr h, IntPtr p);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(Cb cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hgt, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, Cb cb, IntPtr p);
  // the part of the window that shows the page (below the title bar)
  public static IntPtr Page(IntPtr top) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumChildWindows(top, (h, p) => {
      var c = new StringBuilder(100); GetClassName(h, c, 100);
      if (c.ToString() == "Chrome_RenderWidgetHostHWND" && IsWindowVisible(h)) {
        RECT r; GetWindowRect(h, out r); long a = (long)(r.R - r.L) * (r.B - r.T);
        if (a > area) { area = a; best = h; }
      }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static IntPtr Find() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => {
      if (!IsWindowVisible(h)) return true;
      var t = new StringBuilder(300); GetWindowText(h, t, 300);
      var c = new StringBuilder(100); GetClassName(h, c, 100);
      // Chrome and Edge windows only, titled exactly by the game (not a File Explorer folder or an editor)
      if (c.ToString().StartsWith("Chrome_WidgetWin") && t.ToString().StartsWith("Event Horizon")) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[void][Win]::SetProcessDPIAware()
$h = [Win]::Find()
if ($h -eq [IntPtr]::Zero) { Write-Host "Open Event Horizon first (the installed app or its tab in front), then run this again."; exit 1 }
# full-size landscape monitors only, so the case screen is left out
$mons = @([System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Bounds.Width -gt $_.Bounds.Height -and $_.Bounds.Height -ge 1000 })
if ($mons.Count -lt 2) { Write-Host "Only one full-size monitor found."; exit 1 }
$mons = @($mons | Sort-Object { $_.Bounds.Left })
$prompt = if ($mons.Count -ge 3) { "Enter = all screens,  L = left two,  R = right two,  X = undo" } else { "Enter = stretch,  X = undo" }
$pick = (Read-Host $prompt).Trim().ToLower()
$h = [Win]::Find()
if ($h -eq [IntPtr]::Zero) { Write-Host "Event Horizon is not open any more."; exit 1 }
$top0 = [IntPtr](-1); $normal = [IntPtr](-2)
if ($pick -eq "x") {
  [void][Win]::SetWindowPos($h, $normal, 0, 0, 0, 0, 0x0003)
  [void][Win]::ShowWindow($h, 9); [void][Win]::ShowWindow($h, 3)
  exit 0
}
if ($mons.Count -ge 3 -and $pick -eq "l") { $mons = @($mons[0], $mons[1]) }
elseif ($mons.Count -ge 3 -and $pick -eq "r") { $mons = @($mons[$mons.Count - 2], $mons[$mons.Count - 1]) }
$full = (Read-Host "Enter = full screen,  W = normal window").Trim().ToLower() -ne "w"
# full screen uses the whole monitor; a normal window stays above the taskbar
$areas = @($mons | ForEach-Object { if ($full) { $_.Bounds } else { $_.WorkingArea } })
$left = ($areas | ForEach-Object { $_.Left } | Measure-Object -Minimum).Minimum
$right = ($areas | ForEach-Object { $_.Right } | Measure-Object -Maximum).Maximum
$top = ($areas | ForEach-Object { $_.Top } | Measure-Object -Maximum).Maximum
$bottom = ($areas | ForEach-Object { $_.Bottom } | Measure-Object -Minimum).Minimum
[void][Win]::ShowWindow($h, 9)   # restore if maximized or minimized
Start-Sleep -Milliseconds 250
$o = New-Object Win+RECT; $v = New-Object Win+RECT
# two passes: the frame can change size once the window has moved
foreach ($pass in 1, 2) {
  [void][Win]::GetWindowRect($h, [ref]$o)
  $l = 0; $t = 0; $r = 0; $b = 0; $ok = $false
  if ($full) {
    $pg = [Win]::Page($h)
    if ($pg -ne [IntPtr]::Zero) { [void][Win]::GetWindowRect($pg, [ref]$v); $ok = $true }
    else { Write-Host "Could not find the page inside the window, so this is a normal stretch."; $full = $false; Start-Sleep 4 }
  }
  # Windows keeps a few invisible pixels around a window; allow for them so the picture reaches the screen edges
  if (-not $full) { $ok = [Win]::DwmGetWindowAttribute($h, 9, [ref]$v, 16) -eq 0 }
  if ($ok) { $l = $v.L - $o.L; $t = $v.T - $o.T; $r = $o.R - $v.R; $b = $o.B - $v.B }
  $z = if ($full) { $top0 } else { $normal }
  # 0x0440: show, and let the window hang past the top edge
  [void][Win]::SetWindowPos($h, $z, $left - $l, $top - $t, ($right - $left) + $l + $r, ($bottom - $top) + $t + $b, 0x0440)
  Start-Sleep -Milliseconds 400
}
[void][Win]::SetForegroundWindow($h)
