import logging
import os
import re
import socket
import time
from typing import Any

from flask import Flask, jsonify, request

app = Flask(__name__)
logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
logger = logging.getLogger(__name__)

PORT = int(os.environ.get('OLT_SERVICE_PORT', '5000'))

FIBER_CONFIRM_ERROR = (
    'Confirmacao de desconexao fisica da fibra e obrigatoria antes de remover uma '
    'ONU na Parks. Risco de dano a porta PON por sinal optico desordenado de ONU '
    'ainda conectada.'
)


class TelnetError(Exception):
    pass


class TelnetSession:
    """Cliente Telnet minimo via socket (compativel Python 3.13+ sem telnetlib)."""

    def __init__(self, host: str, port: int, timeout: float = 30.0):
        self.host = host
        self.port = int(port)
        self.timeout = timeout
        self.sock: socket.socket | None = None
        self.output_chunks: list[str] = []
        self._consumed_upto = 0

    @property
    def output(self) -> str:
        return ''.join(self.output_chunks)

    def _append(self, data: bytes) -> None:
        if not data:
            return
        text = data.decode('utf-8', errors='replace')
        self.output_chunks.append(text)

    def connect(self) -> None:
        self.sock = socket.create_connection((self.host, self.port), timeout=self.timeout)
        self.sock.settimeout(1.5)
        self._drain_initial(3.0)
        lowered = self.output.lower()
        if 'press' in lowered and 'return' in lowered:
            self.sock.sendall(b'\r\n')
            self._drain_initial(2.0)

    def close(self) -> None:
        if self.sock:
            try:
                self.sock.close()
            except OSError:
                pass
            self.sock = None

    def _drain_initial(self, seconds: float) -> None:
        end = time.time() + seconds
        while time.time() < end and self.sock:
            try:
                chunk = self.sock.recv(4096)
                if not chunk:
                    break
                self._append(chunk)
            except socket.timeout:
                break

        self._consumed_upto = len(self.output)

    def _read_until(self, markers: tuple[str, ...], max_wait: float = 12.0) -> str:
        if not self.sock:
            raise TelnetError('Sessao Telnet nao conectada')

        end = time.time() + max_wait
        lowered_markers = tuple(m.lower() for m in markers)

        while time.time() < end:
            new_portion = self.output[self._consumed_upto:].lower()
            match_pos = -1
            matched_marker_len = 0
            for marker in lowered_markers:
                idx = new_portion.find(marker)
                if idx != -1 and (match_pos == -1 or idx < match_pos):
                    match_pos = idx
                    matched_marker_len = len(marker)

            if match_pos != -1:
                self._consumed_upto += match_pos + matched_marker_len
                return self.output

            try:
                chunk = self.sock.recv(4096)
                if not chunk:
                    break
                self._append(chunk)
            except socket.timeout:
                continue

        return self.output

    def write_line(self, line: str) -> None:
        if not self.sock:
            raise TelnetError('Sessao Telnet nao conectada')

        payload = line if line.endswith('\r\n') else f'{line}\r\n'
        self.sock.sendall(payload.encode('utf-8'))
        self.output_chunks.append(f'\n>> {line}\n')
        time.sleep(0.25)
        self._drain_initial(1.0)

    def login(self, username: str, password: str) -> None:
        self._read_until(('login:', 'username:', 'user name:', 'user:'), 10.0)
        self.write_line(username)
        self._read_until(('password:', 'senha:'), 10.0)
        self.write_line(password)
        self._read_until(('>', '#', 'parks', 'olt', 'welcome', 'invalid', 'failed'), 8.0)

        tail = self.output.lower()
        if any(token in tail for token in ('invalid', 'failed', 'denied', 'incorrect')):
            raise TelnetError('Falha de autenticacao Telnet na OLT Parks')


def require_json() -> dict[str, Any]:
    data = request.get_json(silent=True)
    if not data:
        raise ValueError('Payload JSON ausente')
    return data


