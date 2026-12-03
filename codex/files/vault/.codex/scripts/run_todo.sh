#!/bin/zsh
# Refreshes the Argo-Link vault's To Do.md for today. Run by launchd at 7:00
# (com.argolink.todo, set up by the installer). If the Mac was asleep at 7,
# launchd runs it on wake; it also runs at login and skips if today already worked.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export ARGO_BACKGROUND_JOB=1  # the opening routine skips these runs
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
until curl -s --max-time 5 -o /dev/null https://chatgpt.com || (( SECONDS > 1200 )); do sleep 15; done
PROMPT="Today is $(date '+%A, %B %-d, %Y') ($DAY).

$(cat "$SCRIPTS/todo-prompt.md")"
for try in 1 2 3; do
  LINES=$(wc -l < "$LOG")
  # Stop a hung run after 30 min, so one bad morning can't block the job for days.
  # workspace-write: it may edit files in the vault and nothing else; it never stops to ask.
  perl -e 'alarm shift; exec @ARGV' 1800 codex exec --cd "$VAULT" --skip-git-repo-check \
    --sandbox workspace-write -c approval_policy='"never"' "$PROMPT" < /dev/null >> "$LOG" 2>&1
  CODE=$?
  (( CODE == 142 )) && echo "$(date): codex exec timed out after 30 min" >> "$LOG"
  # An expired login only shows up in the log, so pop up a notification.
  tail -n +$((LINES + 1)) "$LOG" | grep -qiE "not logged in|please (log|sign) in|401 Unauthorized|refresh token" && CODE=1 &&
    osascript -e 'display notification "Codex login expired. Open Terminal and type: codex login" with title "Argo-Link: To Do job failed" sound name "Basso"'
  (( CODE == 0 || try == 3 )) && break
  echo "$(date): attempt $try failed, retrying in 5 min" >> "$LOG"
  sleep 300
done
echo "$(date): finished with code $CODE" >> "$LOG"
python3 "$SCRIPTS/vault_index.py" >> "$LOG" 2>&1
exit $CODE  # report the run's real result to launchd
