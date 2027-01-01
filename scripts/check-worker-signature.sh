#!/usr/bin/env bash
set -euo pipefail

docker run --rm --network none --pull never -v "$PWD/scripts/runpod:/work/scripts/runpod:ro" \
  "$1" node --input-type=module -e '
    import {randomBytes} from "node:crypto";
    import {sign} from "./scripts/runpod/sign.ts";
    const key = randomBytes(32);
    const envelope = sign({text:"café"}, key);
    console.log(JSON.stringify({key:key.toString("hex"),envelope}));
  ' | docker run --rm -i --network none --pull never -v "$PWD/worker:/work:ro" "$2" python -c '
import json, sys
from guard import Guard
test = json.load(sys.stdin)
assert Guard(test["key"]).verify(test["envelope"]) == {"text": "café"}
print("Python verified the Node client signature.")
'
