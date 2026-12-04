#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
profile=${1:-}
case "$profile" in
    preview)
        method=BuildWebPreview
        flags=(--setenv=EMCC_CFLAGS=-O0)
        ;;
    release)
        method=BuildWeb
        flags=(--property=UnsetEnvironment=EMCC_CFLAGS)
        ;;
    *)
        echo 'Usage: bash scripts/unity-web-build.sh preview|release' >&2
        exit 2
        ;;
esac

editor=${UNITY_EDITOR:?Set UNITY_EDITOR to the absolute path to the Unity executable.}
if [[ $editor != /* || ! -x $editor ]]; then
    echo 'UNITY_EDITOR must point to an executable absolute path.' >&2
    exit 2
fi

available=$(df -Pk -- . | awk 'NR == 2 { print $4 }')
if [[ ! $available =~ ^[0-9]+$ ]] || (( available < 1048576 )); then
    echo 'The WebGL build needs at least 1 GiB of free space on the project filesystem.' >&2
    exit 1
fi
if pgrep -u "$(id -u)" -x Unity >/dev/null; then
    echo 'Finish the Unity process already running for this account first.' >&2
    exit 1
fi

systemd-run --user --unit=frocache-unity-web --collect \
    --property="WorkingDirectory=$PWD" \
    --property=CPUQuota=200% --property=MemoryHigh=2200M --property=MemoryMax=2700M \
    --property=MemorySwapMax=384M --property=RuntimeMaxSec=8min \
    --property=KillMode=control-group --property=TimeoutStopSec=15s \
    "${flags[@]}" --setenv=BEE_BUILD_THREADS=2 --setenv=DOTNET_PROCESSOR_COUNT=2 \
    /usr/bin/bash -c '
        "$1" -batchmode -nographics -quit -job-worker-count 2 \
            -projectPath "$PWD/unity" -buildTarget WebGL \
            -executeMethod "FroCache.ComparisonBuild.$2" -logFile - &
        player=$!
        while kill -0 "$player" 2>/dev/null; do
            available=$(df -Pk -- . | awk "NR == 2 { print \$4 }")
            if [[ ! $available =~ ^[0-9]+$ ]] || (( available < 262144 )); then
                echo "Stopping the WebGL build to protect remaining disk space." >&2
                exit 1
            fi
            sleep 3
        done
        wait "$player"
    ' frocache-web "$editor" "$method"