def validate_parks_base(data: dict[str, Any]) -> dict[str, Any]:
    vendor = str(data.get('vendor', '')).strip().lower()
    if vendor != 'parks':
        raise ValueError('vendor deve ser "parks" nesta versao do microservico')

    required = ['host', 'port', 'username', 'password', 'gpon_port', 'serial_number']
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')

    return {
        'host': str(data['host']).strip(),
        'port': int(data['port']),
        'username': str(data['username']).strip(),
        'password': str(data['password']),
        'gpon_port': int(data['gpon_port']),
        'serial_number': str(data['serial_number']).strip(),
    }


def validate_parks_connection(data: dict[str, Any]) -> dict[str, Any]:
    vendor = str(data.get('vendor', '')).strip().lower()
    if vendor != 'parks':
        raise ValueError('vendor deve ser "parks" nesta versao do microservico')

    required = ['host', 'port', 'username', 'password']
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')

    return {
        'host': str(data['host']).strip(),
        'port': int(data['port']),
        'username': str(data['username']).strip(),
        'password': str(data['password']),
    }


def test_parks_connection(host: str, port: int, username: str, password: str) -> str:
    session = TelnetSession(host, port)
    try:
        logger.info('Test Telnet Parks host=%s port=%s user=%s', host, port, username)
        session.connect()
        session.login(username, password)
        session._read_until(('#', '>'), 8.0)
        tail = session.output.lower()
        if any(token in tail for token in ('invalid', 'failed', 'denied', 'incorrect')):
            raise TelnetError('Falha de autenticacao Telnet na OLT Parks')
        return session.output
    finally:
        session.close()


def run_parks_commands(host: str, port: int, username: str, password: str, commands: list[str]) -> str:
    session = TelnetSession(host, port)
    try:
        logger.info('Telnet Parks host=%s port=%s user=%s', host, port, username)
        session.connect()
        session.login(username, password)

        for command in commands:
            session.write_line(command)
            session._read_until(('>', '#', 'success', 'error', 'invalid', 'failed'), 8.0)

        session.write_line('end')
        session._read_until(('>', '#'), 5.0)
        return session.output
    finally:
        session.close()


def build_provision_commands(data: dict[str, Any]) -> list[str]:
    alias = str(data.get('alias', '')).strip()
    flow_profile = str(data['flow_profile']).strip()
    mode = str(data.get('mode', 'bridge')).strip().lower()
    serial = data['serial_number']
    gpon_port = data['gpon_port']

    if not alias:
        raise ValueError('alias e obrigatorio')
    if not flow_profile:
        raise ValueError('flow_profile e obrigatorio')
    if mode not in ('bridge', 'router'):
        raise ValueError('mode deve ser "bridge" ou "router"')

    commands = [
        'configure terminal',
        f'interface gpon1/{gpon_port}',
        f'onu add serial-number {serial}',
        f'onu {serial} alias {alias}',
        f'onu {serial} flow-profile {flow_profile}',
    ]

    if mode == 'bridge':
        vlan_translation_profile = str(data.get('vlan_translation_profile', '')).strip()
        if not vlan_translation_profile:
            raise ValueError('vlan_translation_profile e obrigatorio quando mode=bridge')
        commands.append(
            f'onu {serial} vlan-translation-profile {vlan_translation_profile} uni-port 1',
        )

    commands.append('copy running-config startup-config')
    return commands


def build_remove_commands(data: dict[str, Any]) -> list[str]:
    serial = data['serial_number']
    gpon_port = data['gpon_port']
    return [
        'configure terminal',
        f'interface gpon1/{gpon_port}',
        f'no onu serial-number {serial}',
        'copy running-config startup-config',
    ]


# =====================================================================
# ZTE C300/C600 — dispatcher Telnet
# =====================================================================
# Contrato de payload ZTE (definido aqui, consumido pelo onu.service.ts):
#   Conexao : host, port (porta TELNET, ex 2323), username, password
#   ONU     : slot, pon_port (porta PON), onu_id
#             onu_type, serial_number, lineprofile, srvprofile, vlan (provision)
# Observacao: 'port' e SEMPRE a porta Telnet da conexao (padrao herdado do
# Parks). A porta PON usa 'pon_port' para evitar colisao de nomes.

