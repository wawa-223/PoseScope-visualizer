param(
  [string]$Source = "F:\ego\test",
  [string]$Output = "F:\ego\egosmith-visualizer\local-data\egodex",
  [int]$Limit = 0,
  [switch]$SkipVideo
)

$episodes = Get-ChildItem -LiteralPath $Source -Recurse -File -Filter *.hdf5 | Sort-Object FullName
if ($Limit -gt 0) { $episodes = $episodes | Select-Object -First $Limit }
if (-not $episodes) { throw "No EgoDex HDF5 episodes found under $Source" }

$index = 0
foreach ($episode in $episodes) {
  $index++
  $task = $episode.Directory.Name
  $safeTask = ($task -replace '[^A-Za-z0-9_-]', '-')
  $id = "egodex-$safeTask-$($episode.BaseName)"
  $arguments = @(
    "tools\adapters\egodex\run_egodex_adapter.py",
    "--source", $episode.FullName,
    "--output", (Join-Path $Output $id),
    "--sequence-id", $id,
    "--split", "test"
  )
  if ($SkipVideo) { $arguments += "--skip-video" }
  Write-Host "[$index/$($episodes.Count)] $task/$($episode.Name)"
  & py @arguments
  if ($LASTEXITCODE -ne 0) { throw "Conversion failed for $($episode.FullName)" }
}

Write-Host "Converted $index EgoDex episodes into $Output"
