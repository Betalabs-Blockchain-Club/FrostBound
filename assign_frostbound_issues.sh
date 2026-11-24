#!/usr/bin/env bash
set -euo pipefail

# FROSTBOUND: assign the existing 36 GitHub issues to the planned contributors.
# Adds an owner:<username> label and assigns the issue to that GitHub user.
# Existing labels are preserved; this script does not close or modify issue content.

REPO="Betalabs-Blockchain-Club/FrostBound"
DRY_RUN="${DRY_RUN:-true}"   # Set DRY_RUN=false to apply changes.

command -v gh >/dev/null 2>&1 || {
  echo "Error: GitHub CLI (gh) is not installed."
  exit 1
}

gh auth status >/dev/null 2>&1 || {
  echo "Error: authenticate first with: gh auth login"
  exit 1
}

# Issue numbers below correspond to the 36 issues already created.
# Planned split: 9 issues per contributor.
declare -A ASSIGNEE=(
  [1]="NiranjanRSoorej06"
  [2]="NiranjanRSoorej06"
  [3]="ambadi565"
  [4]="ambadi565"
  [5]="ambadi565"
  [6]="ambadi565"
  [7]="ambadi565"
  [8]="ambadi565"
  [9]="KnightFang36"
  [10]="ambadi565"
  [11]="ambadi565"
  [12]="KnightFang36"
  [13]="KnightFang36"
  [14]="KnightFang36"
  [15]="KnightFang36"
  [16]="KnightFang36"
  [17]="moulishvarmajv"
  [18]="moulishvarmajv"
  [19]="ambadi565"
  [20]="moulishvarmajv"
  [21]="moulishvarmajv"
  [22]="moulishvarmajv"
  [23]="moulishvarmajv"
  [24]="moulishvarmajv"
  [25]="moulishvarmajv"
  [26]="moulishvarmajv"
  [27]="KnightFang36"
  [28]="KnightFang36"
  [29]="KnightFang36"
  [30]="NiranjanRSoorej06"
  [31]="NiranjanRSoorej06"
  [32]="NiranjanRSoorej06"
  [33]="NiranjanRSoorej06"
  [34]="NiranjanRSoorej06"
  [35]="NiranjanRSoorej06"
  [36]="NiranjanRSoorej06"
)

declare -A OWNER_COLOR=(
  ["NiranjanRSoorej06"]="1D76DB"
  ["ambadi565"]="0E8A16"
  ["KnightFang36"]="D93F0B"
  ["moulishvarmajv"]="5319E7"
)

echo "Repository: $REPO"
echo "Dry run:    $DRY_RUN"
echo

# Create owner labels if they do not already exist.
for user in NiranjanRSoorej06 ambadi565 KnightFang36 moulishvarmajv; do
  label="owner:$user"
  color="${OWNER_COLOR[$user]}"
  description="Implementation owner: $user"

  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DRY RUN] Ensure label exists: $label"
  else
    gh label create "$label" \
      --repo "$REPO" \
      --color "$color" \
      --description "$description" \
      2>/dev/null || true
  fi
done

echo
for issue in $(seq 1 36); do
  user="${ASSIGNEE[$issue]}"
  label="owner:$user"

  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DRY RUN] Issue #$issue -> @$user + $label"
  else
    gh issue edit "$issue" \
      --repo "$REPO" \
      --add-assignee "$user" \
      --add-label "$label"
    echo "Updated issue #$issue -> @$user"
  fi
done

echo
if [[ "$DRY_RUN" == "true" ]]; then
  echo "Nothing changed. Review the mapping above, then run:"
  echo "  DRY_RUN=false bash assign_frostbound_issues.sh"
else
  echo "Finished assigning all 36 issues."
fi
