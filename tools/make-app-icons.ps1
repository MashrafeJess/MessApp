# Generates the app's launcher icons and native splash mark from the in-app
# brand, so the launcher icon and the startup screen match the "M" mark the app
# draws for itself (mobile/App.tsx -> st.brandMark / st.splashMark).
#
# Writes two things:
#   mobile/assets/                     1024px masters, the source of truth
#   mobile/android/.../res/mipmap-*    the density buckets Android actually loads
#
# Re-run it after changing the colour, letter or proportions. Nothing else
# regenerates these, so hand-editing the res/ PNGs will be silently overwritten.
#
#   powershell -NoProfile -File tools/make-app-icons.ps1
#
# The PNGs are committed. This script exists so they can be regenerated and
# adjusted, rather than being opaque binaries nobody can change.

Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

$script:OutDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\mobile\assets'))
New-Item -ItemType Directory -Force -Path $script:OutDir | Out-Null

$Green    = [System.Drawing.Color]::FromArgb(255, 23, 77, 58)   # colors.primary #174D3A
$White    = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)
$Letter   = 'M'
$FontName = 'Segoe UI Black'
# st.splashMark is a 54pt box with a 17pt radius.
$RadiusRatio = 17.0 / 54.0

function New-RoundedPath {
    param([single]$X, [single]$Y, [single]$Size, [single]$R)
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $R * 2
    $p.AddArc($X,               $Y,               $d, $d, 180, 90)
    $p.AddArc($X + $Size - $d,  $Y,               $d, $d, 270, 90)
    $p.AddArc($X + $Size - $d,  $Y + $Size - $d,  $d, $d,   0, 90)
    $p.AddArc($X,               $Y + $Size - $d,  $d, $d,  90, 90)
    $p.CloseFigure()
    return $p
}

function New-Icon {
    param(
        [int]$Size,
        [string]$File,
        [ValidateSet('FullBleed', 'Tile', 'GlyphOnly')]
        [string]$Style,
        [single]$TileRatio  = 0,   # tile edge as a fraction of the canvas
        [single]$GlyphRatio = 0.35 # *rendered* glyph height as a fraction of the canvas
    )

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $brushGreen = New-Object System.Drawing.SolidBrush($Green)
    $brushWhite = New-Object System.Drawing.SolidBrush($White)

    switch ($Style) {
        'FullBleed' {
            # iOS and Android apply their own corner mask to the launcher icon,
            # so ship an opaque square and let the OS round it. A pre-rounded
            # icon with transparent corners gets a black box on older Androids.
            #
            # Clear(), not FillRectangle(): an antialiased fill feathers its own
            # outer edge against the empty canvas, leaving a 1px border at
            # roughly half alpha. The App Store rejects an icon with any alpha
            # at all, so every pixel here has to be written solid.
            $g.Clear($Green)
        }
        'Tile' {
            $g.Clear([System.Drawing.Color]::Transparent)
            $tile = $Size * $TileRatio
            $off  = ($Size - $tile) / 2
            $path = New-RoundedPath -X $off -Y $off -Size $tile -R ($tile * $RadiusRatio)
            $g.FillPath($brushGreen, $path)
            $path.Dispose()
        }
        'GlyphOnly' { $g.Clear([System.Drawing.Color]::Transparent) }
    }

    # Build the glyph as a path, then scale and translate it by its own bounding
    # box. Sizing off the measured outline instead of the em size keeps the mark
    # at an exact fraction of the canvas whatever the font's internal metrics do.
    $family = New-Object System.Drawing.FontFamily($FontName)
    $glyph  = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glyph.AddString($Letter, $family, [int][System.Drawing.FontStyle]::Bold, 512,
                     (New-Object System.Drawing.PointF(0, 0)),
                     [System.Drawing.StringFormat]::GenericTypographic)

    $b = $glyph.GetBounds()
    $scale = ($Size * $GlyphRatio) / $b.Height
    $m = New-Object System.Drawing.Drawing2D.Matrix
    $m.Scale($scale, $scale)
    $glyph.Transform($m)

    $b = $glyph.GetBounds()
    $m2 = New-Object System.Drawing.Drawing2D.Matrix
    $m2.Translate((($Size - $b.Width) / 2) - $b.X, (($Size - $b.Height) / 2) - $b.Y)
    $glyph.Transform($m2)
    $g.FillPath($brushWhite, $glyph)

    $bmp.Save((Join-Path $script:OutDir $File), [System.Drawing.Imaging.ImageFormat]::Png)

    $glyph.Dispose(); $m.Dispose(); $m2.Dispose(); $family.Dispose()
    $brushGreen.Dispose(); $brushWhite.Dispose(); $g.Dispose(); $bmp.Dispose()
    Write-Host ("  {0,-18} {1}x{1}  {2}" -f $File, $Size, $Style)
}

Write-Host "Masters -> $script:OutDir"

