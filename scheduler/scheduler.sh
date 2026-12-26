#!/bin/sh
# Learniee cron scheduler for the Docker host.
# Replaces Vercel Cron: calls the app's /api/cron/* routes on a schedule.
# All times are UTC (same as the old vercel.json). Every route is idempotent.
#
#   resolve-sessions       every 5 min
#   session-reminders      every 5 min
#   demo-reminders         every 5 min
#   payout-reconcile       every 15 min
#   enrollment-change-deadlines every 15 min (48 h date/time change limits)
#   enrollment-auto-lapse  daily 03:00 UTC
#   due-date-reminders     daily 03:30 UTC

set -u

: "${CRON_SECRET:?CRON_SECRET must be set}"
# Both app copies. A job goes to the first healthy one, so a crashed or hung
# copy does not stop the scheduled jobs.
APP_URLS="${APP_URLS:-http://app:3000 http://app2:3000}"

log() { printf '%s [scheduler] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }

# alert <job-name> <message> — sends one event to Sentry, at most once an hour
# per job. Needed because if both app copies are down, the app cannot report it.
# Does nothing when SENTRY_DSN is empty.
alert() {
  [ -n "${SENTRY_DSN:-}" ] || return 0

  stamp="/tmp/cron-alert-$1"
  now_s=$(date -u +%s)
  last=$(cat "$stamp" 2>/dev/null || echo 0)
  [ $((now_s - last)) -ge 3600 ] || return 0

  # DSN format: https://KEY@HOST/PROJECT_ID
  scheme="${SENTRY_DSN%%://*}"
  rest="${SENTRY_DSN#*://}"
  key="${rest%%@*}"
  hostpath="${rest#*@}"
  project="${hostpath##*/}"
  host="${hostpath%/*}"
  id=$(tr -d '-' </proc/sys/kernel/random/uuid)

  if printf '{"event_id":"%s"}\n{"type":"event"}\n{"event_id":"%s","level":"error","platform":"other","logger":"scheduler","environment":"%s","message":"Scheduled job failed: %s","fingerprint":["scheduler","%s"],"extra":{"detail":"%s"}}\n' \
    "$id" "$id" "${SENTRY_ENVIRONMENT:-production}" "$1" "$1" "$2" |
    curl -sSf -o /dev/null --max-time 10 --data-binary @- \
      -H 'Content-Type: application/x-sentry-envelope' \
      "$scheme://$host/api/$project/envelope/?sentry_key=$key&sentry_version=7" 2>/dev/null; then
    echo "$now_s" >"$stamp"
  else
    log "$1: could not send the alert to Sentry"
  fi
}

healthy() {
  curl -sSf -o /dev/null --max-time 5 "$1/api/health" 2>/dev/null
}

# hit <route-name>  — skips if the previous run of the same route is still going.
hit() {
  name="$1"
  lock="/tmp/cron-lock-$name"

  if ! mkdir "$lock" 2>/dev/null; then
    log "$name: previous run still in progress, skipping"
    return 0
  fi

  code="000"
  for url in $APP_URLS; do
    if ! healthy "$url"; then
      log "$name: $url is not healthy, trying the next copy"
      continue
    fi

    rc=0
    code=$(printf 'Authorization: Bearer %s' "$CRON_SECRET" |
      curl -sS -o /dev/null -w '%{http_code}' --max-time 120 -H @- \
        "$url/api/cron/$name" 2>/dev/null) || rc=$?

    # Got an answer: done. Timed out (curl exit 28): the job may still be
    # running on that copy, so do not start it a second time elsewhere.
    [ "${code:-000}" != "000" ] && break
    [ "$rc" -eq 28 ] && break
    log "$name: lost the connection to $url, trying the next copy"
  done

  case "$code" in
    2??)
      log "$name -> $code ($url)"
      rm -f "/tmp/cron-alert-$name"
      ;;
    *)
      log "$name -> FAILED (${code:-000})"
      alert "$name" "HTTP status ${code:-000}"
      ;;
  esac

  rmdir "$lock" 2>/dev/null || true
}

# A crash or restart mid-job leaves its lock folder behind, and that job would
# be skipped forever. Nothing can be running yet, so clear any old locks.
rm -rf /tmp/cron-lock-* 2>/dev/null || true

log "started; targets $APP_URLS"

while true; do
  # Sleep to the start of the next UTC minute.
  now=$(date -u +%s)
  sleep $((60 - now % 60))

  # Minutes since the UTC epoch. e % 1440 = minute of the UTC day.
  e=$(($(date -u +%s) / 60))

  if [ $((e % 5)) -eq 0 ]; then
    hit resolve-sessions &
    hit session-reminders &
    hit demo-reminders &
  fi

  if [ $((e % 15)) -eq 0 ]; then
    hit payout-reconcile &
    hit enrollment-change-deadlines &
  fi

  if [ $((e % 1440)) -eq 180 ]; then
    hit enrollment-auto-lapse &
  fi

  if [ $((e % 1440)) -eq 210 ]; then
    hit due-date-reminders &
  fi
done
