@echo off
title Hand Board (secours)
rem Lanceur de secours, si HandBoard.exe est bloque par Windows ou l antivirus.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\serve.ps1"
if errorlevel 1 pause