ZTE_SERIAL_RE = re.compile(r'^[A-Za-z]{4}[0-9A-Fa-f]{8}$')

ZTE_ERROR_CODES = {
    '%error 20202': '%Error 20202: Invalid input detected — comando/sintaxe invalida',
    '%error 20204': '%Error 20204: Ambiguous command — comando ambiguo (nome incompleto)',
    '%error 20206': '%Error 20206: Unrecognized command — comando nao existe neste contexto',
    '%code 10': '%Code 10: Invalid parameter! — parametro invalido (ex: serial mal formatado)',
    '%code 63904': 'Tipo de ONU nao suportado/registrado na OLT (%Code 63904: Not support this ONU). Escolha um tipo valido de "show onu-type gpon".',
}

def validate_zte_serial(serial: Any) -> str:
    value = str(serial or '').strip()
    if not ZTE_SERIAL_RE.match(value):
        raise ValueError(
            f'Serial ZTE invalido: "{value}". Formato esperado: 4 letras + 8 hexadecimais '
            '(ex: ZTEGD1AC84C0).'
        )
    return value


def validate_zte_connection(data: dict[str, Any]) -> dict[str, Any]:
    required = ['host', 'port', 'username', 'password']
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')
    return {
        'host': str(data['host']).strip(),
        'port': int(data['port']),
        'username': str(data['username']).strip(),
        'password': str(data['password']),
    }


def validate_zte_onu_target(data: dict[str, Any]) -> dict[str, Any]:
    conn = validate_zte_connection(data)
    required = ['slot', 'pon_port', 'onu_id']
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')
    return {
        **conn,
        'slot': int(data['slot']),
        'pon_port': int(data['pon_port']),
        'onu_id': int(data['onu_id']),
    }


def validate_zte_base(data: dict[str, Any]) -> dict[str, Any]:
    target = validate_zte_onu_target(data)
    required = ['onu_type', 'serial_number', 'vlan']
    missing = [field for field in required if data.get(field) in (None, '')]
    name = str(data.get('name') or data.get('pppoe_login') or '').strip()
    if not name:
        missing.append('name (pppoe_login)')
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')
    return {
        **target,
        'onu_type': str(data['onu_type']).strip(),
        'serial_number': validate_zte_serial(data['serial_number']),
        'name': name,
        'vlan': int(data['vlan']),
    }


# Provisionamento ZTE validado em hardware (ONU teste FHTT6A9DD578, OLT_NATAL).
ZTE_TCONT_ID = 4
ZTE_TCONT_PROFILE = '1G-PON'


def build_zte_provision_commands(data: dict[str, Any]) -> list[str]:
    slot = data['slot']
    pon_port = data['pon_port']
    onu_id = data['onu_id']
    onu_if = f'gpon-onu_1/{slot}/{pon_port}:{onu_id}'
    name = str(data.get('name') or data.get('pppoe_login') or '').strip()
    vlan = data['vlan']
    gpon_onu_cmds: list[str] = [f'interface {onu_if}']
    if name:
        gpon_onu_cmds.append(f'name {name}')
    gpon_onu_cmds.extend([
        f'tcont {ZTE_TCONT_ID} profile {ZTE_TCONT_PROFILE}',
        f'gemport 1 tcont {ZTE_TCONT_ID}',
        f'service-port 1 vport 1 user-vlan {vlan} vlan {vlan}',
        'exit',
    ])
    # pon-onu-mng so aceita em (config)# — NAO dentro de interface gpon-onu (%Error 20200).
    mng_cmds = [
        f'pon-onu-mng {onu_if}',
        f'service 1 gemport 1 vlan {vlan}',
        'exit',
    ]
    return [
        'configure terminal',
        f'interface gpon-olt_1/{slot}/{pon_port}',
        f'onu {onu_id} type {data["onu_type"]} sn {data["serial_number"]}',
        'exit',
        *gpon_onu_cmds,
        *mng_cmds,
        'end',
    ]


