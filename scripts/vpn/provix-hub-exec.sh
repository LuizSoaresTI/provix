#!/bin/bash
# So aceita os scripts do hub. Usado como command= da chave do backend.
set -euo pipefail

cmd="${SSH_ORIGINAL_COMMAND:-}"
if [ -z "${cmd}" ]; then
  echo "comando ausente" >&2
  exit 1
fi

unset SSH_ORIGINAL_COMMAND
# shellcheck disable=SC2086
set -- ${cmd}

case "${1:-}" in
  /usr/local/bin/provix-wg-peer.sh|/usr/local/bin/provix-ovpn-peer.sh)
    exec "$@"
    ;;
  *)
    echo "comando nao permitido" >&2
    exit 1
    ;;
esac
