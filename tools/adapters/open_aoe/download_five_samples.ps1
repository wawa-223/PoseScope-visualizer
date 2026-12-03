$ErrorActionPreference = "Continue"
$env:HF_HUB_DISABLE_XET = "1"

$destination = "F:\ego\OpenAoE-samples"
$repository = "inclusionAI/OpenAoE-2000h"

$samples = @(
    "aoe_20260131_193655_p002",
    "aoe_20260131_204056_p001",
    "aoe_20260131_204056_p003",
    "aoe_20260131_205349_p000",
    "aoe_20260201_191442_p000"
)

$files = @(
    "raw_video.mp4",
    "video_info.json",
    "ego_annotation/ego_action_annotation.json",
    "ego_process/ego_hands_reconstruction/hands.npz",
    "ego_process/ego_hands_reconstruction/camera_traj.npz",
    "ego_process/ego_undistorted_video/raw_video_undistorted.mp4",
    "ego_process/ego_undistorted_video/undistorted_video_info.json",
    "ego_process/ego_hands_reconstruction/visualization/hands_combined.mp4",
    "ego_process/ego_hands_reconstruction/visualization/overview.png"
)

Write-Host "Downloading five complete OpenAoE samples to $destination" -ForegroundColor Cyan

foreach ($sample in $samples) {
    Write-Host ""
    Write-Host "========== $sample ==========" -ForegroundColor Cyan
    foreach ($file in $files) {
        Write-Host "[$sample] $file" -ForegroundColor Yellow
        & hf download $repository "$sample/$file" --repo-type dataset --local-dir $destination
        if ($LASTEXITCODE -ne 0) {
            Write-Host "FAILED: $sample/$file" -ForegroundColor Red
        }
    }
}

Write-Host ""
Write-Host "Download verification" -ForegroundColor Cyan
foreach ($sample in $samples) {
    $root = Join-Path $destination $sample
    $downloaded = 0
    foreach ($file in $files) {
        if (Test-Path (Join-Path $root $file)) { $downloaded++ }
    }
    $complete = $downloaded -eq $files.Count
    $color = if ($complete) { "Green" } else { "Red" }
    Write-Host "$sample : $downloaded/$($files.Count) files, complete=$complete" -ForegroundColor $color
}

Write-Host ""
Write-Host "Download script finished. Incomplete files can be resumed by running this script again." -ForegroundColor Green
