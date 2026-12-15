@echo off
setlocal
cd /d "%~dp0"
title CandelariaLab 1.3
if exist ".venv\Scripts\python.exe" goto :check
py -3 -c "import sys;sys.exit(sys.version_info < (3,12))" >nul 2>&1
if not errorlevel 1 (
    py -3 -m venv .venv
) else (
    python -c "import sys;sys.exit(sys.version_info < (3,12))" >nul 2>&1
    if errorlevel 1 goto :nopy
    python -m venv .venv
)
if not exist ".venv\Scripts\python.exe" goto :error
:check
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, pydantic, jsonschema;assert int(pydantic.VERSION.split('.')[0])==2" >nul 2>&1
if not errorlevel 1 goto :run
echo Primera ejecucion. Se necesita Internet para instalar los paquetes de Python.
".venv\Scripts\python.exe" -m pip install -r "backend\requirements-app.txt"
if errorlevel 1 goto :error
:run
echo Abriendo http://127.0.0.1:8000/    Cierra con Ctrl+C.
".venv\Scripts\python.exe" "scripts\serve.py"
if errorlevel 1 goto :error
exit /b 0
:nopy
echo Instala Python 3.12 o posterior y habilita su uso desde la consola.
:error
echo Puedes abrir Estudio.html sin instalar nada.
pause
exit /b 1
