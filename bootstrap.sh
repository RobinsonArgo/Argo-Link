#!/bin/zsh
# One-line install of the Study Vault Kit on a Mac:
#   curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/study-vault-kit/main/bootstrap.sh | zsh
# Downloads the kit to a temporary folder, runs its installer, then deletes the download.
set -e
REPO="${SVK_REPO:-RobinsonArgo/study-vault-kit}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
print "Downloading the Study Vault Kit from github.com/$REPO ..."
curl -fsSL "${SVK_TARBALL:-https://codeload.github.com/$REPO/tar.gz/refs/heads/main}" | tar -xz -C "$TMP"
KIT="$(print -l "$TMP"/*(/) | head -1)"
# The installer asks questions, so read answers from the keyboard, not from this download.
if (exec < /dev/tty) 2>/dev/null; then zsh "$KIT/install.sh" < /dev/tty; else zsh "$KIT/install.sh"; fi
