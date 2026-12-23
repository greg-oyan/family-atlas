@echo off
cd /d "%~dp0"
start "Family Atlas" http://127.0.0.1:5178
node scripts/serve.mjs
pause
