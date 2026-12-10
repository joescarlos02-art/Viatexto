#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
exec bash "$DIR/iniciar-mac-linux.sh" --apresentacao
