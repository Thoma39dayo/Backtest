@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 and reopen this file. & pause & exit /b 1)
node terminal/start.mjs
if errorlevel 1 pause
