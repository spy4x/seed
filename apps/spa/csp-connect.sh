#!/bin/sh
# Writes the parts of the SPA's content security policy that differ per deployment, when the
# container starts: the nginx variables $csp_error_tracker, $csp_bot_check and $csp_umami (below),
# which nginx.conf includes. The policy's connect-src names $csp_error_tracker and $csp_umami.
# $csp_error_tracker holds the origin of SPA_ERROR_REPORT_DSN, where the app posts its error
# reports, or nothing when the variable is unset, and then the page may connect to its own origin
# only. nginx's entrypoint runs it before nginx starts. OUT_FILE is overridden by the tests only.
set -eu

OUT_FILE="${OUT_FILE:-/tmp/csp-connect.conf}"
DSN="${SPA_ERROR_REPORT_DSN:-}"

# The value is never printed: a container log is shipped.
refuse() {
  echo "spa: $1 $2; not writing $OUT_FILE" >&2
  exit 1
}

ORIGIN=''
if [ -n "$DSN" ]; then
  # The origin lands inside a quoted string of nginx configuration, so only a value made of these
  # characters gets that far: none of them can end the string, start a variable or add a line.
  case "$DSN" in
    *[!A-Za-z0-9.:/@_-]*) refuse SPA_ERROR_REPORT_DSN "holds a character a tracker address never has" ;;
  esac
  # scheme://key@host:port/project, with the key and the port optional.
  ORIGIN="$(printf '%s' "$DSN" |
    sed -n -E 's#^(https?)://([^@/]*@)?([A-Za-z0-9.-]+)(:[0-9]+)?(/.*)?$#\1://\3\4#p')"
  [ -n "$ORIGIN" ] || refuse SPA_ERROR_REPORT_DSN "is not an http or https address"
fi

# The bot check (docs/bot-check.md): with a Turnstile site key the page loads Cloudflare's script
# and frames its widget, so $csp_bot_check, in script-src and frame-src, names Cloudflare's origin.
# A blank key is off, as the app reads it.
BOT_CHECK=''
if [ -n "$(printf '%s' "${SPA_TURNSTILE_SITE_KEY:-}" | tr -d '[:space:]')" ]; then
  BOT_CHECK='https://challenges.cloudflare.com'
fi

# The app's events (docs/analytics.md): $csp_umami, in connect-src, names the origin of
# SPA_UMAMI_ORIGIN while SPA_UMAMI_WEBSITE_ID is set too, as the app reads them.
UMAMI=''
UMAMI_ORIGIN="${SPA_UMAMI_ORIGIN:-}"
if [ -n "$UMAMI_ORIGIN" ] && [ -n "${SPA_UMAMI_WEBSITE_ID:-}" ]; then
  case "$UMAMI_ORIGIN" in
    *[!A-Za-z0-9.:/_-]*) refuse SPA_UMAMI_ORIGIN "holds a character an origin never has" ;;
  esac
  # scheme://host:port/path, the port and the path optional, no credentials; only the origin stays,
  # as the website keeps it (MPA_UMAMI_ORIGIN).
  UMAMI="$(printf '%s' "$UMAMI_ORIGIN" |
    sed -n -E 's#^(https?)://([A-Za-z0-9.-]+)(:[0-9]+)?(/.*)?$#\1://\2\3#p')"
  [ -n "$UMAMI" ] || refuse SPA_UMAMI_ORIGIN "is not an http or https origin"
fi

TMP="$OUT_FILE.tmp"
printf 'set $csp_error_tracker "%s";\nset $csp_bot_check "%s";\nset $csp_umami "%s";\n' \
  "$ORIGIN" "$BOT_CHECK" "$UMAMI" > "$TMP"
mv "$TMP" "$OUT_FILE"
echo "spa: wrote $OUT_FILE"
