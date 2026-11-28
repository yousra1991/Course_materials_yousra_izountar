#!/bin/sh
# Rebuilds javac8.jar: the Java 8 compiler (javac, taken from OpenJDK 8's tools.jar,
# GPLv2 with the Classpath Exception) plus ExamRunner, compiled for Java 8.
#
#   ./build-jar.sh /path/to/jdk8
#
# Only needed if you change src/ExamRunner.java. The jar in this folder is ready to use.
set -e
JDK=${1:?give the folder of a JDK 8, e.g. /usr/lib/jvm/java-8-openjdk-amd64}
HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cd "$TMP"
unzip -q "$JDK/lib/tools.jar" 'com/sun/tools/javac/*' 'com/sun/source/*' 'com/sun/tools/doclint/*'
"$JDK/bin/javac" -source 8 -target 8 -cp "$JDK/lib/tools.jar" -d . "$HERE/src/ExamRunner.java"
printf 'Manifest-Version: 1.0\nMain-Class: ExamRunner\n' > manifest.txt
rm -f "$HERE/javac8.jar"
"$JDK/bin/jar" cfm "$HERE/javac8.jar" manifest.txt com ExamRunner*.class
echo "javac8.jar rebuilt: $(du -h "$HERE/javac8.jar" | cut -f1)"
