#!/usr/bin/env bash
# Checks what cave-world needs and says how to fix anything missing. Works on Linux and macOS.
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/cave-world" check
