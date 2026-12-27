#!/bin/bash
# Records a simulated descent of Mundial with the simulator locked.
set -euo pipefail
app_id=io.github.dinisivanetsd.ghostline
here=$(cd "$(dirname "$0")" && pwd)
xcrun simctl install booted "$1"
xcrun simctl privacy booted grant location-always "$app_id"
start=$(head -1 "$here/mundial-route.txt")
xcrun simctl location booted set "$start"
maestro test "$here/open-recorder.yaml"
sleep 5
xcrun simctl io booted screenshot locked-start.png
# 1.1 km at 12 m/s takes about 95 seconds.
xcrun simctl location booted start --speed=12 --interval=1 - < "$here/mundial-route.txt"
sleep 115
xcrun simctl io booted screenshot locked-end.png
maestro test "$here/after-descent.yaml"