def build_zte_remove_commands(data: dict[str, Any]) -> list[str]:
    slot = data['slot']
    pon_port = data['pon_port']
    onu_id = data['onu_id']
    return [
        'configure terminal',
        f'interface gpon-olt_1/{slot}/{pon_port}',
        f'no onu {onu_id}',
        'exit',
        'end',
    ]


def _detect_zte_error(segment: str) -> str | None:
    lowered = segment.lower()
    for code, message in ZTE_ERROR_CODES.items():
        if code in lowered:
            return message
    return None


def run_zte_commands(
    host: str,
    port: int,
    username: str,
    password: str,
    commands: list[str],
    logout: bool = True,
) -> str:
    session = TelnetSession(host, port)
    try:
        logger.info('Telnet ZTE host=%s port=%s user=%s', host, port, username)
        session.connect()
        session.login(username, password)

        # terminal length 0 sempre como primeiro comando (desativa paginacao)
        full_commands = ['terminal length 0'] + list(commands)
        for command in full_commands:
            start = len(session.output)
            session.write_line(command)
            session._read_until(
                ('(gpon-onu-mng)#', '(config-if)#', '(config)#', '#', '>'),
                12.0,
            )
            segment = session.output[start:]
            error = _detect_zte_error(segment)
            if error:
                raise TelnetError(f'{error} (comando: "{command}")')

        if logout:
            # Logout ZTE: 'disable' (# -> >) e depois 'exit' encerra a sessao.
            session.write_line('disable')
            session._read_until(('>',), 5.0)
            session.write_line('exit')
        return session.output
    finally:
        session.close()


def test_zte_connection(host: str, port: int, username: str, password: str) -> str:
    session = TelnetSession(host, port)
    try:
        logger.info('Test Telnet ZTE host=%s port=%s user=%s', host, port, username)
        session.connect()
        session.login(username, password)
        session.write_line('terminal length 0')
        session._read_until(('#', '>'), 6.0)
        tail = session.output.lower()
        if any(token in tail for token in ('incorrect', 'denied', 'invalid password')):
            raise TelnetError('Falha de autenticacao Telnet na OLT ZTE')
        if '#' not in session.output:
            raise TelnetError('Prompt privilegiado (#) nao detectado na OLT ZTE')
        try:
            session.write_line('disable')
            session._read_until(('>',), 4.0)
            session.write_line('exit')
        except TelnetError:
            pass
        return session.output
    finally:
        session.close()


def _extract_command_output(full: str, command: str) -> str:
    marker = f'>> {command}\n'
    idx = full.find(marker)
    if idx == -1:
        return ''
    start = idx + len(marker)
    nxt = full.find('\n>> ', start)
    return full[start:nxt] if nxt != -1 else full[start:]


def _parse_zte_power(segment: str, onu_index: str) -> float | None:
    for line in segment.splitlines():
        if onu_index in line:
            lowered = line.lower()
            if 'no signal' in lowered or 'offline' in lowered or 'n/a' in lowered:
                return None
            match = re.search(r'-?\d+\.\d+', line)
            return float(match.group(0)) if match else None
    return None


def _parse_zte_state(segment: str, slot: int, pon_port: int, onu_id: int) -> dict[str, Any]:
    # OnuIndex na tabela 'show gpon onu state' inclui o rack (sempre 1): 1/{slot}/{pon}:{onu}
    key = f'1/{slot}/{pon_port}:{onu_id}'
    for line in segment.splitlines():
        parts = line.split()
        if parts and parts[0] == key:
            return {
                'admin_state': parts[1] if len(parts) > 1 else None,
                'omcc_state': parts[2] if len(parts) > 2 else None,
                'phase_state': parts[3] if len(parts) > 3 else None,
            }
    return {'admin_state': None, 'omcc_state': None, 'phase_state': None}


def _parse_zte_uncfg(segment: str) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    for line in segment.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith(('>>', '%', '-')):
            continue
        if stripped.lower().startswith('oltindex'):
            continue
        parts = stripped.split()
        if len(parts) >= 3 and parts[0].startswith('gpon-olt_'):
            results.append({'oltIndex': parts[0], 'model': parts[1], 'sn': parts[2]})
    return results


