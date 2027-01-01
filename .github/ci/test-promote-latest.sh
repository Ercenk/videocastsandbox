#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
fixture=$(mktemp -d)
trap 'rm -r "$fixture"' EXIT
mkdir "$fixture/bin"
cat > "$fixture/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
[[ "${GH_FAIL:-0}" != 1 ]] || exit 1
printf '%s\n' "$MAIN_TIP"
MOCK
cat > "$fixture/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
if [[ "$*" == *"imagetools inspect"* ]]; then
  printf '%s\n' "${TAG_DIGEST:-$DIGEST}"
elif [[ "$*" == *"imagetools create"* ]]; then
  [[ "$*" == *"--prefer-index=false"* ]]
  [[ "$*" == *"$IMAGE@$DIGEST"* ]]
  [[ "${PUSH_FAIL:-0}" != 1 ]] || exit 1
  printf '%s\n' "$*" >> "$PROMOTIONS"
else
  echo "Unexpected Docker operation: $*" >&2
  exit 1
fi
MOCK
chmod +x "$fixture/bin/gh" "$fixture/bin/docker"
export PATH="$fixture/bin:$PATH"
export IMAGE=ghcr.io/ercenk/videocastsandbox
export GITHUB_SHA=1111111111111111111111111111111111111111
export DIGEST=sha256:2222222222222222222222222222222222222222222222222222222222222222
export GITHUB_REPOSITORY=Ercenk/videocastsandbox GITHUB_REF=refs/heads/main GITHUB_EVENT_NAME=push
export GITHUB_STEP_SUMMARY="$fixture/summary" PROMOTIONS="$fixture/promotions"
export MAIN_TIP="$GITHUB_SHA"
run() { bash "$root/.github/ci/promote-latest.sh" "$IMAGE" "$GITHUB_SHA" "$DIGEST"; }
run
[[ $(wc -l < "$PROMOTIONS") == 1 ]]
grep -q -- "--tag $IMAGE:latest $IMAGE@$DIGEST" "$PROMOTIONS"
MAIN_TIP=3333333333333333333333333333333333333333 run
[[ $(wc -l < "$PROMOTIONS") == 1 ]]
if GH_FAIL=1 run; then echo 'Failed tip lookup must not promote' >&2; exit 1; fi
if TAG_DIGEST=sha256:4444444444444444444444444444444444444444444444444444444444444444 run; then
  echo 'Wrong immutable digest must not promote' >&2; exit 1
fi
if GITHUB_EVENT_NAME=pull_request run; then echo 'Pull requests must not promote' >&2; exit 1; fi
if PUSH_FAIL=1 run; then echo 'Failed registry write must fail the job' >&2; exit 1; fi
[[ $(wc -l < "$PROMOTIONS") == 1 ]]
printf 'Latest promotion: verified digest copied, stale/failed/untrusted requests never promote.\n'
