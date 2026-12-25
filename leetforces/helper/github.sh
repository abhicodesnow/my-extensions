#!/bin/sh
# Makes a private GitHub repo for your accepted solutions, with a copy in ~/Documents/codeforces-solutions. Safe to run again.
set -e
helper="$(cd "$(dirname "$0")" && pwd)"
name=codeforces-solutions; dir="$HOME/Documents/$name"
[ -d "$dir/.git" ] && { echo "Already set up: $dir"; exit; }
[ -e "$dir" ] && { echo "$dir already exists and isn't a repo. Move it away first."; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Sign in to GitHub first: gh auth login"; exit 1; }
gh repo view "$name" >/dev/null 2>&1 || gh repo create "$name" --private --description "My accepted Codeforces solutions"
gh repo clone "$name" "$dir" -- -q; cd "$dir"
# GitHub's no-reply address: your real email isn't in the commits, and they still count as yours
git config user.name "$(gh api user --jq .login)"; git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
git rev-parse -q --verify HEAD >/dev/null || { git checkout -q -B main; python3 -B -c "import sys; sys.path.insert(0, sys.argv[1]); import save, pathlib; save.readme(pathlib.Path('.'), {})" "$helper"; git add README.md; git commit -q -m "Start"; git push -q -u origin main; }
echo "Ready: $(gh repo view "$name" --json url,visibility --jq '.url + " (" + .visibility + ")"')"
