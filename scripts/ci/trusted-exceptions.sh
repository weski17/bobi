#!/bin/sh
# A pull request must not grant itself exceptions from the security checks (security review 2026-12-05, P-4). Outside
# main, the exception files are reset to their state at the point where the branch left main. A change of exception
# files and documentation only keeps its own files, so that an exception can still be added by a reviewed pull request.
#   sh scripts/ci/trusted-exceptions.sh [base-ref]      (default: origin/main; needs the history)
set -eu
if [ "${GITHUB_REF:-}" = "refs/heads/main" ]; then exit 0; fi
base="${1:-origin/main}"
[ -n "$base" ] || base=origin/main
merge_base=$(git merge-base "$base" HEAD)
changed=$(git diff --name-only --no-renames "$merge_base" HEAD)
exceptions='^(\.gitleaks\.toml|\.gitleaksignore|\.trivyignore\.yaml|(.*/)?\.semgrepignore)$'
if ! printf '%s\n' "$changed" | grep -Ev "$exceptions|\.md\$" | grep -q .; then
  echo "only exception files or documentation changed: the exception files of this change apply"
  exit 0
fi
printf '%s\n' "$changed" | grep -E "$exceptions" | while IFS= read -r file; do
  if git cat-file -e "$merge_base:$file" 2>/dev/null; then
    git show "$merge_base:$file" > "$file"
  else
    rm -f "$file"
  fi
  echo "::warning::$file changed together with code: the version from main is used. Change exceptions in a pull request of their own."
done
