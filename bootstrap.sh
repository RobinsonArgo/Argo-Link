#!/bin/zsh
# One-line install of Argo-Link on a Mac:
#   curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Argo-Link/main/bootstrap.sh | zsh
# Downloads the kit to a temporary folder, runs its installer, then deletes the download.
set -e
REPO="${SVK_REPO:-RobinsonArgo/Argo-Link}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
print "Downloading Argo-Link from github.com/$REPO ..."
curl -fsSL "${SVK_TARBALL:-https://codeload.github.com/$REPO/tar.gz/refs/heads/main}" | tar -xz -C "$TMP"
KIT="$(print -l "$TMP"/*(/) | head -1)"
# The installer asks questions, so read answers from the keyboard, not from this download.
if (exec < /dev/tty) 2>/dev/null; then zsh "$KIT/install.sh" < /dev/tty; else zsh "$KIT/install.sh"; fi
