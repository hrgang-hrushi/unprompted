@echo off
rem Unprompted - build and run (Windows)
rem   run.bat         compile and start the server (http://localhost:8080, or set PORT)
rem   run.bat test    compile and run the test suite
setlocal
cd /d "%~dp0"

where javac >nul 2>nul
if errorlevel 1 (
  echo javac was not found. Install a JDK ^(version 17 or newer^) and try again.
  exit /b 1
)

if exist out rmdir /s /q out
mkdir out
dir /s /b src\*.java > out\sources.txt
javac --release 17 -encoding UTF-8 -Xlint:all -d out @out\sources.txt
if errorlevel 1 exit /b 1

if /i "%~1"=="test" (
  mkdir out\test
  javac --release 17 -encoding UTF-8 -Xlint:all -cp out -d out\test test\TestRunner.java
  if errorlevel 1 exit /b 1
  java -cp "out;out\test" TestRunner
) else (
  java -cp out com.unprompted.App
)
endlocal
