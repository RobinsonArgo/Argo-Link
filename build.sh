#!/bin/zsh
# Builds dist/Study Vault Kit/ (and a .zip) to copy onto a flash drive or send.
# Only the files a student needs: no PLAN.md, no logs, no build files.
set -e
KIT="${0:A:h}"
OUT="$KIT/dist/Study Vault Kit"
rm -rf "$KIT/dist"
mkdir -p "$OUT"
rsync -a --exclude "logs/*" --exclude ".DS_Store" "$KIT/vault" "$KIT/docs" "$OUT/"  # tests/ and PLAN.md stay out
mkdir -p "$OUT/vault/.claude/scripts/logs"
cp "$KIT/install.sh" "$KIT/Install Study Vault.command" "$KIT/README.md" "$KIT/VERSION" "$OUT/"
chmod +x "$OUT/install.sh" "$OUT/Install Study Vault.command"
(cd "$KIT/dist" && ditto -c -k --sequesterRsrc --keepParent "Study Vault Kit" "Study Vault Kit $(cat "$KIT/VERSION").zip")
print "Built: $OUT"
print "Zip:   $KIT/dist/Study Vault Kit $(cat "$KIT/VERSION").zip"
print "For a flash drive: copy the 'Study Vault Kit' folder onto it."
