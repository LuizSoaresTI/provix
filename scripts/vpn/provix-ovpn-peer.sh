#!/bin/bash
# Provix — gerencia peers OpenVPN (RouterOS 6)
set -euo pipefail

PEERS_DIR=/etc/openvpn/peers
CCD_DIR=/etc/openvpn/ccd
ACTION="${1:-}"
SLUG="${2:-}"
TUNNEL_IP="${3:-}"
PASSWORD="${4:-}"

usage() {
  echo "Uso: $0 add <slug> <tunnel_ip> <password>"
  echo "     $0 remove <slug>"
  exit 1
}

[ -n "${ACTION}" ] && [ -n "${SLUG}" ] || usage

mkdir -p "${PEERS_DIR}" "${CCD_DIR}"
chmod 750 "${PEERS_DIR}"
chgrp nogroup "${PEERS_DIR}" 2>/dev/null || true

case "${ACTION}" in
  add)
    [ -n "${TUNNEL_IP}" ] && [ -n "${PASSWORD}" ] || usage
    printf '%s' "${PASSWORD}" > "${PEERS_DIR}/${SLUG}.pass"
    chgrp nogroup "${PEERS_DIR}/${SLUG}.pass" 2>/dev/null || true
    chmod 640 "${PEERS_DIR}/${SLUG}.pass"
    printf 'ifconfig-push %s 255.255.0.0\n' "${TUNNEL_IP}" > "${CCD_DIR}/${SLUG}"
    chmod 644 "${CCD_DIR}/${SLUG}"
    kill -HUP "$(pgrep -f 'openvpn.*server.conf' | head -1)" 2>/dev/null || true
    ;;
  remove)
    rm -f "${PEERS_DIR}/${SLUG}.pass" "${CCD_DIR}/${SLUG}"
    kill -HUP "$(pgrep -f 'openvpn.*server.conf' | head -1)" 2>/dev/null || true
    ;;
  *)
    usage
    ;;
esac