def _parse_zte_onu_types(segment: str) -> list[dict[str, str]]:
    # Saida de 'show onu-type gpon' vem em blocos (nao tabela). Cada modelo
    # comeca em 'ONU type name: <nome>' e traz um 'Description: <desc>' (pode
    # ser vazio). O valor essencial e o nome exato, que vai literalmente em
    # 'onu {id} type {onu_type} sn {serial}'.
    results: list[dict[str, str]] = []
    current: dict[str, str] | None = None
    for line in segment.splitlines():
        stripped = line.strip()
        lowered = stripped.lower()
        if lowered.startswith('onu type name:'):
            if current and current.get('onu_type'):
                results.append(current)
            name = stripped.split(':', 1)[1].strip()
            current = {'onu_type': name, 'description': ''}
        elif current is not None and lowered.startswith('description:'):
            current['description'] = stripped.split(':', 1)[1].strip()
    if current and current.get('onu_type'):
        results.append(current)
    return results


def build_zte_onu_types_command() -> str:
    return 'show onu-type gpon'


def get_zte_onu_types(conn: dict[str, Any]) -> dict[str, Any]:
    cmd = build_zte_onu_types_command()
    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        [cmd],
    )
    onu_types = _parse_zte_onu_types(_extract_command_output(output, cmd))
    return {'onu_types': onu_types, 'output': output}


def build_zte_tcont_profiles_command() -> str:
    return 'show gpon profile tcont'


def build_zte_traffic_profiles_command() -> str:
    return 'show gpon profile traffic'


def _int_or_none(token: str) -> int | None:
    return int(token) if token.isdigit() else None


def _parse_zte_tcont_profiles(segment: str) -> list[dict[str, Any]]:
    # Saida de 'show gpon profile tcont' vem em blocos, um por profile:
    #   Profile name :<nome>
    #    Type           FBW(kbps)   ABW(kbps)   MBW(kbps)   PRIORITY   WEIGHT
    #    <type>         <fbw>       <abw>       <mbw>       <prio>      <weight>
    # A linha de dados comeca com o indice numerico de Type. PRIORITY/WEIGHT
    # normalmente vem 'N/A' — mantidos como string para preservar o literal.
    results: list[dict[str, Any]] = []
    blocks = re.split(r'Profile name\s*:', segment)
    for block in blocks[1:]:
        lines = block.splitlines()
        name = lines[0].strip()
        if not name:
            continue
        entry: dict[str, Any] = {
            'name': name,
            'type': None,
            'fbw_kbps': None,
            'abw_kbps': None,
            'mbw_kbps': None,
            'priority': None,
            'weight': None,
        }
        for line in lines[1:]:
            stripped = line.strip()
            if not stripped or 'FBW' in stripped or stripped.startswith('Type'):
                continue
            parts = stripped.split()
            if parts and parts[0].isdigit():
                entry['type'] = _int_or_none(parts[0])
                if len(parts) > 1:
                    entry['fbw_kbps'] = _int_or_none(parts[1])
                if len(parts) > 2:
                    entry['abw_kbps'] = _int_or_none(parts[2])
                if len(parts) > 3:
                    entry['mbw_kbps'] = _int_or_none(parts[3])
                if len(parts) > 4:
                    entry['priority'] = parts[4]
                if len(parts) > 5:
                    entry['weight'] = parts[5]
                break
        results.append(entry)
    return results


def _parse_zte_traffic_profiles(segment: str) -> list[dict[str, Any]]:
    # Saida de 'show gpon profile traffic' vem em blocos, um por profile:
    #   Profile name  :<nome>
    #     SIR(kbps)    PIR(kbps)    CBS(kbytes)   PBS(kbytes)
    #     <sir>        <pir>        <cbs>         <pbs>
    # CBS/PBS podem ser 'default' ou numericos — mantidos como string.
    results: list[dict[str, Any]] = []
    blocks = re.split(r'Profile name\s*:', segment)
    for block in blocks[1:]:
        lines = block.splitlines()
        name = lines[0].strip()
        if not name:
            continue
        entry: dict[str, Any] = {
            'name': name,
            'sir_kbps': None,
            'pir_kbps': None,
            'cbs': None,
            'pbs': None,
        }
        for line in lines[1:]:
            stripped = line.strip()
            if not stripped or 'SIR' in stripped:
                continue
            parts = stripped.split()
            if parts and parts[0].isdigit():
                entry['sir_kbps'] = _int_or_none(parts[0])
                if len(parts) > 1:
                    entry['pir_kbps'] = _int_or_none(parts[1])
                if len(parts) > 2:
                    entry['cbs'] = parts[2]
                if len(parts) > 3:
                    entry['pbs'] = parts[3]
                break
        results.append(entry)
    return results


