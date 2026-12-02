@echo off
chcp 65001 >nul
title He Thong Ban Hang Dien May Viet - Do An CNPM
cd /d "%~dp0"
echo =====================================================================
echo   KHOI DONG DO AN CONG NGHE PHAN MEM - DIEN MAY VIET
echo   1. Backend Server + CSDL SQLite 15 Bang (Port 3000)
echo   2. Ung Dung Khach Hang Native WPF (DienMayVietApp.exe)
echo   3. Trang Quan Tri Web Admin (http://localhost:3000/admin.html)
echo =====================================================================
node launch-system.js all
