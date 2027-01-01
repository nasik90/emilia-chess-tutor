#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -e .env ]; then
  (umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\n' "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" > .env)
fi
docker compose up --build --wait
printf 'http://%s\n' "$(docker compose port app 8080)"
