#!/bin/sh
# Writes the parts of the SPA's content security policy that differ per deployment, when the
# container starts: the nginx variables $csp_error_tracker and $csp_bot_check (below), which
# nginx.conf includes. The policy's connect-src names $csp_error_tracker. It holds the origin of SPA_ERROR_REPORT_DSN, where the app posts its error
# reports, or nothing when the variable is unset, and then the page may connect to its own origin
# only. nginx's entrypoint runs it before nginx starts. OUT_FILE is overridden by the tests only.
set -eu

OUT_FILE="${OUT_FILE:-/tmp/csp-connect.conf}"
DSN="${SPA_ERROR_REPORT_DSN:-}"

# The value is never printed: a container log is shipped.
refuse() {
  echo "spa: SPA_ERROR_REPORT_DSN $1; not writing $OUT_FILE" >&2
  exit 1
}

ORIGIN=''
if [ -n "$DSN" ]; then
  # The origin lands inside a quoted string of nginx configuration, so only a value made of these
  # characters gets that far: none of them can end the string, start a variable or add a line.
  case "$DSN" in
    *[!A-Za-z0-9.:/@_-]*) refuse "holds a character a tracker address never has" ;;
  esac
  # scheme://key@host:port/project, with the key and the port optional.
  ORIGIN="$(printf '%s' "$DSN" |
    sed -n -E 's#^(https?)://([^@/]*@)?([A-Za-z0-9.-]+)(:[0-9]+)?(/.*)?$#\1://\3\4#p')"
  [ -n "$ORIGIN" ] || refuse "is not an http or https address"
fi

# The bot check (docs/bot-check.md): with a Turnstile site key the page loads Cloudflare's script
# and frames its widget, so $csp_bot_check, in script-src and frame-src, names Cloudflare's origin.
# A blank key is off, as the app reads it.
BOT_CHECK=''
if [ -n "$(printf '%s' "${SPA_TURNSTILE_SITE_KEY:-}" | tr -d '[:space:]')" ]; then
  BOT_CHECK='https://challenges.cloudflare.com'
fi

TMP="$OUT_FILE.tmp"
printf 'set $csp_error_tracker "%s";\nset $csp_bot_check "%s";\n' "$ORIGIN" "$BOT_CHECK" > "$TMP"
mv "$TMP" "$OUT_FILE"
echo "spa: wrote $OUT_FILE"
