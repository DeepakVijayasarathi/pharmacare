#!/bin/sh
set -eu

APP_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BACKUP_DIR="$APP_ROOT/backups"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_FILE="$BACKUP_DIR/pharmacare-$TIMESTAMP.dump"

mkdir -p "$BACKUP_DIR"
docker compose --env-file "$APP_ROOT/.env.production" \
  -f "$APP_ROOT/docker-compose.production.yml" \
  exec -T postgres pg_dump -U pharmacare -d pharmacare -Fc > "$BACKUP_FILE"

find "$BACKUP_DIR" -type f -name 'pharmacare-*.dump' -mtime +30 -delete
chmod 640 "$BACKUP_FILE"
echo "Backup created: $BACKUP_FILE"
