@echo off
chcp 65001 >nul
echo ============================================
echo   QQ 机器人 - 一键启动
echo   1/2 启动 NapCat（QQ登录）
echo   2/2 启动桥接服务（连模型）
echo ============================================
echo.

REM === 检查 NapCat 是否已运行（3001 端口）===
netstat -ano | findstr ":3001" | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo [NapCat] 已在运行，跳过启动
) else (
  echo [NapCat] 启动中（用你的 QQ 号登录）...
  REM 按你的 NapCat 安装路径和 QQ 号修改下面这行
  start "NapCat-QQ" /D "<NapCat目录>" cmd /c "<NapCat目录>\napcat.bat -q <你的QQ号>"
  echo         等待 12 秒让 QQ 上线...
  timeout /t 12 /nobreak >nul
)

echo.
echo [桥接] 连接 NapCat 并加载模型...
cd /d "%~dp0"
where python >nul 2>&1 && python qq_bridge.py || py qq_bridge.py
pause
