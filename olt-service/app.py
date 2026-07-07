import logging
import os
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


@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok'})


@app.route('/test-connection', methods=['POST'])
def test_connection():
    try:
        payload = require_json()
        conn = validate_parks_connection(payload)
        output = test_parks_connection(
            conn['host'],
            conn['port'],
            conn['username'],
            conn['password'],
        )
        trimmed = output[-2000:] if len(output) > 2000 else output
        return jsonify({'success': True, 'output': trimmed, 'error': None})
    except ValueError as exc:
        logger.warning('Test Parks rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Test Parks Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Test Parks erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


@app.route('/provision', methods=['POST'])
def provision():
    try:
        payload = require_json()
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
    except ValueError as exc:
        logger.warning('Provision Parks rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Provision Parks Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Provision Parks erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


@app.route('/remove', methods=['POST'])
def remove_onu():
    try:
        payload = require_json()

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
    except ValueError as exc:
        logger.warning('Remove Parks rejeitado: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('Remove Parks Telnet: %s', exc)
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('Remove Parks erro inesperado')
        return jsonify({'success': False, 'output': '', 'error': str(exc)}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=PORT, debug=False)
