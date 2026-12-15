$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location $projectRoot
try {
    & .\.venv\Scripts\python -m pytest -c backend/pyproject.toml backend/tests -q
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    & .\.venv\Scripts\python -m ruff check backend scripts
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    & .\.venv\Scripts\python -m ruff format --check backend scripts
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    Push-Location frontend
    try {
        npm test
        if ($LASTEXITCODE) { exit $LASTEXITCODE }
        npm run lint
        if ($LASTEXITCODE) { exit $LASTEXITCODE }
        npm run build
        exit $LASTEXITCODE
    } finally { Pop-Location }
} finally { Pop-Location }
