@echo off
rem Lance la version dev de FranceStudent Code (build GUI non minifie + Electron).
rem Chemin relatif au script : continue de marcher si le projet est deplace.
title FranceStudent Code (dev)
cd /d "%~dp0.."

if not exist node_modules (
  echo Installation des dependances...
  call npm install || goto :erreur
)

call npm run app || goto :erreur
exit /b 0

:erreur
echo.
echo Le lancement a echoue (code %errorlevel%).
pause
exit /b 1
