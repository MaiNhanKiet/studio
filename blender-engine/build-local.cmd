@echo off
cd /d "%~dp0"
if exist build.exit del build.exit
docker build --progress=plain --platform linux/amd64 -t memora/blender-engine:5.2-r1 . > build.log 2>&1
set "RESULT=%ERRORLEVEL%"
echo %RESULT%>build.exit
exit /b %RESULT%