def get_zte_gpon_profiles(conn: dict[str, Any]) -> dict[str, Any]:
    cmd_tcont = build_zte_tcont_profiles_command()
    cmd_traffic = build_zte_traffic_profiles_command()
    # Ambos os comandos numa unica sessao Telnet (evita login duplicado ~50-90s).
    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        [cmd_tcont, cmd_traffic],
    )
    tcont_profiles = _parse_zte_tcont_profiles(_extract_command_output(output, cmd_tcont))
    traffic_profiles = _parse_zte_traffic_profiles(_extract_command_output(output, cmd_traffic))
    return {
        'tcont_profiles': tcont_profiles,
        'traffic_profiles': traffic_profiles,
        'output': output,
    }


def get_zte_onu_signal(target: dict[str, Any]) -> dict[str, Any]:
    slot = target['slot']
    pon_port = target['pon_port']
    onu_id = target['onu_id']
    olt_index = f'gpon-olt_1/{slot}/{pon_port}'
    onu_index = f'gpon-onu_1/{slot}/{pon_port}:{onu_id}'

    cmd_olt_rx = f'show pon power olt-rx {olt_index}'
    cmd_onu_rx = f'show pon power onu-rx {olt_index}'
    cmd_state = f'show gpon onu state {olt_index}'

    output = run_zte_commands(
        target['host'],
        target['port'],
        target['username'],
        target['password'],
        [cmd_olt_rx, cmd_onu_rx, cmd_state],
    )

    olt_rx = _parse_zte_power(_extract_command_output(output, cmd_olt_rx), onu_index)
    onu_rx = _parse_zte_power(_extract_command_output(output, cmd_onu_rx), onu_index)
    state = _parse_zte_state(_extract_command_output(output, cmd_state), slot, pon_port, onu_id)

    online = olt_rx is not None or (state.get('phase_state') or '').lower() == 'working'

    return {
        'olt_rx_dbm': olt_rx,
        'onu_rx_dbm': onu_rx,
        'admin_state': state['admin_state'],
        'omcc_state': state['omcc_state'],
        'phase_state': state['phase_state'],
        'online': online,
        'output': output,
    }


def get_zte_uncfg_onus(conn: dict[str, Any]) -> dict[str, Any]:
    cmd = 'show pon onu uncfg'
    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        [cmd],
    )
    onus = _parse_zte_uncfg(_extract_command_output(output, cmd))
    return {'onus': onus, 'output': output}


@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok'})


