#!/bin/bash
# Mac one-time setup. Double-click this file (or run: bash setup.command).
cd "$(dirname "$0")"
echo "Checking Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Install the macOS installer from https://nodejs.org/dist/latest-v20.x/ (pick the .pkg), then run this again."
  read -p "Press Enter to close"; exit 1
fi
if ! node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)"; then
  echo "Your Node.js is too old. Install version 20 from https://nodejs.org/dist/latest-v20.x/"
  read -p "Press Enter to close"; exit 1
fi
echo "Installing packages (first time takes a few minutes)..."
npm install --no-audit --no-fund || { echo "npm install failed. Check your internet connection and try again."; read -p "Press Enter to close"; exit 1; }
node scripts/setup.mjs
read -p "Press Enter to close"
