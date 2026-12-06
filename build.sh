#!/bin/zsh
# Builds two downloads, one per system, each as a folder and a .zip:
#   dist/Argo-Link for Mac/      (Install Argo-Link.command)
#   dist/Argo-Link for Windows/  (Install Argo-Link.cmd)
# Only the files a student needs: no PLAN.md, no logs, no build files.
set -e
KIT="${0:A:h}"
VER="$(cat "$KIT/VERSION")"
rm -rf "$KIT/dist"
# Argo-Link Web ships built, so a student's computer only downloads its one helper package.
if [[ -d "$KIT/web/node_modules" ]]; then (cd "$KIT/web" && node build.mjs >/dev/null); fi

build() {  # build <Mac|Windows> <files to leave out of the vault...> -- <top-level files>
  local name="Argo-Link for $1"; shift
  local out="$KIT/dist/$name" excludes=()
  while [[ "$1" != "--" ]]; do excludes+=(--exclude "$1"); shift; done; shift
  mkdir -p "$out"
  rsync -a --exclude "logs/*" --exclude ".DS_Store" "${excludes[@]}" "$KIT/vault" "$KIT/docs" "$out/"  # tests/ and PLAN.md stay out
  mkdir -p "$out/vault/.claude/scripts/logs"
  if [[ -d "$KIT/web" ]]; then rsync -a --exclude node_modules --exclude tests --exclude ".DS_Store" "$KIT/web" "$out/"; fi
  for f in "$@" "START HERE.txt" README.md VERSION LICENSE; do cp "$KIT/$f" "$out/"; done
  # The access-code checker and the public key. tools/ (which makes the codes) and any private key stay out.
  mkdir -p "$out/access" && cp "$KIT/access/access_code.py" "$out/access/"
  [[ -f "$KIT/access/public-key.pem" ]] && cp "$KIT/access/public-key.pem" "$out/access/"
  print "Built: $out"
}

build Mac "settings.windows.json" "run_todo.ps1" ".mcp.windows.json" -- install.sh "Install Argo-Link.command" obsidian-plugins.txt obsidian-themes.txt
chmod +x "$KIT/dist/Argo-Link for Mac/install.sh" "$KIT/dist/Argo-Link for Mac/Install Argo-Link.command"
build Windows "run_todo.sh" -- install.ps1 "Install Argo-Link.cmd" obsidian-plugins.txt obsidian-themes.txt
# Windows gets only its own hook settings (uv instead of python3, which Windows lacks) and MCP config (npx through cmd /c).
W="$KIT/dist/Argo-Link for Windows"
mv -f "$W/vault/.claude/settings.windows.json" "$W/vault/.claude/settings.json"
mv -f "$W/vault/.mcp.windows.json" "$W/vault/.mcp.json"
for s in Mac Windows; do (cd "$KIT/dist" && ditto -c -k --sequesterRsrc --keepParent "Argo-Link for $s" "Argo-Link for $s $VER.zip"); done
print "Zips:  $KIT/dist/Argo-Link for Mac $VER.zip and ...for Windows $VER.zip"
print "For a flash drive: copy the folder for that computer's system onto it (or both)."
