@echo off
cd /d "%~dp0"
if exist push.exit del push.exit
docker tag memora/blender-engine:5.2-r1 kietmn/memora-blender-engine:5.2-r1 > push.log 2>&1
if errorlevel 1 (echo 1>push.exit & exit /b 1)
docker push kietmn/memora-blender-engine:5.2-r1 >> push.log 2>&1
set "RESULT=%ERRORLEVEL%"
echo %RESULT%>push.exit
exit /b %RESULT%
