param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet("setup-wave1", "setup-wave3", "status", "merge-wave1", "merge-wave3", "clean")]
    [string]$Action
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$WorktreeBase = Join-Path (Split-Path $RepoRoot -Parent) "archipelago-worktrees"

$Wave1Specs = @(
    @{ Dir = "wt-diorama"; Branch = "feat/diorama-engine"; Desc = "Agent 1 - 3D Chamfered Voxel Island & Ocean Engine" },
    @{ Dir = "wt-audio";   Branch = "feat/soundscape";     Desc = "Agent 2 - Generative WebAudio Soundscape" },
    @{ Dir = "wt-relay";   Branch = "feat/focus-relay";    Desc = "Agent 3 - Focus Engine, Co-Focus Bots & WS Relay" },
    @{ Dir = "wt-webapp";  Branch = "feat/web-app";        Desc = "Agent 4 - Cozy Studio & Compact HUD + Exporter" }
)

$Wave3Specs = @(
    @{ Dir = "wt-desktop"; Branch = "feat/desktop";        Desc = "Agent 5 - Tauri v2 Desktop Corner Companion" },
    @{ Dir = "wt-polish";  Branch = "feat/polish";         Desc = "Agent 6 - Biome Magic, Hotkeys & Stress Benchmarks" }
)

function New-WaveWorktrees($Specs) {
    if (-not (Test-Path $WorktreeBase)) {
        New-Item -ItemType Directory -Path $WorktreeBase -Force | Out-Null
    }

    foreach ($spec in $Specs) {
        $wtPath = Join-Path $WorktreeBase $spec.Dir
        if (Test-Path $wtPath) {
            Write-Host "[skip] Worktree already exists: $wtPath ($($spec.Branch))" -ForegroundColor Yellow
            continue
        }

        $branchExists = git -C $RepoRoot branch --list $spec.Branch
        if ($branchExists) {
            Write-Host "[create] Attaching existing branch $($spec.Branch) -> $wtPath" -ForegroundColor Cyan
            git -C $RepoRoot worktree add $wtPath $spec.Branch
        } else {
            Write-Host "[create] Creating branch $($spec.Branch) -> $wtPath" -ForegroundColor Green
            git -C $RepoRoot worktree add -b $spec.Branch $wtPath main
        }
    }
}

function Show-WorktreeStatus {
    Write-Host "`n=== Git Worktree Overview ===" -ForegroundColor Cyan
    git -C $RepoRoot worktree list

    if (Test-Path $WorktreeBase) {
        $dirs = Get-ChildItem -Path $WorktreeBase -Directory -ErrorAction SilentlyContinue
        foreach ($d in $dirs) {
            $branch = git -C $d.FullName rev-parse --abbrev-ref HEAD
            $lastCommit = git -C $d.FullName log -1 --oneline
            $dirty = git -C $d.FullName status --porcelain
            $stateLabel = if ($dirty) { "DIRTY" } else { "CLEAN" }
            $color = if ($dirty) { "Yellow" } else { "Green" }
            Write-Host ("`n[{0}] ({1}) - {2}" -f $d.Name, $branch, $stateLabel) -ForegroundColor $color
            Write-Host ("  HEAD: {0}" -f $lastCommit)
            if ($dirty) {
                $dirty | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkYellow }
            }
        }
    }
}

function Merge-WaveBranches($Specs, [string]$WaveName) {
    $currentBranch = git -C $RepoRoot rev-parse --abbrev-ref HEAD
    if ($currentBranch -ne "main") {
        throw "Main workspace must be on 'main' branch before merging (currently on '$currentBranch')."
    }

    foreach ($spec in $Specs) {
        $wtPath = Join-Path $WorktreeBase $spec.Dir
        if (Test-Path $wtPath) {
            $porcelain = git -C $wtPath status --porcelain
            if ($porcelain) {
                $nonLockChanges = $porcelain | Where-Object { $_ -notmatch "package-lock\.json$" }
                if ($nonLockChanges) {
                    throw "Worktree '$($spec.Dir)' has uncommitted changes outside package-lock.json. Commit them before merging."
                }
                git -C $wtPath checkout -- package-lock.json 2>$null
            }
        }

        Write-Host "[merge] Merging $($spec.Branch) into main..." -ForegroundColor Cyan
        git -C $RepoRoot merge --no-ff --no-commit $spec.Branch
        $conflicts = git -C $RepoRoot diff --name-only --diff-filter=U
        if ($conflicts) {
            $nonLockConflicts = $conflicts | Where-Object { $_ -ne "package-lock.json" }
            if ($nonLockConflicts) {
                throw "Unexpected merge conflict in files: $($nonLockConflicts -join ', ')"
            }
            git -C $RepoRoot checkout --ours package-lock.json
            git -C $RepoRoot add package-lock.json
        }

        $staged = git -C $RepoRoot diff --cached --name-only
        if ($staged) {
            git -C $RepoRoot commit -m "merge($WaveName): integrate $($spec.Branch)"
        } else {
            Write-Host "[skip] $($spec.Branch) has no new commits ahead of main." -ForegroundColor Yellow
        }
    }

    Write-Host "[npm] Regenerating unified workspace package-lock.json..." -ForegroundColor Green
    Push-Location $RepoRoot
    try {
        npm install
        $lockChanged = git -C $RepoRoot status --porcelain package-lock.json
        if ($lockChanged) {
            git -C $RepoRoot add package-lock.json
            git -C $RepoRoot commit -m "chore($WaveName): refresh unified workspace package-lock.json"
        }
    } finally {
        Pop-Location
    }
}

function Remove-AllWorktrees {
    $allSpecs = $Wave1Specs + $Wave3Specs
    foreach ($spec in $allSpecs) {
        $wtPath = Join-Path $WorktreeBase $spec.Dir
        if (Test-Path $wtPath) {
            Write-Host "[remove] Removing worktree $wtPath..." -ForegroundColor Cyan
            git -C $RepoRoot worktree remove $wtPath --force
        }
    }
    git -C $RepoRoot worktree prune
    if (Test-Path $WorktreeBase) {
        $remaining = Get-ChildItem -Path $WorktreeBase -Force -ErrorAction SilentlyContinue
        if (-not $remaining) {
            Remove-Item -Path $WorktreeBase -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host "Worktrees cleaned." -ForegroundColor Green
}

switch ($Action) {
    "setup-wave1" { New-WaveWorktrees $Wave1Specs; Show-WorktreeStatus }
    "setup-wave3" { New-WaveWorktrees $Wave3Specs; Show-WorktreeStatus }
    "status"      { Show-WorktreeStatus }
    "merge-wave1" { Merge-WaveBranches $Wave1Specs "wave1" }
    "merge-wave3" { Merge-WaveBranches $Wave3Specs "wave3" }
    "clean"       { Remove-AllWorktrees }
}
