#!/usr/bin/env bash
# Unprompted — build and run (macOS / Linux)
#   ./run.sh         compile and start the server (http://localhost:8080, or set PORT)
#   ./run.sh test    compile and run the test suite
set -e
cd "$(dirname "$0")"

if ! command -v javac >/dev/null 2>&1; then
  echo "javac was not found. Install a JDK (version 17 or newer) and try again." >&2
  exit 1
fi

rm -rf out
mkdir -p out
find src -name '*.java' > out/sources.txt
javac --release 17 -encoding UTF-8 -Xlint:all -d out @out/sources.txt

if [ "${1:-}" = "test" ]; then
  mkdir -p out/test
  javac --release 17 -encoding UTF-8 -Xlint:all -cp out -d out/test test/TestRunner.java
  java -cp "out:out/test" TestRunner
else
  java -cp out com.unprompted.App
fi