@app.route('/test-connection', methods=['POST'])
def test_connection():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor == 'parks':
            conn = validate_parks_connection(payload)
            output = test_parks_connection(
                conn['host'],
                conn['port'],
                conn['username'],
                conn['password'],
            )
        elif vendor == 'zte':
            conn = validate_zte_connection(payload)
            output = test_zte_connection(
                conn['host'],
                conn['port'],
                conn['username'],
                conn['password'],
            )
        else:
            raise ValueError(f'vendor nao suportado: "{vendor}". Use "parks" ou "zte".')
        trimmed = output[-2000:] if len(output) > 2000 else output
        return jsonify({'success': True, 'output': trimmed, 'error': None})
    except ValueError as exc:
        logger.warning('Test connection rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Test connection Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Test connection erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


@app.route('/provision', methods=['POST'])
def provision():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor == 'parks':
            base = validate_parks_base(payload)
            commands = build_provision_commands({**payload, **base})
            output = run_parks_commands(
                base['host'],
                base['port'],
                base['username'],
                base['password'],
                commands,
            )
            return jsonify({'success': True, 'output': output, 'error': None})
        elif vendor == 'zte':
            base = validate_zte_base(payload)
            commands = build_zte_provision_commands(base)
            output = run_zte_commands(
                base['host'],
                base['port'],
                base['username'],
                base['password'],
                commands,
            )
            # C300/C600 nao emitem '.[Successful]' nos comandos de config de ONU — o
            # marcador nunca aparece. run_zte_commands ja levanta TelnetError nos codigos
            # fatais (ZTE_ERROR_CODES); se chegou aqui, os comandos foram aceitos. Codigos
            # benignos ('%Code 62391 ... re-create', '%Code 66661 ... already existed') sao
            # reprovisionamento idempotente e contam como sucesso.
            hard_error = _detect_zte_error(output)
            succeeded = hard_error is None
            return jsonify({
                'success': succeeded,
                'output': output,
                'error': hard_error,
            })
        else:
            raise ValueError(f'vendor nao suportado: "{vendor}". Use "parks" ou "zte".')
    except ValueError as exc:
        logger.warning('Provision rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Provision Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Provision erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


@app.route('/remove', methods=['POST'])
def remove_onu():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor == 'parks':
            if payload.get('fiber_disconnected_confirmed') is not True:
                return jsonify({'success': False, 'output': '', 'error': FIBER_CONFIRM_ERROR}), 400

            base = validate_parks_base(payload)
            commands = build_remove_commands(base)
            output = run_parks_commands(
                base['host'],
                base['port'],
                base['username'],
                base['password'],
                commands,
            )
            return jsonify({'success': True, 'output': output, 'error': None})
        elif vendor == 'zte':
            base = validate_zte_onu_target(payload)
            commands = build_zte_remove_commands(base)
            output = run_zte_commands(
                base['host'],
                base['port'],
                base['username'],
                base['password'],
                commands,
            )
            # 'no onu {id}' no C300/C600 nao emite '.[Successful]'. Erros fatais ja teriam
            # levantado TelnetError em run_zte_commands; chegar aqui = comando aceito.
            hard_error = _detect_zte_error(output)
            succeeded = hard_error is None
            return jsonify({
                'success': succeeded,
                'output': output,
                'error': hard_error,
            })
        else:
            raise ValueError(f'vendor nao suportado: "{vendor}". Use "parks" ou "zte".')
    except ValueError as exc:
        logger.warning('Remove rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Remove Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Remove erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


@app.route('/onu-signal', methods=['POST'])
def onu_signal():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor != 'zte':
            return jsonify({
                'success': False,
                'error': f'/onu-signal nao implementado para vendor "{vendor}"',
            }), 400
        target = validate_zte_onu_target(payload)
        result = get_zte_onu_signal(target)
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('onu-signal rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('onu-signal Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('onu-signal erro inesperado')
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/uncfg-onus', methods=['POST'])
def uncfg_onus():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor != 'zte':
            return jsonify({
                'success': False,
                'error': f'/uncfg-onus nao implementado para vendor "{vendor}"',
            }), 400
        conn = validate_zte_connection(payload)
        result = get_zte_uncfg_onus(conn)
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('uncfg-onus rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('uncfg-onus Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('uncfg-onus erro inesperado')
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/onu-types', methods=['POST'])
def onu_types():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor != 'zte':
            return jsonify({
                'success': False,
                'error': f'/onu-types nao implementado para vendor "{vendor}"',
            }), 400
        conn = validate_zte_connection(payload)
        result = get_zte_onu_types(conn)
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('onu-types rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('onu-types Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('onu-types erro inesperado')
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/gpon-profiles', methods=['POST'])
def gpon_profiles():
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor != 'zte':
            return jsonify({
                'success': False,
                'error': f'/gpon-profiles nao implementado para vendor "{vendor}"',
            }), 400
        conn = validate_zte_connection(payload)
        result = get_zte_gpon_profiles(conn)
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('gpon-profiles rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('gpon-profiles Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('gpon-profiles erro inesperado')
        return jsonify({'success': False, 'error': str(exc)}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=PORT, debug=False)
