#!/usr/bin/env bash
set -euo pipefail
image=${1:?Image is required}
revision=${2:?Full revision is required}
digest=${3:?Verified digest is required}
[[ "$image" == ghcr.io/ercenk/videocastsandbox && "$revision" =~ ^[0-9a-f]{40}$ && "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || {
  echo 'Invalid image, full revision or verified digest.' >&2
  exit 1
}
[[ "${GITHUB_EVENT_NAME:-}" == push && "${GITHUB_REF:-}" == refs/heads/main && "${GITHUB_SHA:-}" == "$revision" ]] || {
  echo 'Refusing latest promotion outside the verified main-push job.' >&2
  exit 1
}
actual=$(docker buildx imagetools inspect "$image:sha-$revision" --format '{{.Manifest.Digest}}')
[[ "$actual" == "$digest" ]] || { echo 'Immutable tag does not match the verified digest.' >&2; exit 1; }
# Check the live tip immediately before the serialized registry write, including re-runs.
tip=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq .object.sha)
if [[ "$tip" != "$revision" ]]; then
  printf 'Latest unchanged: verified revision is no longer main'\''s tip.\n' | tee -a "$GITHUB_STEP_SUMMARY"
  exit 0
fi
# A single-source copy must preserve the manifest, not wrap it in a new index.
docker buildx imagetools create --prefer-index=false --tag "$image:latest" "$image@$digest"
printf '\nLatest: `%s:latest` → `%s@%s` (verified main tip; no rebuild or deployment).\n' \
  "$image" "$image" "$digest" >> "$GITHUB_STEP_SUMMARY"
