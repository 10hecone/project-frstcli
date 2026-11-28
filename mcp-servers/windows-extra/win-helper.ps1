# Assistant Win32 du serveur MCP windows-extra (PowerShell 5.1, lance avec -STA).
# Entree : une requete JSON encodee en base64 (UTF-8). Sortie : une ligne JSON sur stdout.
# Fichier volontairement en ASCII : PowerShell 5.1 lit un .ps1 sans BOM en ANSI.
param([Parameter(Mandatory = $true)][string]$Request)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

$source = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

public class WinInfo {
    public long hwnd { get; set; }
    public string title { get; set; }
    public string process { get; set; }
    public int pid { get; set; }
    public string state { get; set; }
    public bool foreground { get; set; }
    public int x { get; set; }
    public int y { get; set; }
    public int width { get; set; }
    public int height { get; set; }
}

public class CaptureResult {
    public string path { get; set; }
    public string method { get; set; }
    public int width { get; set; }
    public int height { get; set; }
    public string preview { get; set; }
}

public static class WinX {
    public delegate bool EnumProc(IntPtr h, IntPtr l);

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public InputUnion u; }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);

    public static void InitDpi() {
        // Per-Monitor V2 : coordonnees et captures en pixels physiques.
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) { }
    }

    static RECT Bounds(IntPtr h) {
 RECT r;
        if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) == 0 && r.Right > r.Left) return r;
        GetWindowRect(h, out r);
        return r;
    }

    static RECT ClientBounds(IntPtr h) {
        RECT c;
 GetClientRect(h, out c);
 POINT p = new POINT();
        ClientToScreen(h, ref p);
        RECT r = new RECT();
        r.Left = p.X; r.Top = p.Y; r.Right = p.X + c.Right; r.Bottom = p.Y + c.Bottom;
        return r;
    }

    public static WinInfo Describe(long hwnd) {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h)) return null;
        int len = GetWindowTextLength(h);
        StringBuilder sb = new StringBuilder(len + 1);
        GetWindowText(h, sb, sb.Capacity);
 uint pid;
        GetWindowThreadProcessId(h, out pid);
        string name = "";
        try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch (Exception) { }
        RECT r = Bounds(h);
        WinInfo w = new WinInfo();
        w.hwnd = hwnd; w.title = sb.ToString(); w.process = name; w.pid = (int)pid;
        w.state = IsIconic(h) ? "minimized" : (IsZoomed(h) ? "maximized" : "normal");
 w.foreground = GetForegroundWindow() == h;
        w.x = r.Left; w.y = r.Top; w.width = r.Right - r.Left; w.height = r.Bottom - r.Top;
        return w;
    }

    public static List<WinInfo> List() {
        List<WinInfo> list = new List<WinInfo>();
 EnumWindows(delegate (IntPtr h, IntPtr l) {
     if (!IsWindowVisible(h)) return true;
     if (GetWindow(h, 4) != IntPtr.Zero) return true;     // fenetre possedee (dialogue)
     if ((GetWindowLong(h, -20) & 0x80) != 0) return true;      // WS_EX_TOOLWINDOW
     int cloaked;
     if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
     if (GetWindowTextLength(h) == 0) return true;
     WinInfo w = Describe(h.ToInt64());
     if (w != null) list.Add(w);
     return true;
        }, IntPtr.Zero);
 return list;
    }

    public static WinInfo Find(long hwnd, string title, string process) {
        if (hwnd != 0) return Describe(hwnd);
 if (!string.IsNullOrEmpty(process) && process.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) {
     process = process.Substring(0, process.Length - 4);
        }
 WinInfo best = null;
        long bestScore = -1;
        foreach (WinInfo w in List()) {
     if (!string.IsNullOrEmpty(title) && w.title.IndexOf(title, StringComparison.OrdinalIgnoreCase) < 0) continue;
     if (!string.IsNullOrEmpty(process) && !string.Equals(w.process, process, StringComparison.OrdinalIgnoreCase)) continue;
     long score = w.foreground ? long.MaxValue : (w.state == "minimized" ? 1 : (long)w.width * w.height);
     if (score > bestScore) { best = w; bestScore = score; }
        }
 return best;
    }

    static void SendKeys(INPUT[] inputs) {
        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Key(ushort vk, bool up) {
        INPUT[] i = new INPUT[1];
        i[0].type = 1;
 i[0].u.ki.wVk = vk;
 i[0].u.ki.dwFlags = up ? 2u : 0u;
        SendKeys(i);
    }

    public static void Press(ushort vk) {
        Key(vk, false); Thread.Sleep(30); Key(vk, true); Thread.Sleep(30);
    }

    public static void Chord(ushort modifier, ushort vk) {
        Key(modifier, false); Thread.Sleep(40);
        Press(vk);
        Key(modifier, true); Thread.Sleep(40);
    }

    public static void TypeText(string text) {
        foreach (char c in text) {
     INPUT[] i = new INPUT[2];
     i[0].type = 1; i[0].u.ki.wScan = c; i[0].u.ki.dwFlags = 4; // KEYEVENTF_UNICODE
     i[1].type = 1; i[1].u.ki.wScan = c; i[1].u.ki.dwFlags = 4 | 2;
            SendKeys(i);
     Thread.Sleep(12);
        }
    }

    public static bool Focus(long hwnd) {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h)) throw new Exception("fenetre introuvable (hwnd " + hwnd + ")");
        if (IsIconic(h)) { ShowWindow(h, 9); Thread.Sleep(300); }
 for (int attempt = 0; attempt < 5; attempt++) {
     if (GetForegroundWindow() == h) return true;
     IntPtr fg = GetForegroundWindow();
            uint ignored;
     uint fgThread = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out ignored);
     uint me = GetCurrentThreadId();
            bool attached = fgThread != 0 && fgThread != me && AttachThreadInput(me, fgThread, true);
     try {
         // A partir du 3e essai : touche Alt simulee, qui autorise SetForegroundWindow.
         if (attempt >= 2) Key(0x12, false);
  ShowWindow(h, IsZoomed(h) ? 3 : 5);
         BringWindowToTop(h);
  SetForegroundWindow(h);
  if (attempt >= 2) Key(0x12, true);
     } finally {
  if (attached) AttachThreadInput(me, fgThread, false);
     }
            if (attempt == 1 || attempt == 3) SwitchToThisWindow(h, true);
     Thread.Sleep(150);
        }
        return GetForegroundWindow() == h;
    }

    static bool MostlyBlack(Bitmap b) {
        int dark = 0, total = 0;
        for (int yi = 1; yi <= 24; yi++) {
     for (int xi = 1; xi <= 24; xi++) {
         Color c = b.GetPixel(b.Width * xi / 25, b.Height * yi / 25);
  total++;
         if (c.R + c.G + c.B < 24) dark++;
     }
 }
        return dark * 100 >= total * 97;
    }

    static Bitmap CaptureBitmap(IntPtr h, string method, bool client, out string used) {
        used = "";
        if (IsIconic(h)) { ShowWindow(h, 9); Thread.Sleep(400); }
        RECT target = client ? ClientBounds(h) : Bounds(h);
 int w = target.Right - target.Left, ht = target.Bottom - target.Top;
        if (w <= 0 || ht <= 0) throw new Exception("fenetre de taille nulle");

        if (method != "screen") {
     RECT wr;
     GetWindowRect(h, out wr);
            int fw = wr.Right - wr.Left, fh = wr.Bottom - wr.Top;
     using (Bitmap full = new Bitmap(fw, fh, PixelFormat.Format24bppRgb)) {
  bool ok;
         using (Graphics g = Graphics.FromImage(full)) {
      IntPtr hdc = g.GetHdc();
      try { ok = PrintWindow(h, hdc, 2); } finally { g.ReleaseHdc(hdc); }   // PW_RENDERFULLCONTENT
  }
         if (ok) {
      Rectangle crop = new Rectangle(target.Left - wr.Left, target.Top - wr.Top, w, ht);
      crop.Intersect(new Rectangle(0, 0, fw, fh));
      if (crop.Width > 0 && crop.Height > 0) {
          Bitmap result = full.Clone(crop, PixelFormat.Format24bppRgb);
   if (method == "printwindow" || !MostlyBlack(result)) { used = "printwindow"; return result; }
          result.Dispose();
      }
  }
     }
     if (method == "printwindow") throw new Exception("PrintWindow a echoue : essaie method=screen");
 }

 // Repli : la fenetre passe au premier plan, puis copie des pixels de l'ecran.
        Focus(h.ToInt64());
        Thread.Sleep(350);
        target = client ? ClientBounds(h) : Bounds(h);
        w = target.Right - target.Left; ht = target.Bottom - target.Top;
        Bitmap bmp = new Bitmap(w, ht, PixelFormat.Format24bppRgb);
 using (Graphics g = Graphics.FromImage(bmp)) {
     g.CopyFromScreen(target.Left, target.Top, 0, 0, new Size(w, ht), CopyPixelOperation.SourceCopy);
        }
        used = "screen";
        return bmp;
    }

    static string Preview(Bitmap b, int maxWidth) {
        Bitmap p = b;
        if (maxWidth > 0 && b.Width > maxWidth) {
     int nh = Math.Max(1, (int)((long)b.Height * maxWidth / b.Width));
     p = new Bitmap(maxWidth, nh, PixelFormat.Format24bppRgb);
            using (Graphics g = Graphics.FromImage(p)) {
         g.InterpolationMode = InterpolationMode.HighQualityBicubic;
         g.DrawImage(b, 0, 0, maxWidth, nh);
     }
        }
        try {
     using (MemoryStream ms = new MemoryStream()) {
         p.Save(ms, ImageFormat.Jpeg);
         return Convert.ToBase64String(ms.ToArray());
     }
        } finally {
            if (!object.ReferenceEquals(p, b)) p.Dispose();
 }
    }

    public static CaptureResult Capture(long hwnd, string method, bool client, string path, int maxPreview, bool withPreview) {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h)) throw new Exception("fenetre introuvable (hwnd " + hwnd + ")");
        string used;
        using (Bitmap b = CaptureBitmap(h, method, client, out used)) {
     b.Save(path, ImageFormat.Png);
     CaptureResult r = new CaptureResult();
     r.path = path; r.method = used; r.width = b.Width; r.height = b.Height;
     r.preview = withPreview ? Preview(b, maxPreview) : null;
     return r;
 }
    }

    public static void ClipFiles(string[] paths) {
        System.Collections.Specialized.StringCollection sc = new System.Collections.Specialized.StringCollection();
 sc.AddRange(paths);
 DataObject data = new DataObject();
        data.SetFileDropList(sc);
        Clipboard.SetDataObject(data, true, 10, 100);
    }

    public static void ClipImage(string path) {
        byte[] bytes = File.ReadAllBytes(path);
        Bitmap bmp;
        using (MemoryStream src = new MemoryStream(bytes))
        using (Image img = Image.FromStream(src)) {
     bmp = new Bitmap(img);
 }
        DataObject data = new DataObject();
 data.SetData(DataFormats.Bitmap, true, bmp);
        MemoryStream png = new MemoryStream();
        bmp.Save(png, ImageFormat.Png);
        data.SetData("PNG", false, png);
        Clipboard.SetDataObject(data, true, 10, 100);
    }

    public static string[] ClipFileList() {
        if (!Clipboard.ContainsFileDropList()) return new string[0];
        System.Collections.Specialized.StringCollection l = Clipboard.GetFileDropList();
 string[] a = new string[l.Count];
        l.CopyTo(a, 0);
        return a;
    }

    public static string ClipText() {
        return Clipboard.ContainsText() ? Clipboard.GetText() : null;
    }

    public static bool ClipSaveImage(string path) {
        if (!Clipboard.ContainsImage()) return false;
        using (Image img = Clipboard.GetImage()) { img.Save(path, ImageFormat.Png); }
        return true;
    }

    public static string ForegroundTitle() {
        WinInfo w = Describe(GetForegroundWindow().ToInt64());
        return w == null ? "" : w.title;
    }
}
'@

