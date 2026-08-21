#!/bin/bash
# Restringe portas Docker publicadas via DOCKER-USER (antes do ACCEPT do Docker).
# - Portainer 9443/8000 TCP: IPs do Luiz
# - RADIUS: filtrar por IP INTERNO do container + porta interna (1812/1813/3799)
#   Apos DNAT do Docker, o dport na FORWARD e sempre a porta do container,
#   nao a porta publicada no host (11812 etc).
#   Allow-list: /usr/local/etc/provix-radius-fw.allow (container_name src_ipv4)
# SSH (22) NAO e filtrado aqui (servico do host / UFW).
set -euo pipefail

ALLOW_FILE="${PROVIX_RADIUS_FW_ALLOW:-/usr/local/etc/provix-radius-fw.allow}"
ALLOWED_TCP=(170.233.121.64 170.233.122.142)
TCP_PORTS=(9443 8000)

container_ip() {
  local name="$1"
  docker inspect -f "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}" "$name" 2>/dev/null || true
}

ensure() {
  local table_cmd="$1"
  shift
  if "$table_cmd" -C DOCKER-USER "$@" 2>/dev/null; then
    return 0
  fi
  case "$*" in
    *-j\ DROP*) "$table_cmd" -A DOCKER-USER "$@" ;;
    *)          "$table_cmd" -I DOCKER-USER "$@" ;;
  esac
}

remove_matching() {
  # Remove todas as ocorrencias de uma regra (spec apos DOCKER-USER)
  while iptables -C DOCKER-USER "$@" 2>/dev/null; do
    iptables -D DOCKER-USER "$@"
  done
}

# RADIUS por IP interno do container.
# DROP via -A (fim da cadeia); RETURN via -I (topo). Inverter essa ordem
# (DROP com -I) coloca o DROP acima do RETURN e derruba o NAS autorizado.
apply_radius() {
  local dest="$1"
  local src="$2"
  [ -z "$dest" ] && return 0
  [ -z "$src" ] && return 0
  for port in 1812 1813 3799; do
    ensure iptables -d "$dest" -p udp --dport "$port" -j DROP
    ensure iptables -d "$dest" -p udp --dport "$port" -s "$src" -j RETURN
  done
}

read_allow_entries() {
  [ -f "$ALLOW_FILE" ] || return 0
  # shellcheck disable=SC2162
  while read name src rest; do
    case "$name" in
      ''|\#*) continue ;;
    esac
    [ -z "$src" ] && continue
    printf '%s %s\n' "$name" "$src"
  done < "$ALLOW_FILE"
}

iptables -nL DOCKER-USER >/dev/null 2>&1 || iptables -N DOCKER-USER
ip6tables -nL DOCKER-USER >/dev/null 2>&1 || ip6tables -N DOCKER-USER

# Limpar regras RADIUS legadas (porta de host / sem -d container)
WAN=$(ip -o route show default | awk "{print \$5}" | head -1)
[ -z "$WAN" ] && WAN=ens18
for port in 1812 1813 3799 11812 11813 13799; do
  remove_matching -i "$WAN" -p udp -m udp --dport "$port" -j DROP
  remove_matching -p udp -m udp --dport "$port" -j DROP
done
for src in 170.233.122.142 170.233.122.250; do
  for port in 1812 1813 3799 11812 11813 13799; do
    remove_matching -s "$src" -p udp -m udp --dport "$port" -j RETURN
  done
done

# Limpar regras por dest da allow-list (reaplicar idempotente)
while read -r name src; do
  dest="$(container_ip "$name")"
  [ -z "$dest" ] && continue
  for port in 1812 1813 3799; do
    remove_matching -d "$dest" -p udp --dport "$port" -j DROP
    remove_matching -s "$src" -d "$dest" -p udp --dport "$port" -j RETURN
  done
done < <(read_allow_entries)

# Portainer TCP
for port in "${TCP_PORTS[@]}"; do
  for ip in "${ALLOWED_TCP[@]}"; do
    ensure iptables -p tcp --dport "$port" -s "$ip" -j RETURN
  done
  ensure iptables -p tcp --dport "$port" -j DROP
  ensure ip6tables -p tcp --dport "$port" -j DROP
done

# RADIUS a partir da allow-list (qualquer provedor, sem hardcode)
summary=""
while read -r name src; do
  dest="$(container_ip "$name")"
  apply_radius "$dest" "$src"
  summary="${summary} ${name}=${dest:-ausente}/${src}"
done < <(read_allow_entries)

echo "DOCKER-USER atualizado:${summary:- (allow-list vazia)}"
