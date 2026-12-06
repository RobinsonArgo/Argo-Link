#!/bin/zsh
# Argo-Link's background jobs. Run by launchd (set up by the installer):
#   run_todo.sh            7:00             refreshes To Do.md for today (com.argolink.todo)
#   run_todo.sh research   21:30            researches the student's Improvement Goals (com.argolink.research)
#   run_todo.sh tidy       12:30 and 18:00  saves open Chrome tabs to a note and labels email (com.argolink.tidy)
# Research and tidy do nothing until About Me.md turns them on ($setup asks). If the Mac was asleep,
# launchd runs a job on wake; each also runs at login and skips if it already worked.
# ARGO_NOW=1 runs research or tidy right away, whatever the time.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export ARGO_BACKGROUND_JOB=1  # the opening routine skips these runs
JOB="${1:-todo}"
SCRIPTS="${0:A:h}"
VAULT="${SCRIPTS:h:h}"
DAY=$(date +%F)
mkdir -p "$SCRIPTS/logs"
LOG="$SCRIPTS/logs/$JOB-$DAY.log"
cd "$VAULT" || exit 1
# A feature is on when About Me.md has a line like "- **Nightly research:** on".
feature() { grep -qiE "^- \*\*$1:\*\* *on" "$VAULT/About Me.md" 2>/dev/null; }

EXTRA=""
DONE=""
SEARCH=()
case "$JOB" in
  todo) LIMIT=1800 TRIES=3 ;;
  research)
    feature "Nightly research" || exit 0
    LIMIT=2400 TRIES=3
    SEARCH=(-c 'web_search="live"')  # research needs the web
    # The login run happens at any time of day; research waits for the evening.
    if [[ -z "$ARGO_NOW" ]] && (( 10#$(date +%H) >= 6 && 10#$(date +%H) < 21 )); then exit 0; fi ;;
  tidy)
    feature "Tidy job" || exit 0
    LIMIT=1500 TRIES=2
    SLOT=$( (( 10#$(date +%H) < 15 )) && echo midday || echo evening )
    DONE="$SCRIPTS/logs/tidy-$DAY-$SLOT.done" ;;
  *) echo "Unknown job: $JOB (use todo, research or tidy)" >&2; exit 2 ;;
esac

if [[ -z "$ARGO_NOW" ]] && { [[ -n "$DONE" && -f "$DONE" ]] || { [[ -z "$DONE" ]] && grep -q "finished with code 0" "$LOG" 2>/dev/null; }; }; then
  echo "$(date): already ran, skipping" >> "$LOG"
  exit 0
fi
echo "$(date): starting" >> "$LOG"

if [[ "$JOB" == tidy ]]; then
  # Tabs: list them, then close exact duplicates with plain code (no AI is involved in closing a tab).
  TABS='{"running": false, "tabs": []}' CLOSED='{"closed": []}'
  # SV_NO_TABS=1 leaves Chrome alone (the tests use it).
  if [[ -z "${SV_NO_TABS:-}" ]] && [[ -d "/Applications/Google Chrome.app" || -d "$HOME/Applications/Google Chrome.app" ]]; then
    TABS=$(osascript -l JavaScript "$SCRIPTS/chrome_tabs.js" list 2>>"$LOG" || echo '{"running": false, "tabs": [], "error": "could not read Chrome (System Settings > Privacy & Security > Automation)"}')
    CLOSED=$(osascript -l JavaScript "$SCRIPTS/chrome_tabs.js" close-dupes 2>>"$LOG" || echo '{"closed": []}')
  fi
  EXTRA="Slot: $SLOT ($(date +%H:%M)).

Open tabs (JSON): $TABS

Duplicates already closed (JSON): $CLOSED
"
fi

# The Mac can wake before Wi-Fi connects, so wait up to 20 min for the internet.
until curl -s --max-time 5 -o /dev/null https://chatgpt.com || (( SECONDS > 1200 )); do sleep 15; done
PROMPT="Today is $(date '+%A, %B %-d, %Y') ($DAY).
$EXTRA
$(cat "$SCRIPTS/$JOB-prompt.md")"
for try in {1..$TRIES}; do
  LINES=$(wc -l < "$LOG")
  # Stop a hung run, so one bad run can't block the job for days.
  # workspace-write: it may edit files in the vault and nothing else; it never stops to ask.
  perl -e 'alarm shift; exec @ARGV' $LIMIT codex exec --cd "$VAULT" --skip-git-repo-check \
    --sandbox workspace-write -c approval_policy='"never"' "${SEARCH[@]}" "$PROMPT" < /dev/null >> "$LOG" 2>&1
  CODE=$?
  (( CODE == 142 )) && echo "$(date): codex exec timed out after $((LIMIT / 60)) min" >> "$LOG"
  # An expired login only shows up in the log, so pop up a notification.
  tail -n +$((LINES + 1)) "$LOG" | grep -qiE "not logged in|please (log|sign) in|401 Unauthorized|refresh token" && CODE=1 &&
    osascript -e 'display notification "Codex login expired. Open Terminal and type: codex login" with title "Argo-Link: the '"$JOB"' job failed" sound name "Basso"'
  (( CODE == 0 || try == TRIES )) && break
  echo "$(date): attempt $try failed, retrying in 5 min" >> "$LOG"
  sleep 300
done
[[ -n "$DONE" ]] && (( CODE == 0 )) && touch "$DONE"
echo "$(date): finished with code $CODE" >> "$LOG"
python3 "$SCRIPTS/vault_index.py" >> "$LOG" 2>&1
exit $CODE  # report the run's real result to launchd
