#!/bin/sh
# Decides whether the image workflow may publish and prints "publish=true" or "publish=false" (for $GITHUB_OUTPUT).
# Images are published from main only: pushes, the weekly rebuild and manual runs on main, and version tags whose
# commit is on main (security review 2026-12-05, H-7 and P-2). A tag needs a full clone.
set -eu
event="${GITHUB_EVENT_NAME:?}"
ref="${GITHUB_REF:?}"
publish=false
if [ "$event" != "pull_request" ]; then
  case "$ref" in
    refs/heads/main) publish=true ;;
    refs/tags/v*)
      if git merge-base --is-ancestor "${GITHUB_SHA:?}" origin/main; then
        publish=true
      else
        echo "::error::${ref#refs/tags/} is not on main, nothing is published" >&2
        exit 1
      fi
      ;;
  esac
fi
echo "publish=$publish"
