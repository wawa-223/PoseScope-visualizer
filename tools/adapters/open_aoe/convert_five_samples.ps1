$ErrorActionPreference = "Continue"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$sourceRoot = "F:\ego\OpenAoE-samples"
$outputRoot = Join-Path $projectRoot "local-data\open-aoe"
$converter = Join-Path $PSScriptRoot "convert_open_aoe.py"

$samples = @(
    "aoe_20260131_193655_p002",
    "aoe_20260131_204056_p001",
    "aoe_20260131_204056_p003",
    "aoe_20260131_205349_p000",
    "aoe_20260201_191442_p000"
)

Write-Host "Converting five OpenAoE samples" -ForegroundColor Cyan

foreach ($sample in $samples) {
    $source = Join-Path $sourceRoot $sample
    $output = Join-Path $outputRoot $sample
    Write-Host ""
    Write-Host "========== $sample ==========" -ForegroundColor Cyan

    & py -u $converter --source $source --output $output
    if ($LASTEXITCODE -ne 0) {
        Write-Host "CONVERSION FAILED: $sample" -ForegroundColor Red
    } else {
        Write-Host "CONVERSION COMPLETE: $sample" -ForegroundColor Green
    }
}

Write-Host ""
Write-Host "Conversion verification" -ForegroundColor Cyan
foreach ($sample in $samples) {
    $output = Join-Path $outputRoot $sample
    $required = @(
        "manifest.json",
        "actions.json",
        "hands.npz",
        "camera.npz",
        "video.mp4",
        "video_undistorted.mp4",
        "hands_visualization.mp4",
        "trajectory_overview.png",
        "undistorted_video_info.json"
    )
    $converted = 0
    foreach ($file in $required) {
        if (Test-Path (Join-Path $output $file)) { $converted++ }
    }
    $complete = $converted -eq $required.Count
    $color = if ($complete) { "Green" } else { "Red" }
    Write-Host "$sample : $converted/$($required.Count) files, complete=$complete" -ForegroundColor $color
}

Write-Host ""
Write-Host "Batch conversion finished." -ForegroundColor Green
