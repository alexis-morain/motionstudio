#!/bin/bash
# Compile l'utilitaire dans outils/clics/bin/clics (hors git).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p bin
swiftc -O clics.swift -o bin/clics
echo "construit : $(pwd)/bin/clics"
