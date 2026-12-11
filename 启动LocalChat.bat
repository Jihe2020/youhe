@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

rem 如需指定模型目录，自行取消下一行注释并改成你的路径
rem set "OLLAMA_MODELS=<你的模型目录>"
set "OLLAMA_VULKAN=false"

set "PYW=%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe"
if not exist "%PYW%" (
  where pythonw >nul 2>&1
  if %errorlevel%==0 set "PYW=pythonw"
)

rem Define OLLAMA_EXE outside the if block: inside a block %VAR% expands too early.
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if not exist "%OLLAMA_EXE%" set "OLLAMA_EXE=ollama"

curl -s -m 2 http://127.0.0.1:11434/api/tags >nul 2>&1
if errorlevel 1 (
  start "Ollama" /min "%OLLAMA_EXE%" serve
  timeout /t 8 >nul
)

curl -s -m 2 http://127.0.0.1:8741/ >nul 2>&1
if errorlevel 1 (
  start "" /min "%PYW%" "%~dp0server.py"
  timeout /t 3 >nul
)

set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

start "" "%BROWSER%" --app=http://127.0.0.1:8741 --user-data-dir="%LOCALAPPDATA%\LocalChatProfile" --window-size=1120,780 --window-position=120,80

rem Activate the app window so the keyboard focus lands on it (fixes caret disappearing)
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0activate.ps1"
exit
