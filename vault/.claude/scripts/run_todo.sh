#!/bin/zsh
# Refreshes the Argo-Link vault's To Do.md for today. Run by launchd at 7:00
# (com.argolink.todo, set up by the installer). If the Mac was asleep at 7,
# launchd runs it on wake; it also runs at login and skips if today already worked.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export CLAUDE_BACKGROUND_JOB=1  # the opening routine skips these runs
SCRIPTS="${0:A:h}"
VAULT="${SCRIPTS:h:h}"
DAY=$(date +%F)
mkdir -p "$SCRIPTS/logs"
LOG="$SCRIPTS/logs/todo-$DAY.log"
cd "$VAULT" || exit 1
if grep -q "finished with code 0" "$LOG" 2>/dev/null; then
  echo "$(date): already ran today, skipping" >> "$LOG"
  exit 0
fi
echo "$(date): starting" >> "$LOG"
# At 7:00 the Mac can wake before Wi-Fi connects, so wait up to 20 min for the internet.
until curl -s --max-time 5 -o /dev/null https://api.anthropic.com || (( SECONDS > 1200 )); do sleep 15; done
PROMPT="Today is $(date '+%A, %B %-d, %Y') ($DAY).

$(cat "$SCRIPTS/todo-prompt.md")"
# Calendar and Gmail (claude.ai connectors) can take a while to connect after the Mac wakes, and a run
# started too early can't use them (TOOLS_MISSING). Before each try, wait up to 10 min until every connected
# claude.ai Gmail/Calendar connector reports Connected. Connectors that were never set up don't hold it up.
connectors_ready() {
  local out
  out=$(perl -e 'alarm shift; exec @ARGV' 60 claude mcp list 2>/dev/null | grep -E "^claude\.ai (Gmail|Google Calendar):")
  [[ -z "$out" ]] || ! print -r -- "$out" | grep -qv "Connected"
}
wait_for_connectors() {
  local n=0
  until connectors_ready || (( n >= 20 )); do sleep 30; (( n++ )); done
  (( n > 0 )) && echo "$(date): waited $((n * 30))s for Calendar/Gmail to connect$( (( n >= 20 )) && echo ' (gave up; trying anyway)')" >> "$LOG"
  return 0
}
for try in 1 2 3; do
  wait_for_connectors
  LINES=$(wc -l < "$LOG")
  # Stop a hung run after 30 min, so one bad morning can't block the job for days.
  perl -e 'alarm shift; exec @ARGV' 1800 claude -p "$PROMPT" \
    --model claude-sonnet-5-5 \
    --permission-mode acceptEdits \
    --allowedTools "Read" "Edit" "Glob" "Grep" \
      "mcp__claude_ai_Google_Calendar__list_events" \
      "mcp__claude_ai_Gmail__search_threads" "mcp__claude_ai_Gmail__get_thread" \
    >> "$LOG" 2>&1
  CODE=$?
  (( CODE == 142 )) && echo "$(date): claude -p timed out after 30 min" >> "$LOG"
  # claude -p can exit 0 after an API error, so check its output too.
  tail -n +$((LINES + 1)) "$LOG" | grep -q "API Error" && CODE=1
  # An expired login only shows up in the log, so pop up a notification.
  tail -n +$((LINES + 1)) "$LOG" | grep -q "Failed to authenticate" && CODE=1 &&
    osascript -e 'display notification "Claude login expired. Open Claude Code and type /login." with title "Argo-Link: To Do job failed" sound name "Basso"'
  (( CODE == 0 || try == 3 )) && break
  echo "$(date): attempt $try failed, retrying in 5 min" >> "$LOG"
  sleep 300
done
echo "$(date): finished with code $CODE" >> "$LOG"
python3 "$SCRIPTS/vault_index.py" >> "$LOG" 2>&1
exit $CODE  # report the run's real result to launchd
