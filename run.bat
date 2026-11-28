@echo off
rem Unprompted - build and run (Windows)
rem   run.bat         compile and start the server (http://localhost:8080, or set PORT)
rem   run.bat test    compile and run the test suite
setlocal
cd /d "%~dp0"

where javac >nul 2>nul
if errorlevel 1 (
  echo javac was not found. Install a JDK ^(version 11 or newer^) and try again.
  exit /b 1
)

rem Compile into a temporary folder first, then copy over out\ (out\ is never deleted,
rem so a running server keeps working and a failed compile keeps the previous build).
set "BUILD=%TEMP%\unprompted-build-%RANDOM%%RANDOM%"
mkdir "%BUILD%"
dir /s /b src\*.java > "%BUILD%\sources.txt"
javac --release 11 -encoding UTF-8 -Xlint:all -d "%BUILD%\classes" @"%BUILD%\sources.txt"
if errorlevel 1 (
  rmdir /s /q "%BUILD%"
  exit /b 1
)
if not exist out mkdir out
xcopy /e /i /y /q "%BUILD%\classes" out >nul
rmdir /s /q "%BUILD%"

if /i "%~1"=="test" (
  if not exist out\test mkdir out\test
  javac --release 11 -encoding UTF-8 -Xlint:all -cp out -d out\test test\TestRunner.java
  if errorlevel 1 exit /b 1
  java -cp "out;out\test" TestRunner
) else (
  java -cp out com.unprompted.App
)
endlocal
