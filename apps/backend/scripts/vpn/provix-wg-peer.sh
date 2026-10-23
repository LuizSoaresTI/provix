#!/bin/bash
# Registra e remove peers do hub WireGuard das MikroTiks.
# Interface padrao: wg-mikrotik no host (nao dentro do pod).
# Com authorized_keys command= este script, os argumentos vem em SSH_ORIGINAL_COMMAND.
set -euo pipefail

IFACE="${WG_INTERFACE:-wg-mikrotik}"
CONF="/etc/wireguard/${IFACE}.conf"

if [[ -n "${SSH_ORIGINAL_COMMAND:-}" ]]; then
  # shellcheck disable=SC2086
  set -- ${SSH_ORIGINAL_COMMAND}
  if [[ "${1:-}" == */* ]]; then
    shift
  fi
fi

ACTION="${1:-}"
PUB="${2:-}"
IP="${3:-}"

die() {
  echo "$1" >&2
  exit 1
}

valid_key() {
  [[ "$1" =~ ^[A-Za-z0-9+/]{43}=$ ]]
}

valid_ip() {
  [[ "$1" =~ ^10\.(50|51)\.[0-9]{1,3}\.[0-9]{1,3}$ ]] || return 1
  local o3 o4
  o3="${1#*.*.}"
  o3="${o3%%.*}"
  o4="${1##*.}"
  [[ "$o3" -le 255 && "$o4" -le 255 ]]
}

rewrite_conf() {
  local mode="$1"
  local key="$2"
  local ip="${3:-}"
  python3 - "$CONF" "$mode" "$key" "$ip" <<'PY'
import sys
path, mode, key, ip = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
with open(path, "r", encoding="utf-8") as fh:
    lines = fh.read().splitlines(keepends=True)
out = []
i = 0
while i < len(lines):
    if lines[i].strip() == "[Peer]":
        block = [lines[i]]
        i += 1
        while i < len(lines) and not lines[i].startswith("["):
            block.append(lines[i])
            i += 1
        pub = ""
        for line in block:
            if line.startswith("PublicKey = "):
                pub = line.split("=", 1)[1].strip()
        if pub == key:
            continue
        out.extend(block)
        continue
    out.append(lines[i])
    i += 1
if mode == "add":
    if out and not out[-1].endswith("\n"):
        out[-1] += "\n"
    if out and out[-1].strip() != "":
        out.append("\n")
    out.append("[Peer]\n")
    out.append(f"PublicKey = {key}\n")
    out.append(f"AllowedIPs = {ip}/32\n")
with open(path, "w", encoding="utf-8") as fh:
    fh.write("".join(out))
PY
}

case "$ACTION" in
  add)
    valid_key "$PUB" || die "chave publica invalida"
    valid_ip "$IP" || die "IP de tunel invalido"
    [[ -f "$CONF" ]] || die "config ausente: $CONF"
    wg set "$IFACE" peer "$PUB" allowed-ips "${IP}/32"
    rewrite_conf add "$PUB" "$IP"
    ;;
  remove)
    valid_key "$PUB" || die "chave publica invalida"
    wg set "$IFACE" peer "$PUB" remove || true
    if [[ -f "$CONF" ]]; then
      rewrite_conf remove "$PUB"
    fi
    ;;
  dump)
    wg show "$IFACE" dump
    ;;
  *)
    die "uso: add|remove|dump"
    ;;
esac
