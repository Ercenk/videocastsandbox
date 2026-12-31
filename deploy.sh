#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'Deployment stopped: %s\n' "$1" >&2
  exit 1
}

# Read the whole function before the fast-forward can replace this script.
deploy() {
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
  [[ $(git branch --show-current) == main ]] || fail 'Check out main first.'
  local origin changes
  origin=$(git remote get-url origin)
  case "${origin,,}" in
    https://github.com/ercenk/videocastsandbox|https://github.com/ercenk/videocastsandbox.git|\
    git@github.com:ercenk/videocastsandbox.git|ssh://git@github.com/ercenk/videocastsandbox.git) ;;
    *) fail 'Expected origin to be Ercenk/videocastsandbox on GitHub.' ;;
  esac
  changes=$(git status --porcelain --untracked-files=no)
  [[ -z $changes ]] || fail 'Resolve staged or modified tracked files first.'
  [[ -f .env ]] && git check-ignore -q .env || fail 'Configure an ignored .env first.'

  git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
  git merge-base --is-ancestor HEAD origin/main || fail 'Local main has commits not on origin/main.'
  git merge --ff-only --no-overwrite-ignore origin/main

  local compose=(docker compose --env-file .env -f compose.yaml)
  "${compose[@]}" config --quiet
  "${compose[@]}" up -d --build --wait --wait-timeout 120
  "${compose[@]}" ps
}

deploy
