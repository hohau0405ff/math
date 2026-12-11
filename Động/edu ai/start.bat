@echo off
title Gia Su AI - React + EduShare + Admin Server
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo Lan dau khoi chay: dang cai dat thu vien va build giao dien React...
  call npm install
  if errorlevel 1 (
    echo Loi npm install! Hay kiem tra ket noi mang hoac dung Docker: docker compose up --build
    pause
    exit /b 1
  )
  call npm run build
  if errorlevel 1 (
    echo Loi npm run build!
    pause
    exit /b 1
  )
)

echo Dang khoi dong may chu Gia Su AI...
start "" "http://localhost:3000"
node server.js
pause
