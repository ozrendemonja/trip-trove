@echo off
setlocal
set "bash=%ProgramFiles%\Git\bin\bash.exe"
for %%G in (git.exe) do set "gitDir=%%~dp$PATH:G"
if defined gitDir if exist "%gitDir%..\bin\bash.exe" set "bash=%gitDir%..\bin\bash.exe"
if not exist "%bash%" (
    echo Git for Windows is required. Install it or run sh docker/start-logs.sh from Git Bash. 1>&2
    exit /b 1
)
cd /d "%~dp0" || exit /b 1
"%bash%" --noprofile --norc ./start-logs.sh
exit /b %errorlevel%
