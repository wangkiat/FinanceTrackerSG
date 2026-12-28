param(
  [Parameter(Mandatory = $true)]
  [string]$OutputPath
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$images = @()
foreach ($size in $sizes) {
  $bitmap = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $scale = $size / 256.0
  $graphics.ScaleTransform($scale, $scale)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $path.AddArc(8, 8, 64, 64, 180, 90)
  $path.AddArc(184, 8, 64, 64, 270, 90)
  $path.AddArc(184, 184, 64, 64, 0, 90)
  $path.AddArc(8, 184, 64, 64, 90, 90)
  $path.CloseFigure()
  $bounds = New-Object System.Drawing.Rectangle(8, 8, 240, 240)
  $background = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bounds, [System.Drawing.Color]::FromArgb(19, 62, 52),
    [System.Drawing.Color]::FromArgb(41, 118, 94), 45
  )
  $graphics.FillPath($background, $path)

  $bars = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(225, 238, 230))
  $graphics.FillRectangle($bars, 51, 154, 28, 50)
  $graphics.FillRectangle($bars, 98, 131, 28, 73)
  $graphics.FillRectangle($bars, 145, 104, 28, 100)
  $line = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(180, 242, 188), 11)
  $line.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $line.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $line.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $points = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(50, 124)),
    (New-Object System.Drawing.PointF(97, 91)),
    (New-Object System.Drawing.PointF(131, 103)),
    (New-Object System.Drawing.PointF(193, 53))
  )
  $graphics.DrawLines($line, $points)
  $graphics.DrawLine($line, 169, 53, 193, 53)
  $graphics.DrawLine($line, 193, 53, 193, 77)

  $imageStream = New-Object System.IO.MemoryStream
  $bitmap.Save($imageStream, [System.Drawing.Imaging.ImageFormat]::Png)
  $images += ,$imageStream.ToArray()
  $imageStream.Dispose()
  $line.Dispose()
  $bars.Dispose()
  $background.Dispose()
  $path.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
}

$stream = [System.IO.File]::Create($OutputPath)
$writer = New-Object System.IO.BinaryWriter($stream)
try {
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$sizes.Count)
  $offset = 6 + 16 * $sizes.Count
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $dimension = if ($sizes[$i] -eq 256) { 0 } else { $sizes[$i] }
    $writer.Write([byte]$dimension)
    $writer.Write([byte]$dimension)
    $writer.Write([byte]0)
    $writer.Write([byte]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$images[$i].Length)
    $writer.Write([uint32]$offset)
    $offset += $images[$i].Length
  }
  foreach ($image in $images) { $writer.Write([byte[]]$image) }
} finally {
  $writer.Dispose()
  $stream.Dispose()
}