function Out-Result($value) {
    [Console]::Out.Write(($value | ConvertTo-Json -Compress -Depth 6))
}

function Resolve-Target($req) {
    $hwnd = 0
    if ($req.hwnd) { $hwnd = [long]$req.hwnd }
    $window = [WinX]::Find($hwnd, [string]$req.title, [string]$req.process)
    if (-not $window) {
 throw "aucune fenetre ne correspond (hwnd=$($req.hwnd), title=$($req.title), process=$($req.process)) : utilise WindowList"
    }
    return $window
}

function Focus-Target($window) {
    $ok = [WinX]::Focus([long]$window.hwnd)
    if (-not $ok) {
        throw "impossible de mettre '$($window.title)' au premier plan (fenetre active : '$([WinX]::ForegroundTitle())')"
    }
}

try {
    $json = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Request))
    $req = $json | ConvertFrom-Json

    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    Add-Type -TypeDefinition $source -ReferencedAssemblies System.Drawing, System.Windows.Forms -Language CSharp
    [WinX]::InitDpi()

    switch ([string]$req.action) {
        'list' {
     $windows = @([WinX]::List())
     if ($req.filter) {
         $f = [string]$req.filter
         $windows = @($windows | Where-Object { $_.title -like "*$f*" -or $_.process -like "*$f*" })
     }
     Out-Result @{ ok = $true; windows = $windows }
        }
 'focus' {
     $window = Resolve-Target $req
     $ok = [WinX]::Focus([long]$window.hwnd)
     Out-Result @{ ok = $true; focused = $ok; window = [WinX]::Describe([long]$window.hwnd); foreground = [WinX]::ForegroundTitle() }
        }
        'capture' {
     $window = Resolve-Target $req
     $result = [WinX]::Capture([long]$window.hwnd, [string]$req.method, [bool]$req.client_area, [string]$req.path, [int]$req.max_preview_width, [bool]$req.include_image)
     Out-Result @{ ok = $true; window = $window; capture = $result }
 }
        'clipboard' {
     switch ([string]$req.mode) {
  'set_files' { [WinX]::ClipFiles([string[]]@($req.paths)); Out-Result @{ ok = $true } }
         'set_image' { [WinX]::ClipImage([string]$req.path); Out-Result @{ ok = $true } }
         'get' {
      $saved = $false
      if ($req.save_path) { $saved = [WinX]::ClipSaveImage([string]$req.save_path) }
      $text = [WinX]::ClipText()
      if ($text -and $text.Length -gt 4000) { $text = $text.Substring(0, 4000) }
      Out-Result @{ ok = $true; files = @([WinX]::ClipFileList()); image_saved = $saved; text = $text }
         }
  default { throw "mode de presse-papiers inconnu : $($req.mode)" }
            }
        }
 'paste' {
     $window = Resolve-Target $req
     if ($req.as -eq 'image') { [WinX]::ClipImage([string]@($req.paths)[0]) } else { [WinX]::ClipFiles([string[]]@($req.paths)) }
     Focus-Target $window
     Start-Sleep -Milliseconds 200
     [WinX]::Chord(0x11, 0x56)   # Ctrl+V
     Start-Sleep -Milliseconds ([int]$req.wait_ms)
     if ($req.press_enter) {
         Focus-Target $window
  [WinX]::Press(0x0D)
  Start-Sleep -Milliseconds 500
     }
     Out-Result @{ ok = $true; window = [WinX]::Describe([long]$window.hwnd); sent = [bool]$req.press_enter }
        }
        'discord_open' {
     $window = [WinX]::Find(0, '', 'Discord')
     if (-not $window) { throw "Discord n'est pas ouvert (aucune fenetre du processus Discord)" }
            Focus-Target $window
     Start-Sleep -Milliseconds 200
            [WinX]::Chord(0x11, 0x4B)   # Ctrl+K : selecteur rapide
     Start-Sleep -Milliseconds 600
            [WinX]::TypeText([string]$req.name)
            Start-Sleep -Milliseconds 1000
     [WinX]::Press(0x0D)
            Start-Sleep -Milliseconds 1200
     Out-Result @{ ok = $true; window = [WinX]::Describe([long]$window.hwnd) }
 }
        default { throw "action inconnue : $($req.action)" }
    }
} catch {
    Out-Result @{ ok = $false; error = $_.Exception.Message }
    exit 1
}
