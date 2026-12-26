@echo off
setlocal
cd /d "%~dp0"
if not defined STUDIO_PORT set "STUDIO_PORT=3004"
docker image load --input fusion-studio-linux-amd64.tar.gz
if errorlevel 1 goto fail
docker compose up -d --wait --wait-timeout 90
if errorlevel 1 goto fail
echo Fusion Agent Studio DEV: http://127.0.0.1:%STUDIO_PORT%/
pause
exit /b 0
:fail
echo Check Docker Desktop, Linux containers, the image file and port %STUDIO_PORT%.
pause
exit /b 1
