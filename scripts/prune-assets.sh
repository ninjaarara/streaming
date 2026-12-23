#!/bin/sh
# Old hashed chunks are kept (emptyOutDir: false) so pages/SW from previous
# deploys can always resolve their lazy imports. Prune assets older than 14 days.
ASSETS=/workspace/streaming/build/client/client/assets
if [ -d "$ASSETS" ]; then
    find "$ASSETS" -type f -mtime +14 -print -delete | wc -l
fi
