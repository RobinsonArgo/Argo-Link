#!/bin/zsh
# Argo-Link's background jobs. Run by launchd (set up by the installer):
#   run_todo.sh            7:00             refreshes To Do.md for today (com.argolink.todo)
#   run_todo.sh research   21:30            researches the student's Improvement Goals (com.argolink.research)
#   run_todo.sh tidy       12:30 and 18:00  saves open Chrome tabs to a note and labels email (com.argolink.tidy)
# Research and tidy do nothing until About Me.md turns them on (/setup asks). If the Mac was asleep,
# launchd runs a job on wake; each also runs at login and skips if it already worked.
# ARGO_NOW=1 runs research or tidy right away, whatever the time.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export CLAUDE_BACKGROUND_JOB=1  # the opening routine skips these runs
JOB="${1:-todo}"
SCRIPTS="${0:A:h}"
VAULT="${SCRIPTS:h:h}"
DAY=$(date +%F)
mkdir -p "$SCRIPTS/logs"
LOG="$SCRIPTS/logs/$JOB-$DAY.log"
cd "$VAULT" || exit 1
# A feature is on when About Me.md has a line like "- **Nightly research:** on".
feature() { grep -qiE "^- \*\*$1:\*\* *on" "$VAULT/About Me.md" 2>/dev/null; }

TOOLS=(Read Edit Write Glob Grep)
EXTRA=""
DONE=""
case "$JOB" in
  todo)
    LIMIT=1800 TRIES=3
    TOOLS+=(mcp__claude_ai_Google_Calendar__list_events mcp__claude_ai_Gmail__search_threads mcp__claude_ai_Gmail__get_thread)
    # Study blocks are the only thing this job may add to a calendar, and only if the student asked for them.
    feature "Study blocks on my calendar" && TOOLS+=(mcp__claude_ai_Google_Calendar__create_event) ;;
  research)
    feature "Nightly research" || exit 0
    LIMIT=2400 TRIES=3
    TOOLS+=(WebSearch WebFetch)
    # The login run happens at any time of day; research waits for the evening.
    if [[ -z "$ARGO_NOW" ]] && (( 10#$(date +%H) >= 6 && 10#$(date +%H) < 21 )); then exit 0; fi ;;
  tidy)
    feature "Tidy job" || exit 0
    LIMIT=1500 TRIES=2
    TOOLS+=(mcp__claude_ai_Gmail__list_labels mcp__claude_ai_Gmail__create_label mcp__claude_ai_Gmail__search_threads
            mcp__claude_ai_Gmail__get_thread mcp__claude_ai_Gmail__label_thread mcp__claude_ai_Gmail__unlabel_thread)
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
until curl -s --max-time 5 -o /dev/null https://api.anthropic.com || (( SECONDS > 1200 )); do sleep 15; done
PROMPT="Today is $(date '+%A, %B %-d, %Y') ($DAY).
$EXTRA
$(cat "$SCRIPTS/$JOB-prompt.md")"
# Calendar and Gmail (claude.ai connectors) can take a while to connect after the Mac wakes, and a run
# started too early can't use them. Before each try, wait up to 10 min until every connected
# claude.ai Gmail/Calendar connector reports Connected. Connectors that were never set up don't hold it up.
connectors_ready() {
  local out
  out=$(perl -e 'alarm shift; exec @ARGV' 60 claude mcp list 2>/dev/null | grep -E "^claude\.ai (Gmail|Google Calendar):")
  [[ -z "$out" ]] || ! print -r -- "$out" | grep -qv "Connected"
}
wait_for_connectors() {
  [[ "$JOB" == research ]] && return 0  # research uses the web, not the connectors
  local n=0
  until connectors_ready || (( n >= 20 )); do sleep 30; (( n++ )); done
  (( n > 0 )) && echo "$(date): waited $((n * 30))s for Calendar/Gmail to connect$( (( n >= 20 )) && echo ' (gave up; trying anyway)')" >> "$LOG"
  return 0
}
for try in {1..$TRIES}; do
  wait_for_connectors
  LINES=$(wc -l < "$LOG")
  # Stop a hung run, so one bad run can't block the job for days.
  perl -e 'alarm shift; exec @ARGV' $LIMIT claude -p "$PROMPT" \
    --model claude-sonnet-5-5 \
    --permission-mode acceptEdits \
    --allowedTools "${TOOLS[@]}" \
    >> "$LOG" 2>&1
  CODE=$?
  (( CODE == 142 )) && echo "$(date): claude -p timed out after $((LIMIT / 60)) min" >> "$LOG"
  # claude -p can exit 0 after an API error, so check its output too.
  tail -n +$((LINES + 1)) "$LOG" | grep -q "API Error" && CODE=1
  # An expired login only shows up in the log, so pop up a notification.
  tail -n +$((LINES + 1)) "$LOG" | grep -q "Failed to authenticate" && CODE=1 &&
    osascript -e 'display notification "Claude login expired. Open Claude Code and type /login." with title "Argo-Link: the '"$JOB"' job failed" sound name "Basso"'
  (( CODE == 0 || try == TRIES )) && break
  echo "$(date): attempt $try failed, retrying in 5 min" >> "$LOG"
  sleep 300
done
[[ -n "$DONE" ]] && (( CODE == 0 )) && touch "$DONE"
echo "$(date): finished with code $CODE" >> "$LOG"
python3 "$SCRIPTS/vault_index.py" >> "$LOG" 2>&1
exit $CODE  # report the run's real result to launchd
