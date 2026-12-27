#!/usr/bin/env bash
# The shell-tests job already runs this on a machine with Git and Python.
set -euo pipefail
python3 -I infra/scripts/seed-sync.test.py
