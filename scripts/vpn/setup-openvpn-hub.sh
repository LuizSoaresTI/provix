#!/bin/bash
# Provix — OpenVPN hub para Mikrotiks RouterOS 6.x (complementa WireGuard no ROS 7)
set -euo pipefail

OVPN_DIR=/etc/openvpn
PEERS_DIR="${OVPN_DIR}/peers"
CCD_DIR="${OVPN_DIR}/ccd"
EASYRSA_DIR=/etc/openvpn/easy-rsa
PORT=1194

if [ "$(id -u)" -ne 0 ]; then
  echo "Execute como root"
  exit 1
fi

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y openvpn easy-rsa

mkdir -p "${PEERS_DIR}" "${CCD_DIR}"
chmod 700 "${PEERS_DIR}"

if [ ! -d "${EASYRSA_DIR}" ]; then
  make-cadir "${EASYRSA_DIR}"
fi

cd "${EASYRSA_DIR}"
if [ ! -f pki/ca.crt ]; then
  ./easyrsa --batch init-pki
  ./easyrsa --batch build-ca nopass
  ./easyrsa --batch build-server-full server nopass
  ./easyrsa --batch gen-dh
fi

cat > "${OVPN_DIR}/server.conf" <<EOF
port ${PORT}
proto udp
dev tun
ca ${EASYRSA_DIR}/pki/ca.crt
cert ${EASYRSA_DIR}/pki/issued/server.crt
key ${EASYRSA_DIR}/pki/private/server.key
dh ${EASYRSA_DIR}/pki/dh.pem
topology subnet
server 10.51.0.0 255.255.0.0
ifconfig-pool-persist ${OVPN_DIR}/ipp.txt
client-config-dir ${CCD_DIR}
username-as-common-name
verify-client-cert none
auth-user-pass-verify /usr/local/bin/provix-ovpn-auth.sh via-env
script-security 3
keepalive 10 60
persist-key
persist-tun
user nobody
group nogroup
status ${OVPN_DIR}/openvpn-status.log
verb 3
explicit-exit-notify 1
EOF

install -m 755 /var/www/provix/scripts/vpn/provix-ovpn-auth.sh /usr/local/bin/provix-ovpn-auth.sh
install -m 755 /var/www/provix/scripts/vpn/provix-ovpn-peer.sh /usr/local/bin/provix-ovpn-peer.sh

grep -q 'provix-ovpn' /etc/sudoers.d/provix-wg 2>/dev/null || cat >> /etc/sudoers.d/provix-wg <<'SUDO'

root ALL=(ALL) NOPASSWD: /usr/local/bin/provix-ovpn-peer.sh
SUDO

systemctl enable openvpn-server@server 2>/dev/null || systemctl enable openvpn@server
systemctl restart openvpn-server@server 2>/dev/null || systemctl restart openvpn@server

iptables -C INPUT -p udp --dport ${PORT} -j ACCEPT 2>/dev/null || iptables -A INPUT -p udp --dport ${PORT} -j ACCEPT

echo "OpenVPN hub ativo na porta UDP ${PORT}"
