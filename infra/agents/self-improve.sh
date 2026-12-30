#!/bin/sh
# Runs the daily review's agent with its limits (docs/self-improving.md, "What the agent may do").
# Usage: sh infra/agents/self-improve.sh <bundle folder, from the repository root> [--dry-run]
#
# The agent has no shell. Every limit is an exact list of what exists, never a list of what is
# refused: `--tools` names Claude Code's own tools, `--strict-mcp-config` keeps every other tool
# server out, and `dontAsk` refuses what `--allowedTools` leaves out. `--restricted` holds the file
# tools to this checkout, links that lead out of it included, and ignores the settings files of the
# user and the project. A Claude Code that does not know one of these options refuses to start.
set -eu
cd "$(dirname "$0")/../.."

case $#:${2-} in
  1:) act=,mcp__review__create_issue,mcp__review__comment,mcp__review__notify prompt= ;;
  2:--dry-run) act= prompt="Dry run. " ;;
  *) echo "Usage: sh infra/agents/self-improve.sh <bundle folder> [--dry-run]" >&2 && exit 2 ;;
esac
if [ ! -f "$1/signals.md" ]; then
  echo "$1 holds no signals.md: run deno task signals --out $1 first." >&2
  exit 1
fi

# Started once without input, so a missing setting stops the run here and not as an agent that
# cannot reach GitHub, and so the agent's own start finds every module downloaded.
deno task --quiet signals:tools </dev/null

exec claude -p "${prompt}The bundle is in $1. $(cat infra/agents/self-improve.md)" \
  --restricted --strict-mcp-config --permission-mode dontAsk \
  --tools "Read,Grep,Glob" \
  --mcp-config '{"mcpServers":{"review":{"command":"deno","args":["task","--quiet","signals:tools"]}}}' \
  --allowedTools "Read(./**),Grep(./**),Glob(./**),mcp__review__issues,mcp__review__issue,mcp__review__pulls$act" \
  --disallowedTools "Read(**/.env),Read(**/.env.*),Read(**/.age/**),Read(**/vapid.json*),Read(**/.git/**)"
