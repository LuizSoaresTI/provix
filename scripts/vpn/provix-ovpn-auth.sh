#!/bin/bash
# Autenticacao OpenVPN Provix — usuario = provider_slug
set -euo pipefail

PASS_FILE="/etc/openvpn/peers/${username}.pass"

if [ ! -f "${PASS_FILE}" ]; then
  exit 1
fi

stored="$(cat "${PASS_FILE}")"
if [ "${stored}" = "${password}" ]; then
  exit 0
fi

exit 1
