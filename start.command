#!/bin/bash
# Mac: starts the API, the website and the admin panel. Double-click, close the window to stop.
cd "$(dirname "$0")"
[ -f apps/api/.env ] || { echo "Run setup.command first."; read -p "Press Enter to close"; exit 1; }
[ -d node_modules/@zc/web ] || { echo "Installing new packages..."; npm install --no-audit --no-fund; }
npm run api:dev & 
npm run admin:dev &
npm run web:dev &
trap 'kill $(jobs -p) 2>/dev/null' EXIT INT TERM
echo
echo "  Website (customers): http://localhost:5173"
echo "  Admin panel:         http://localhost:5174"
echo "  Login codes (OTP) appear in this window."
sleep 8
open http://localhost:5173
open http://localhost:5174
wait
