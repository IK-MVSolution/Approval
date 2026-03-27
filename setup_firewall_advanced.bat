@echo off
title 🔥 NHK Dev Firewall Setup (Advanced)
color 0b

echo ==========================================
echo     🔥 Setting up Advanced Firewall Rules
echo ==========================================
echo.

:: ตรวจสอบสิทธิ์ Administrator
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ❌ ต้องรันด้วยสิทธิ์ Administrator!
    echo.
    echo กรุณาคลิกขวาที่ไฟล์นี้แล้วเลือก "Run as administrator"
    pause
    exit /b 1
)

echo [1/4] Opening Port 5000 (Backend)...
netsh advfirewall firewall delete rule name="NHK Dev Backend (5000)" >nul 2>&1
netsh advfirewall firewall add rule name="NHK Dev Backend (5000)" dir=in action=allow protocol=TCP localport=5000 profile=any
if %errorLevel% equ 0 echo ✅ Port 5000 opened

echo [2/4] Opening Port 5173 (Frontend)...
netsh advfirewall firewall delete rule name="NHK Dev Frontend (5173)" >nul 2>&1
netsh advfirewall firewall add rule name="NHK Dev Frontend (5173)" dir=in action=allow protocol=TCP localport=5173 profile=any
if %errorLevel% equ 0 echo ✅ Port 5173 opened

echo [3/4] Allowing Python (Backend App)...
netsh advfirewall firewall delete rule name="NHK Dev Python App" >nul 2>&1
netsh advfirewall firewall add rule name="NHK Dev Python App" dir=in action=allow program="C:\NHK Aproval Project\.venv\Scripts\python.exe" enable=yes profile=any
if %errorLevel% equ 0 echo ✅ Python allowed

echo [4/4] Allowing Node.js (Frontend App)...
:: Note: Path to node might vary, adding generic rule for port is usually enough but this helps
netsh advfirewall firewall add rule name="NHK Dev Node App" dir=in action=allow protocol=TCP localport=5173 profile=any
if %errorLevel% equ 0 echo ✅ Node.js allowed

echo.
echo ==========================================
echo ✅ Setup Completed!
echo ==========================================
echo.
echo กรุณาลองเข้าผ่านมือถืออีกครั้งครับ
pause
