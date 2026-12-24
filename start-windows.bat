@echo off
title Autonomous AI Team - Virtual Software Dev Office
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Please install Node.js 20+ from https://nodejs.org/
  pause
  exit /b 1
)

echo Starting Autonomous AI Team Virtual Office on http://localhost:3001 ...
start "" http://localhost:3001
node server/index.js
pause
