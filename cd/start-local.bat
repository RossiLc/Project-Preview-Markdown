@echo off
setlocal
chcp 65001 >nul

for %%I in ("%~dp0..") do set "ROOT_DIR=%%~fI"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js ^(^>= 16.0.0^).
  endlocal & exit /b 1
)

if not exist "%ROOT_DIR%\backend\node_modules" (
  echo [INFO] Installing backend dependencies...
  call npm --prefix "%ROOT_DIR%\backend" install
  if errorlevel 1 goto :fail
)

if not exist "%ROOT_DIR%\backend\public\index.html" (
  echo [INFO] Building frontend assets...
  if not exist "%ROOT_DIR%\frontend\node_modules" (
    call npm --prefix "%ROOT_DIR%\frontend" install
    if errorlevel 1 goto :fail
  )
  call npm --prefix "%ROOT_DIR%\frontend" run build
  if errorlevel 1 goto :fail
)

node "%ROOT_DIR%\bin\md-preview.js" %*
set "EXIT_CODE=%ERRORLEVEL%"
endlocal & exit /b %EXIT_CODE%

:fail
set "EXIT_CODE=%ERRORLEVEL%"
endlocal & exit /b %EXIT_CODE%
