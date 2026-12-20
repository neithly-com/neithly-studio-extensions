#!/bin/sh
# Writes the model of an extension into a folder as the tool would for a new application named
# "demo" on port 3001 of a project "Demo": its tests then run as those of a real application.
# Usage: scripts/instantiate.sh <extension folder> <target folder>
set -eu
model="$1/model"
target="$2"
mkdir -p "$target"
cp -R "$model/." "$target"
find "$target" -type f -exec sed -i \
  -e 's/{{PROJECT_NAME}}/demo/g' \
  -e 's/{{PROJECT_TITLE}}/Demo/g' \
  -e 's/{{APP_NAME}}/demo/g' \
  -e 's/{{APP_PORT}}/3001/g' {} +