# Launcher icon (iOS, and Android's legacy fallback): opaque, edge to edge.
New-Icon -Size 1024 -File 'icon.png' -Style FullBleed -GlyphRatio 0.44

# Android adaptive foreground. Transparent, no tile: the green comes from
# android.adaptiveIcon.backgroundColor, which the launcher masks to whatever
# shape the device uses. Only the centre 66% of this layer is guaranteed to
# survive that mask, so the glyph stays well inside it.
#
# The ratio is divided by 108/72 because Android renders this layer at 108dp
# but shows only its centre 72dp -- an effective 1.5x zoom. Without that, a
# glyph authored to look right in the file comes out half again too large on
# the launcher, next to the same mark on iOS.
New-Icon -Size 1024 -File 'adaptive-icon.png' -Style GlyphOnly -GlyphRatio (0.44 / (108.0/72.0))

# Native splash mark: the same rounded tile the app draws while it restores a
# session, so the native splash hands over to the JS one without a visible jump.
New-Icon -Size 1024 -File 'splash-icon.png' -Style Tile -TileRatio 0.80 -GlyphRatio 0.28

# Web favicon.
New-Icon -Size 196 -File 'favicon.png' -Style Tile -TileRatio 1.0 -GlyphRatio 0.35


# ---------------------------------------------------------------------------
# Native Android resources.
#
# Android picks a density bucket at install time rather than scaling one file,
# so each of these has to exist at its own pixel size.
# ---------------------------------------------------------------------------

$Res = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\mobile\android\app\src\main\res'))
if (-not (Test-Path $Res)) {
    Write-Host "`nNo android/ project at $Res - skipping native resources."
    return
}

# dp -> px multiplier for each bucket.
$Densities = [ordered]@{ mdpi = 1.0; hdpi = 1.5; xhdpi = 2.0; xxhdpi = 3.0; xxxhdpi = 4.0 }

function New-Density {
    param([string]$Bucket, [string]$Folder, [string]$File, [int]$Dp, [string]$Style,
          [single]$TileRatio = 0, [single]$GlyphRatio = 0.35)
    $dir = Join-Path $Res "$Folder-$Bucket"
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $px = [int][Math]::Round($Dp * $Densities[$Bucket])
    $saved = $script:OutDir
    $script:OutDir = $dir
    New-Icon -Size $px -File $File -Style $Style -TileRatio $TileRatio -GlyphRatio $GlyphRatio | Out-Null
    $script:OutDir = $saved
    return $px
}

Write-Host "`nNative Android resources -> $Res"
foreach ($bucket in $Densities.Keys) {
    # Legacy launcher icon, pre-Android-8 and the fallback everywhere else: 48dp.
    $a = New-Density $bucket 'mipmap' 'ic_launcher.png'      48  'FullBleed' -GlyphRatio 0.44
    # Some launchers ask for a round variant by name; the OS does not derive it.
    $b = New-Density $bucket 'mipmap' 'ic_launcher_round.png' 48  'FullBleed' -GlyphRatio 0.44
    # Adaptive foreground is authored at 108dp but only its centre 72dp shows,
    # hence the same 1.5x correction the 1024px master uses.
    $c = New-Density $bucket 'mipmap' 'ic_launcher_foreground.png' 108 'GlyphOnly' -GlyphRatio (0.44 / (108.0/72.0))
    # Android 12+ draws the splash icon on a fixed 288dp canvas and masks it to
    # the centre two thirds. The mark is sized to 68dp so the rounded tile lands
    # at ~54dp -- the size App.tsx draws its own splash mark at.
    $d = New-Density $bucket 'drawable' 'splashscreen_logo.png' 288 'Tile' -TileRatio (0.80 * 68.0 / 288.0) -GlyphRatio (0.28 * 68.0 / 288.0)
    Write-Host ("  {0,-8} launcher {1}px  foreground {2}px  splash {3}px" -f $bucket, $a, $c, $d)
}

# The monochrome layer Android 13+ tints for themed icons is the same silhouette
# as the foreground, so it is copied rather than drawn twice.
foreach ($bucket in $Densities.Keys) {
    Copy-Item (Join-Path $Res "mipmap-$bucket\ic_launcher_foreground.png") `
              (Join-Path $Res "mipmap-$bucket\ic_launcher_monochrome.png") -Force
}

# Vector wrappers that bind the layers together on Android 8+.
$anydpi = Join-Path $Res 'mipmap-anydpi-v26'
New-Item -ItemType Directory -Force -Path $anydpi | Out-Null
$adaptive = @'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/iconBackground"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
'@
Set-Content -Path (Join-Path $anydpi 'ic_launcher.xml')       -Value $adaptive -Encoding UTF8
Set-Content -Path (Join-Path $anydpi 'ic_launcher_round.xml') -Value $adaptive -Encoding UTF8
Write-Host "  adaptive-icon XML + monochrome layer written"

