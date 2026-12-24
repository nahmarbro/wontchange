#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  echo "Node.js is not on this computer yet. Get it from https://nodejs.org, install it, then open this again."
  read -r; exit 1
fi
node start.mjs
