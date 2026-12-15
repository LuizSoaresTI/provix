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
        try:
            self.sock = socket.create_connection((self.host, self.port), timeout=self.timeout)
        except TimeoutError as exc:
            raise TelnetError(
                f'Timeout ao conectar via Telnet em {self.host}:{self.port}. '
                'Verifique se o campo IP e um endereco valido (ex: 192.168.1.1) '
                'e se a porta Telnet esta correta.'
            ) from exc
        except OSError as exc:
            raise TelnetError(
                f'Falha ao conectar via Telnet em {self.host}:{self.port}: {exc}. '
                'Verifique IP, porta e conectividade de rede.'
            ) from exc
        # Timeout curto: detecta silencio rapido sem engolir 1.5s por recv ocioso.
        self.sock.settimeout(0.35)
        # Drena o banner inicial SEM avancar _consumed_upto — o login ainda precisa
        # enxergar "Username:" / "Password:" ja recebidos. Avancar o cursor aqui
        # fazia o login esperar o timeout inteiro (~10s) por um prompt ja consumido.
        self._drain_available(2.0)
        lowered = self.output.lower()
        if 'press' in lowered and 'return' in lowered:
            self.sock.sendall(b'\r\n')
            self._drain_available(1.0)

    def close(self) -> None:
        if self.sock:
            try:
                self.sock.close()
            except OSError:
                pass
            self.sock = None

    def _drain_available(self, max_seconds: float) -> None:
        """Le dados pendentes ate silencio, sem marcar o buffer como consumido."""
        end = time.time() + max_seconds
        while time.time() < end and self.sock:
            try:
                chunk = self.sock.recv(4096)
                if not chunk:
                    break
                self._append(chunk)
            except socket.timeout:
                break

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
        # Marcador SEM '>' nem '#' — o echo antigo ">> cmd" era confundido com o
        # prompt Telnet '>' e encerrava o _read_until antes da OLT responder.
        self.output_chunks.append(f'\n[[CMD]] {line}\n')

    def login(self, username: str, password: str) -> None:
        self._read_until(('login:', 'username:', 'user name:', 'user:'), 8.0)
        self.write_line(username)
        self._read_until(('password:', 'senha:'), 8.0)
        self.write_line(password)
        # So prompt real (# ou >). Nao usar 'failed'/'invalid' como marker de _read_until
        # (falsos positivos). A checagem de auth e feita depois no trecho novo.
        before = self._consumed_upto
        self._read_until(('#', '>'), 15.0)
        auth_chunk = self.output[before:].lower()
        if any(
            token in auth_chunk
            for token in (
                'invalid password',
                'login failed',
                'authentication failed',
                'access denied',
                'incorrect password',
                'login incorrect',
            )
        ):
            raise TelnetError('Falha de autenticacao Telnet')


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


def validate_2flex_connection(data: dict[str, Any]) -> dict[str, Any]:
    """Validacao minima de conexao Telnet 2Flex."""
    vendor = str(data.get('vendor', '')).strip().lower()
    if vendor != '2flex':
        raise ValueError('vendor deve ser "2flex" nesta rota')

    required = ['host', 'port', 'username', 'password']
    missing = [field for field in required if data.get(field) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')

    return {
        'host': str(data['host']).strip(),
        'port': int(data['port']),
        'username': str(data['username']).strip(),
        'password': str(data['password']),
        'enable_password': str(data['enable_password']) if data.get('enable_password') not in (None, '') else None,
    }


def login_2flex(session: 'TelnetSession', username: str, password: str, enable_password: str | None = None) -> None:
    """
    Login 2Flex ALL-OS (homologado ao vivo).

    Banner real: 'Login Password:' — um unico prompt de senha (nao Login:/Password: separados).
    Apos auth o prompt e '>' (usuario). Autofind exige '#' via:
      enable
      Enable Password: <senha>
    """
    session._read_until(
        ('login password:', 'password:', 'login:', 'username:', 'user name:', 'user:'),
        12.0,
    )
    # Em 'Login Password:' enviamos a senha. Se o prompt for username separado, username vai primeiro.
    prompt_tail = session.output[-80:].lower()
    if 'login password:' in prompt_tail or (
        'password:' in prompt_tail and 'username:' not in prompt_tail and 'login:' not in prompt_tail.replace('login password:', '')
    ):
        session.write_line(password)
    else:
        session.write_line(username)
        session._read_until(('password:', 'senha:', 'login password:'), 10.0)
        session.write_line(password)

    before = session._consumed_upto
    session._read_until(('#', '>'), 20.0)
    auth_chunk = session.output[before:].lower()
    if any(
        token in auth_chunk
        for token in (
            'invalid password',
            'login failed',
            'authentication failed',
            'access denied',
            'incorrect password',
            'login incorrect',
            'bad password',
        )
    ):
        raise TelnetError('Falha de autenticacao Telnet na OLT 2Flex')

    # Sobe para enable (#)
    tail = session.output[-120:]
    if '#' not in tail and '>' in tail:
        session.write_line('enable')
        session._read_until(('enable password:', 'password:', 'senha:', '#'), 10.0)
        enable_tail = session.output[-220:].lower()
        if 'password:' in enable_tail and '#' not in session.output[-40:]:
            session.write_line(enable_password or password)
            session._read_until(('#', '>'), 10.0)
        if '#' not in session.output[-120:]:
            raise TelnetError(
                'Prompt enable (#) nao detectado na OLT 2Flex apos "enable". '
                'Verifique a senha enable no cadastro da OLT.'
            )


def test_2flex_connection(host: str, port: int, username: str, password: str, enable_password: str | None = None) -> str:
    """Login Telnet 2Flex + enable — confirma prompt #."""
    session = TelnetSession(host, port)
    try:
        logger.info('Test Telnet 2Flex host=%s port=%s user=%s', host, port, username)
        session.connect()
        login_2flex(session, username, password, enable_password)
        try:
            session.write_line('exit')
        except TelnetError:
            pass
        return session.output
    finally:
        session.close()


# ---------------------------------------------------------------------------
# 2Flex — autofind (homologado ao vivo em OLT-2FLEX-RIO-DO-FOGO)
# Comando: show onu gpon autofind all
# ---------------------------------------------------------------------------

# Bloco tipico (saida real):
# Number              : 1
# S/P                 : 0/1
# Onu SN              : NV21B2C1C654
# VenderID            : NV21
# Onu EquipmentID     : MONUH113
_2FLEX_AUTOFIND_BLOCK_RE = re.compile(
    r'Number\s*:\s*(?P<number>\d+)\s*'
    r'S/P\s*:\s*(?P<sp>\d+\s*/\s*\d+)\s*'
    r'Onu\s+SN\s*:\s*(?P<sn>\S+)',
    re.IGNORECASE,
)
_2FLEX_FIELD_RE = re.compile(
    r'^(?P<key>VenderID|VendorID|Onu\s+EquipmentID|Onu\s+Equipment\s+ID|'
    r'Onu\s+Version|Onu\s+SoftwareVersion|Onu\s+autofind\s+time)\s*:\s*(?P<val>.*?)\s*$',
    re.IGNORECASE | re.MULTILINE,
)


def _parse_2flex_autofind(segment: str) -> list[dict[str, str]]:
    """Parseia saida de `show onu gpon autofind all` (formato homologado ao vivo)."""
    onus: list[dict[str, str]] = []
    chunks = re.split(r'-{5,}|\n(?=Number\s*:)', segment, flags=re.IGNORECASE)
    for chunk in chunks:
        m = _2FLEX_AUTOFIND_BLOCK_RE.search(chunk)
        if not m:
            continue
        sp = re.sub(r'\s+', '', m.group('sp'))
        fields: dict[str, str] = {
            'number': m.group('number').strip(),
            'oltIndex': sp,
            'sn': m.group('sn').strip(),
            'model': '',
            'vendor_id': '',
        }
        for fm in _2FLEX_FIELD_RE.finditer(chunk):
            key = re.sub(r'\s+', ' ', fm.group('key')).strip().lower()
            val = fm.group('val').strip()
            if key in ('venderid', 'vendorid'):
                fields['vendor_id'] = val
            elif 'equipment' in key:
                fields['model'] = val
        onus.append(fields)
    return onus


_2FLEX_SLEEP_RE = re.compile(r'^sleep\s*=\s*(\d+(?:\.\d+)?)$', re.I)


def _normalize_2flex_commands(commands: list[Any]) -> list[str]:
    """Normaliza lista de comandos do template (ignora vazios/comentarios)."""
    if not isinstance(commands, list) or not commands:
        raise ValueError('commands (lista) e obrigatorio para operacoes 2Flex')
    normalized: list[str] = []
    for raw in commands:
        line = str(raw or '').strip()
        if not line or line.startswith('#'):
            continue
        normalized.append(line)
    if not normalized:
        raise ValueError('Lista de comandos 2Flex vazia apos normalizacao')
    return normalized


def _detect_2flex_error(output: str) -> str | None:
    """Detecta falhas tipicas no log Telnet da 2Flex."""
    checks = (
        (r'%?\s*Unknown command', 'Comando desconhecido na OLT 2Flex'),
        (r'Unrecognized command', 'Comando nao reconhecido na OLT 2Flex'),
        (r'Invalid input', 'Entrada invalida na OLT 2Flex'),
        (r'Failure\s*:', 'Falha reportada pela OLT 2Flex'),
        (r'already exist', 'ONU/ID ja existe na OLT 2Flex'),
        (r'Error\s*:', 'Erro reportado pela OLT 2Flex'),
    )
    for pattern, message in checks:
        if re.search(pattern, output or '', re.I):
            return message
    return None


def run_2flex_commands(
    host: str,
    port: int,
    username: str,
    password: str,
    commands: list[str],
    logout: bool = True,
    enable_password: str | None = None,
) -> str:
    """Executa comandos Telnet na 2Flex apos login+enable (prompt #).

    Linhas `sleep=N` (do template) pausam N segundos sem enviar nada a OLT.
    """
    session = TelnetSession(host, port)
    try:
        logger.info('Telnet 2Flex host=%s port=%s user=%s', host, port, username)
        session.connect()
        login_2flex(session, username, password, enable_password)

        for command in commands:
            sleep_match = _2FLEX_SLEEP_RE.match(command.strip())
            if sleep_match:
                delay = float(sleep_match.group(1))
                logger.info('2Flex sleep=%.1fs', delay)
                time.sleep(delay)
                continue

            start = len(session.output)
            confirmed_prompt = False
            session.write_line(command)
            # O echo do comando ja traz '#' na mesma linha
            # ("HOSTNAME# show ..."), o que engana _read_until('#')
            # e corta a tabela. Drena ate silencio (~2s sem bytes novos).
            waiting_flash = command.strip().lower() == 'write file'
            deadline = time.time() + (60.0 if waiting_flash else 45.0)
            last_len = len(session.output)
            stable_since = time.time()
            while time.time() < deadline:
                session._drain_available(0.6)
                now_len = len(session.output)
                segment = session.output[start:]
                if (
                    not confirmed_prompt
                    and re.search(r'are you sure\?\(y/n\)', segment, re.I)
                ):
                    confirmed_prompt = True
                    if session.sock:
                        session.sock.sendall(b'y\r\n')
                    stable_since = time.time()
                    last_len = len(session.output)
                    continue
                if now_len > last_len:
                    last_len = now_len
                    stable_since = time.time()
                    # Paginacao
                    if '--More--' in segment or '---- More ----' in segment:
                        if session.sock:
                            session.sock.sendall(b' ')
                        stable_since = time.time()
                elif time.time() - stable_since >= 2.0:
                    # write file imprime "Building configuration" e so depois [Success].
                    # Silencio no meio da gravacao nao encerra a espera.
                    if waiting_flash and '[Success]' not in segment and not re.search(
                        r'Fail|% ?Error|% Unknown command', segment, re.I
                    ):
                        continue
                    break

            segment = session.output[start:]
            if re.search(r'% Unknown command|Unrecognized command|Invalid input', segment, re.I):
                raise TelnetError(f'Comando rejeitado pela OLT 2Flex: "{command}"')

        if logout:
            try:
                session.write_line('exit')
                session._drain_available(1.5)
            except TelnetError:
                pass
        return session.output
    finally:
        session.close()


def get_2flex_autofind_onus(conn: dict[str, Any]) -> dict[str, Any]:
    """Lista ONUs no indice auto-find da 2Flex (equivalente ao uncfg ZTE)."""
    cmd = 'show onu gpon autofind all'
    output = run_2flex_commands(
        conn['host'],
        int(conn['port']),
        conn['username'],
        conn['password'],
        [cmd],
        enable_password=conn.get('enable_password'),
    )
    segment = _extract_command_output(output, cmd) or output
    onus = _parse_2flex_autofind(segment)
    return {'onus': onus, 'output': output}


# Linha tipica: " 0/12/73         EG8145V5-V2          HWTC9E5C46AB         active ..."
_2FLEX_ONUINFO_LINE_RE = re.compile(
    r'^\s*(?P<slot>\d+)\s*/\s*(?P<port>\d+)\s*/\s*(?P<onu_id>\d+)\s+'
    r'(?P<onu_type>\S+)\s+(?P<sn>\S+)',
    re.MULTILINE,
)


def _parse_2flex_onuinfo(segment: str, slot: int, pon_port: int) -> list[dict[str, Any]]:
    onus: list[dict[str, Any]] = []
    for m in _2FLEX_ONUINFO_LINE_RE.finditer(segment):
        if int(m.group('slot')) != int(slot) or int(m.group('port')) != int(pon_port):
            continue
        onus.append({
            'onu_id': int(m.group('onu_id')),
            'onu_type': m.group('onu_type').strip(),
            'serial_number': m.group('sn').strip(),
        })
    onus.sort(key=lambda item: item['onu_id'])
    return onus


def _2flex_next_free_id(occupied: set[int], max_id: int = 128) -> int | None:
    for candidate in range(1, max_id + 1):
        if candidate not in occupied:
            return candidate
    return None


_2FLEX_RUNNING_ONU_RE = re.compile(r'onu add\s+(\d+)\s+sn-auth\s+(\S+)', re.I)
_2FLEX_GUARD_SERIAL_RE = re.compile(r'^guard-serial\s+(\S+)$', re.I)
_2FLEX_IFACE_RE = re.compile(r'interface\s+gpon\s+0/(\d+)', re.I)
_2FLEX_ADD_CMD_RE = re.compile(r'onu\s+add\s+(\d+)\s+sn-auth\s+(\S+)', re.I)
_2FLEX_DEL_CMD_RE = re.compile(r'onu\s+delete\s+(\d+)', re.I)


def _parse_2flex_running_onus(segment: str) -> list[dict[str, Any]]:
    """ONUs autorizadas na running-config, online ou offline."""
    onus: list[dict[str, Any]] = []
    for match in _2FLEX_RUNNING_ONU_RE.finditer(segment or ''):
        onus.append({
            'onu_id': int(match.group(1)),
            'onu_type': '',
            'serial_number': match.group(2).strip(),
        })
    onus.sort(key=lambda item: item['onu_id'])
    return onus


def get_2flex_port_onus(conn: dict[str, Any], slot: int, pon_port: int) -> dict[str, Any]:
    """Lista ONUs autorizadas na porta pela running-config (nao so as online)."""
    cmd = f'show running-config interface gpon 0/{int(pon_port)}'
    output = run_2flex_commands(
        conn['host'],
        int(conn['port']),
        conn['username'],
        conn['password'],
        [cmd],
        enable_password=conn.get('enable_password'),
    )
    segment = _extract_command_output(output, cmd) or output
    onus = _parse_2flex_running_onus(segment)
    occupied = {int(item['onu_id']) for item in onus}
    next_free = _2flex_next_free_id(occupied)
    return {
        'onus': onus,
        'occupied_ids': sorted(occupied),
        'next_free_id': next_free,
        'output': output,
    }


def _2flex_indexes(onus: list[dict[str, Any]]) -> tuple[dict[int, str], dict[str, int]]:
    by_id = {int(item['onu_id']): str(item['serial_number']).upper() for item in onus}
    by_sn = {serial: onu_id for onu_id, serial in by_id.items()}
    return by_id, by_sn


def prepare_2flex_commands(
    conn: dict[str, Any], commands: list[str],
) -> tuple[list[str], list[str]]:
    """Impede que um onu add/delete no ID errado derrube outra cliente.

    A linha `guard-serial SERIAL` (vinda do template) nao vai para a OLT.
    onu add num ID ocupado por outro serial e recusado.
    onu delete num ID que nao e o serial do contrato e omitido.
    """
    guard_serial: str | None = None
    cleaned: list[str] = []
    for command in commands:
        match = _2FLEX_GUARD_SERIAL_RE.match(command.strip())
        if match:
            guard_serial = match.group(1).strip().upper()
            continue
        cleaned.append(command)

    cache: dict[int, tuple[dict[int, str], dict[str, int], int | None]] = {}

    def port_state(pon_port: int) -> tuple[dict[int, str], dict[str, int], int | None]:
        if pon_port not in cache:
            listed = get_2flex_port_onus(conn, 0, pon_port)
            by_id, by_sn = _2flex_indexes(listed['onus'])
            cache[pon_port] = (by_id, by_sn, listed.get('next_free_id'))
        return cache[pon_port]

    port: int | None = None
    send: list[str] = []
    notes: list[str] = []
    for command in cleaned:
        iface = _2FLEX_IFACE_RE.search(command)
        if iface:
            port = int(iface.group(1))
            send.append(command)
            continue
        add = _2FLEX_ADD_CMD_RE.search(command)
        if add:
            if port is None:
                raise TelnetError('onu add 2Flex sem interface gpon')
            onu_id = int(add.group(1))
            serial = add.group(2).strip().upper()
            by_id, by_sn, nxt = port_state(port)
            if serial in by_sn and by_sn[serial] != onu_id:
                raise TelnetError(
                    f'Serial {serial} ja esta na porta 0/{port} como ONU ID {by_sn[serial]}. '
                    'Liberacao bloqueada para nao duplicar a ONU.'
                )
            owner = by_id.get(onu_id)
            if owner and owner != serial:
                hint = f' Proximo ID livre: {nxt}.' if nxt else ''
                raise TelnetError(
                    f'ONU ID {onu_id} na porta 0/{port} ja pertence ao serial {owner}. '
                    f'Liberacao bloqueada para nao derrubar outra cliente.{hint}'
                )
            send.append(command)
            continue
        delete = _2FLEX_DEL_CMD_RE.search(command)
        if delete:
            if port is None:
                raise TelnetError('onu delete 2Flex sem interface gpon')
            onu_id = int(delete.group(1))
            if guard_serial:
                by_id, by_sn, _nxt = port_state(port)
                owner = by_id.get(onu_id)
                if owner and owner != guard_serial:
                    notes.append(
                        f'ONU ID {onu_id} na porta 0/{port} esta com o serial {owner}, '
                        f'nao com {guard_serial}. Delete nao executado.'
                    )
                    continue
                if guard_serial in by_sn and by_sn[guard_serial] != onu_id:
                    notes.append(
                        f'Serial {guard_serial} esta na porta 0/{port} como ONU ID '
                        f'{by_sn[guard_serial]}, nao como ID {onu_id}. Delete nao executado.'
                    )
                    continue
            send.append(command)
            continue
        send.append(command)
    return send, notes


def _2flex_commands_change_onus(commands: list[str]) -> bool:
    blob = '\n'.join(commands)
    return bool(_2FLEX_ADD_CMD_RE.search(blob) or _2FLEX_DEL_CMD_RE.search(blob))


def save_2flex_config(conn: dict[str, Any]) -> str:
    """Grava a running-config na flash. Falha de save nao desfaz a ONU."""
    try:
        output = run_2flex_commands(
            conn['host'],
            int(conn['port']),
            conn['username'],
            conn['password'],
            ['write file'],
            enable_password=conn.get('enable_password'),
        )
    except TelnetError as exc:
        logger.warning('2Flex write file: %s', exc)
        return f'\nwrite file falhou: {exc}'
    if '[Success]' not in output and 'success' not in output.lower():
        logger.warning('2Flex write file sem confirmacao de sucesso')
    return '\n' + output


_2FLEX_RX_POWER_RE = re.compile(r'Rx Optical Power\s*\(\s*dBm\s*\)\s*:\s*(-?\d+(?:\.\d+)?)', re.I)
_2FLEX_OLT_RX_POWER_RE = re.compile(
    r'Olt Rx Optical Power\s*\(\s*dBm\s*\)\s*:\s*(-?\d+(?:\.\d+)?)',
    re.I,
)
_2FLEX_TX_POWER_RE = re.compile(r'Tx Optical Power\s*\(\s*dBm\s*\)\s*:\s*(-?\d+(?:\.\d+)?)', re.I)
_2FLEX_RUN_STATE_RE = re.compile(r'Run state\s*:\s*(\S+)', re.I)


def validate_2flex_onu_target(data: dict[str, Any]) -> dict[str, Any]:
    """Conexao + alvo ONU (slot/porta/onu_id) para consulta de sinal 2Flex."""
    conn = validate_2flex_connection(data)
    missing = [f for f in ('slot', 'pon_port', 'onu_id') if data.get(f) in (None, '')]
    if missing:
        raise ValueError(f'Campos obrigatorios ausentes: {", ".join(missing)}')
    slot = int(data['slot'])
    pon_port = int(data['pon_port'])
    onu_id = int(data['onu_id'])
    if pon_port < 1 or onu_id < 1:
        raise ValueError('pon_port e onu_id devem ser >= 1')
    return {**conn, 'slot': slot, 'pon_port': pon_port, 'onu_id': onu_id}


def get_2flex_onu_signal(target: dict[str, Any]) -> dict[str, Any]:
    """Consulta transceiver + estado da ONU 2Flex via Telnet.

    Comandos homologados:
      show onu optical-transceiver {slot}/{port}:{onu_id}
      conf t / interface gpon 0/{port} / show onuinfo gpon onu {onu_id}
    """
    slot = int(target['slot'])
    pon_port = int(target['pon_port'])
    onu_id = int(target['onu_id'])
    cmd_optic = f'show onu optical-transceiver {slot}/{pon_port}:{onu_id}'
    commands = [
        cmd_optic,
        'conf t',
        f'interface gpon 0/{pon_port}',
        f'show onuinfo gpon onu {onu_id}',
        'quit',
    ]
    output = run_2flex_commands(
        target['host'],
        int(target['port']),
        target['username'],
        target['password'],
        commands,
        enable_password=target.get('enable_password'),
    )

    optic_seg = _extract_command_output(output, cmd_optic) or output
    onu_rx = None
    olt_rx = None
    onu_tx = None
    m = _2FLEX_RX_POWER_RE.search(optic_seg)
    if m:
        onu_rx = float(m.group(1))
    m = _2FLEX_OLT_RX_POWER_RE.search(optic_seg)
    if m:
        olt_rx = float(m.group(1))
    m = _2FLEX_TX_POWER_RE.search(optic_seg)
    if m:
        onu_tx = float(m.group(1))

    run_state = None
    m = _2FLEX_RUN_STATE_RE.search(output)
    if m:
        run_state = m.group(1).strip().lower()

    online = onu_rx is not None or run_state == 'online'
    return {
        'olt_rx_dbm': olt_rx,
        'onu_rx_dbm': onu_rx,
        'onu_tx_dbm': onu_tx,
        'admin_state': None,
        'omcc_state': None,
        'phase_state': run_state,
        'online': online,
        'output': output,
    }


def test_parks_connection(host: str, port: int, username: str, password: str) -> str:
    session = TelnetSession(host, port)
    try:
        logger.info('Test Telnet Parks host=%s port=%s user=%s', host, port, username)
        session.connect()
        session.login(username, password)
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

ZTE_SERIAL_RE = re.compile(r'^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$')
# Linha tipica do running-config: "onu 1 type ZTE-F600 sn FHTT6A9DD578"
ZTE_PORT_ONU_RE = re.compile(
    r'^onu\s+(\d+)\s+type\s+(\S+)\s+sn\s+(\S+)',
    re.IGNORECASE,
)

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
            f'Serial ZTE invalido: "{value}". Formato esperado: 4 caracteres (letras ou numeros) '
            '+ 8 hexadecimais (ex: ZTEGD1AC84C0 ou DD72E66F7D68).'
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
    marker = f'[[CMD]] {command}\n'
    idx = full.find(marker)
    if idx == -1:
        # Compat com sessoes/logs antigos que usavam ">> cmd"
        legacy = f'>> {command}\n'
        idx = full.find(legacy)
        if idx == -1:
            return ''
        marker = legacy
    start = idx + len(marker)
    nxt = full.find('\n[[CMD]] ', start)
    if nxt == -1:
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


def _zte_uncfg_header_spans(header_line: str) -> list[tuple[str, int, int | None]] | None:
    """Colunas de 'show pon onu uncfg' a partir do cabecalho OltIndex/Model/SN/PW."""
    lowered = header_line.lower()
    wanted = (
        ('oltindex', 'oltIndex'),
        ('model', 'model'),
        ('sn', 'sn'),
        ('pw', 'pw'),
    )
    found: list[tuple[str, int]] = []
    cursor = 0
    for needle, field in wanted:
        idx = lowered.find(needle, cursor)
        if idx == -1:
            if field in ('oltIndex', 'sn'):
                return None
            continue
        found.append((field, idx))
        cursor = idx + len(needle)
    spans: list[tuple[str, int, int | None]] = []
    for i, (field, start) in enumerate(found):
        end = found[i + 1][1] if i + 1 < len(found) else None
        spans.append((field, start, end))
    return spans


def _slice_uncfg_span(line: str, start: int, end: int | None) -> str:
    if start >= len(line):
        return ''
    chunk = line[start:] if end is None else line[start:end]
    return chunk.strip()


def _uncfg_from_tokens(parts: list[str]) -> dict[str, str] | None:
    """
    Modelo com espaco (ex: 'SH-910 MiniV1.2') quebra o split posicional.
    O serial ZTE e o token de 4 caracteres (letras ou numeros) + 8 hex; o modelo e o que fica entre o indice e o serial.
    """
    if not parts or not parts[0].startswith('gpon-olt_'):
        return None
    olt_index = parts[0]
    serial_at = None
    for i, token in enumerate(parts[1:], start=1):
        if ZTE_SERIAL_RE.match(token):
            serial_at = i
            break
    if serial_at is not None:
        return {
            'oltIndex': olt_index,
            'model': ' '.join(parts[1:serial_at]).strip(),
            'sn': parts[serial_at],
        }
    if len(parts) >= 3:
        return {'oltIndex': olt_index, 'model': parts[1], 'sn': parts[2]}
    return None


def _parse_zte_uncfg(segment: str) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    spans: list[tuple[str, int, int | None]] | None = None
    for raw_line in segment.splitlines():
        stripped = raw_line.strip()
        if not stripped or stripped.startswith(('>>', '[[CMD]]', '%', '#')):
            continue
        if set(stripped) <= {'-', '='}:
            continue
        if spans is None and 'oltindex' in stripped.lower() and re.search(r'\bsn\b', stripped, re.I):
            spans = _zte_uncfg_header_spans(raw_line.rstrip('\r'))
            if spans is None:
                spans = _zte_uncfg_header_spans(stripped)
            continue
        if 'gpon-olt_' not in stripped:
            continue

        parsed: dict[str, str] | None = None
        if spans:
            fields = {
                name: _slice_uncfg_span(raw_line.rstrip('\r'), start, end)
                for name, start, end in spans
            }
            olt_index = fields.get('oltIndex', '')
            sn = fields.get('sn', '')
            if olt_index.startswith('gpon-olt_') and sn and ZTE_SERIAL_RE.match(sn):
                parsed = {
                    'oltIndex': olt_index,
                    'model': fields.get('model', ''),
                    'sn': sn,
                }
        if parsed is None:
            parsed = _uncfg_from_tokens(stripped.split())
        if parsed and parsed.get('sn'):
            results.append(parsed)
    return results


def _parse_zte_port_onus(segment: str) -> list[dict[str, Any]]:
    """Extrai ONUs autorizadas de 'show running-config interface gpon-olt_...'."""
    results: list[dict[str, Any]] = []
    for line in segment.splitlines():
        match = ZTE_PORT_ONU_RE.match(line.strip())
        if not match:
            continue
        results.append({
            'onu_id': int(match.group(1)),
            'onu_type': match.group(2),
            'serial_number': match.group(3).upper(),
        })
    return results


def _zte_next_free_id(occupied: set[int]) -> int | None:
    for candidate in range(1, 129):
        if candidate not in occupied:
            return candidate
    return None


def _zte_find_by_id(onus: list[dict[str, Any]], onu_id: int) -> dict[str, Any] | None:
    for item in onus:
        if int(item['onu_id']) == int(onu_id):
            return item
    return None


def _zte_find_by_serial(onus: list[dict[str, Any]], serial: str) -> dict[str, Any] | None:
    wanted = serial.strip().upper()
    for item in onus:
        if str(item['serial_number']).upper() == wanted:
            return item
    return None


def get_zte_port_onus(conn: dict[str, Any], slot: int, pon_port: int) -> dict[str, Any]:
    cmd = f'show running-config interface gpon-olt_1/{slot}/{pon_port}'
    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        [cmd],
    )
    onus = _parse_zte_port_onus(_extract_command_output(output, cmd))
    occupied = {int(item['onu_id']) for item in onus}
    next_free = _zte_next_free_id(occupied)
    return {
        'slot': slot,
        'pon_port': pon_port,
        'onus': onus,
        'occupied_ids': sorted(occupied),
        'next_free_id': next_free,
        'output': output,
    }


def _zte_read_port_onus_in_session(
    session: TelnetSession,
    slot: int,
    pon_port: int,
) -> tuple[list[dict[str, Any]], str]:
    """Roda show running-config da porta na sessao aberta e devolve (onus, segmento)."""
    cmd = f'show running-config interface gpon-olt_1/{slot}/{pon_port}'
    session.write_line(cmd)
    session._read_until(('#', '>'), 20.0)
    segment = _extract_command_output(session.output, cmd)
    return _parse_zte_port_onus(segment), segment


def run_zte_provision_guarded(base: dict[str, Any]) -> str:
    """Provisiona ONU ZTE so apos validar que o onu_id nao sobrescreve outro serial."""
    slot = int(base['slot'])
    pon_port = int(base['pon_port'])
    onu_id = int(base['onu_id'])
    serial = str(base['serial_number']).strip().upper()

    session = TelnetSession(base['host'], int(base['port']))
    try:
        logger.info(
            'Telnet ZTE provision-guarded host=%s port=%s user=%s onu=%s/%s:%s sn=%s',
            base['host'], base['port'], base['username'], slot, pon_port, onu_id, serial,
        )
        session.connect()
        session.login(base['username'], base['password'])
        session.write_line('terminal length 0')
        session._read_until(('#', '>'), 12.0)

        onus, _ = _zte_read_port_onus_in_session(session, slot, pon_port)
        occupied = {int(item['onu_id']) for item in onus}
        next_free = _zte_next_free_id(occupied)
        by_id = _zte_find_by_id(onus, onu_id)
        by_sn = _zte_find_by_serial(onus, serial)

        if by_sn is not None and int(by_sn['onu_id']) != onu_id:
            raise TelnetError(
                f'Serial {serial} ja esta autorizado nesta porta como ONU ID {by_sn["onu_id"]}. '
                f'Use esse ID ou remova a ONU antes de liberar em outro ID.'
            )
        if by_id is not None and str(by_id['serial_number']).upper() != serial:
            hint = f' Proximo ID livre: {next_free}.' if next_free else ''
            raise TelnetError(
                f'ONU ID {onu_id} na porta 1/{slot}/{pon_port} ja esta ocupado pelo serial '
                f'{by_id["serial_number"]} (tipo {by_id["onu_type"]}). '
                f'Liberacao bloqueada para nao remover outra ONU.{hint}'
            )

        commands = build_zte_provision_commands(base)
        for command in commands:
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

        session.write_line('disable')
        session._read_until(('>',), 5.0)
        session.write_line('exit')
        return session.output
    finally:
        session.close()


def run_zte_remove_guarded(target: dict[str, Any], expected_serial: str) -> tuple[str, bool]:
    """
    Remove ONU ZTE somente se o onu_id na porta tiver o serial esperado.
    Retorna (output, removed) — removed=False quando a ONU ja nao existia (idempotente).
    """
    slot = int(target['slot'])
    pon_port = int(target['pon_port'])
    onu_id = int(target['onu_id'])
    serial = validate_zte_serial(expected_serial)

    session = TelnetSession(target['host'], int(target['port']))
    try:
        logger.info(
            'Telnet ZTE remove-guarded host=%s port=%s user=%s onu=%s/%s:%s sn=%s',
            target['host'], target['port'], target['username'], slot, pon_port, onu_id, serial,
        )
        session.connect()
        session.login(target['username'], target['password'])
        session.write_line('terminal length 0')
        session._read_until(('#', '>'), 12.0)

        onus, _ = _zte_read_port_onus_in_session(session, slot, pon_port)
        by_id = _zte_find_by_id(onus, onu_id)
        by_sn = _zte_find_by_serial(onus, serial)

        def _logout_and_return(removed: bool) -> tuple[str, bool]:
            session.write_line('disable')
            session._read_until(('>',), 5.0)
            session.write_line('exit')
            return session.output, removed

        if by_sn is not None and int(by_sn['onu_id']) != onu_id:
            # Serial existe na porta, mas sob outro ID — nao apagar o ID errado.
            raise TelnetError(
                f'Serial {serial} esta autorizado nesta porta como ONU ID {by_sn["onu_id"]}, '
                f'nao como ID {onu_id}. Remocao bloqueada — corrija o ONU ID no contrato.'
            )

        if by_id is None:
            # ID livre e serial ausente: ja removida na OLT — idempotente.
            logger.info(
                'Remove ZTE idempotente: ONU %s/%s:%s sn=%s ja ausente na OLT',
                slot, pon_port, onu_id, serial,
            )
            return _logout_and_return(False)

        if str(by_id['serial_number']).upper() != serial:
            # ID reutilizado por outra ONU; o serial do contrato JA NAO esta na OLT.
            # Nao executar "no onu" (apagaria o cliente atual). Sincroniza como ausente.
            logger.info(
                'Remove ZTE sync-only: contrato sn=%s ausente; ID %s/%s:%s agora e %s',
                serial, slot, pon_port, onu_id, by_id['serial_number'],
            )
            return _logout_and_return(False)

        commands = build_zte_remove_commands(target)
        for command in commands:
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

        return _logout_and_return(True)
    finally:
        session.close()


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


# Cache simples de onu-types (mudam raro na OLT). Chave: host:port
_ZTE_ONU_TYPES_CACHE: dict[str, tuple[float, list[dict[str, str]]]] = {}
_ZTE_ONU_TYPES_TTL_SEC = 900  # 15 min


def _zte_onu_types_cache_key(conn: dict[str, Any]) -> str:
    return f"{conn['host']}:{conn['port']}"


def get_zte_onu_types(conn: dict[str, Any], *, use_cache: bool = True) -> dict[str, Any]:
    cache_key = _zte_onu_types_cache_key(conn)
    now = time.time()
    if use_cache and cache_key in _ZTE_ONU_TYPES_CACHE:
        cached_at, cached_types = _ZTE_ONU_TYPES_CACHE[cache_key]
        if now - cached_at < _ZTE_ONU_TYPES_TTL_SEC:
            return {'onu_types': cached_types, 'output': '', 'cached': True}

    cmd = build_zte_onu_types_command()
    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        [cmd],
    )
    onu_types = _parse_zte_onu_types(_extract_command_output(output, cmd))
    _ZTE_ONU_TYPES_CACHE[cache_key] = (now, onu_types)
    return {'onu_types': onu_types, 'output': output, 'cached': False}


def get_zte_provision_context(conn: dict[str, Any], slot: int, pon_port: int) -> dict[str, Any]:
    """
    Uma unica sessao Telnet: tipos de ONU + ONUs autorizadas da porta.
    Usado pelo formulario de liberacao para evitar 2 logins (~2x o tempo).
    """
    cache_key = _zte_onu_types_cache_key(conn)
    now = time.time()
    cached_types: list[dict[str, str]] | None = None
    if cache_key in _ZTE_ONU_TYPES_CACHE:
        cached_at, types = _ZTE_ONU_TYPES_CACHE[cache_key]
        if now - cached_at < _ZTE_ONU_TYPES_TTL_SEC:
            cached_types = types

    cmd_port = f'show running-config interface gpon-olt_1/{slot}/{pon_port}'
    commands = [cmd_port]
    cmd_types = build_zte_onu_types_command()
    if cached_types is None:
        commands.insert(0, cmd_types)

    output = run_zte_commands(
        conn['host'],
        conn['port'],
        conn['username'],
        conn['password'],
        commands,
    )

    if cached_types is None:
        onu_types = _parse_zte_onu_types(_extract_command_output(output, cmd_types))
        _ZTE_ONU_TYPES_CACHE[cache_key] = (now, onu_types)
        types_cached = False
    else:
        onu_types = cached_types
        types_cached = True

    onus = _parse_zte_port_onus(_extract_command_output(output, cmd_port))
    occupied = {int(item['onu_id']) for item in onus}
    next_free = _zte_next_free_id(occupied)
    return {
        'slot': slot,
        'pon_port': pon_port,
        'onu_types': onu_types,
        'onu_types_cached': types_cached,
        'onus': onus,
        'occupied_ids': sorted(occupied),
        'next_free_id': next_free,
        'output': output,
    }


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
        elif vendor == '2flex':
            conn = validate_2flex_connection(payload)
            output = test_2flex_connection(
                conn['host'],
                conn['port'],
                conn['username'],
                conn['password'],
                conn.get('enable_password'),
            )
        else:
            raise ValueError(
                f'vendor nao suportado: "{vendor}". Use "parks", "zte" ou "2flex".'
            )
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
            # Guard na mesma sessao Telnet: bloqueia sobrescrita de outro serial no mesmo onu_id.
            output = run_zte_provision_guarded(base)
            hard_error = _detect_zte_error(output)
            succeeded = hard_error is None
            return jsonify({
                'success': succeeded,
                'output': output,
                'error': hard_error,
            })
        elif vendor == '2flex':
            conn = validate_2flex_connection(payload)
            commands = _normalize_2flex_commands(payload.get('commands') or [])
            commands, notes = prepare_2flex_commands(conn, commands)
            output = run_2flex_commands(
                conn['host'],
                int(conn['port']),
                conn['username'],
                conn['password'],
                commands,
                enable_password=conn.get('enable_password'),
            )
            hard_error = _detect_2flex_error(output)
            if notes:
                output += '\n' + '\n'.join(notes)
            if hard_error is None and _2flex_commands_change_onus(commands):
                output += save_2flex_config(conn)
            return jsonify({
                'success': hard_error is None,
                'output': output,
                'error': hard_error,
            })
        else:
            raise ValueError(f'vendor nao suportado: "{vendor}". Use "parks", "zte" ou "2flex".')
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
            expected_serial = payload.get('serial_number')
            if expected_serial in (None, ''):
                raise ValueError(
                    'serial_number e obrigatorio na remocao ZTE (guarda anti-colisao de ONU ID)'
                )
            output, removed = run_zte_remove_guarded(base, str(expected_serial))
            hard_error = _detect_zte_error(output)
            succeeded = hard_error is None
            return jsonify({
                'success': succeeded,
                'output': output,
                'error': hard_error,
                'removed': removed if succeeded else False,
                'already_absent': succeeded and not removed,
            })
        elif vendor == '2flex':
            conn = validate_2flex_connection(payload)
            commands = _normalize_2flex_commands(payload.get('commands') or [])
            commands, notes = prepare_2flex_commands(conn, commands)
            output = run_2flex_commands(
                conn['host'],
                int(conn['port']),
                conn['username'],
                conn['password'],
                commands,
                enable_password=conn.get('enable_password'),
            )
            hard_error = _detect_2flex_error(output)
            if notes:
                output += '\n' + '\n'.join(notes)
            if hard_error is None and _2flex_commands_change_onus(commands):
                output += save_2flex_config(conn)
            return jsonify({
                'success': hard_error is None,
                'output': output,
                'error': hard_error,
            })
        else:
            raise ValueError(f'vendor nao suportado: "{vendor}". Use "parks", "zte" ou "2flex".')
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
        if vendor == 'zte':
            target = validate_zte_onu_target(payload)
            result = get_zte_onu_signal(target)
        elif vendor == '2flex':
            target = validate_2flex_onu_target(payload)
            result = get_2flex_onu_signal(target)
        else:
            return jsonify({
                'success': False,
                'error': f'/onu-signal nao implementado para vendor "{vendor}"',
            }), 400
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
        if vendor == 'zte':
            conn = validate_zte_connection(payload)
            result = get_zte_uncfg_onus(conn)
        elif vendor == '2flex':
            conn = validate_2flex_connection(payload)
            result = get_2flex_autofind_onus(conn)
        else:
            return jsonify({
                'success': False,
                'error': f'/uncfg-onus nao implementado para vendor "{vendor}"',
            }), 400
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


@app.route('/pon-onus', methods=['POST'])
def pon_onus():
    """Lista ONUs autorizadas em uma porta PON + proximo ID livre (ZTE / 2Flex)."""
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if payload.get('slot') in (None, '') or payload.get('pon_port') in (None, ''):
            raise ValueError('Campos obrigatorios ausentes: slot, pon_port')
        slot = int(payload['slot'])
        pon_port = int(payload['pon_port'])
        if vendor == 'zte':
            conn = validate_zte_connection(payload)
            result = get_zte_port_onus(conn, slot, pon_port)
        elif vendor == '2flex':
            conn = validate_2flex_connection(payload)
            result = get_2flex_port_onus(conn, slot, pon_port)
        else:
            return jsonify({
                'success': False,
                'error': f'/pon-onus nao implementado para vendor "{vendor}"',
            }), 400
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('pon-onus rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('pon-onus Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('pon-onus erro inesperado')
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/provision-context', methods=['POST'])
def provision_context():
    """Uma sessao: onu-types + IDs ocupados da porta (formulario de liberacao ZTE)."""
    try:
        payload = require_json()
        vendor = str(payload.get('vendor', '')).strip().lower()
        if vendor != 'zte':
            return jsonify({
                'success': False,
                'error': f'/provision-context nao implementado para vendor "{vendor}"',
            }), 400
        conn = validate_zte_connection(payload)
        if payload.get('slot') in (None, '') or payload.get('pon_port') in (None, ''):
            raise ValueError('Campos obrigatorios ausentes: slot, pon_port')
        slot = int(payload['slot'])
        pon_port = int(payload['pon_port'])
        result = get_zte_provision_context(conn, slot, pon_port)
        return jsonify({'success': True, 'error': None, **result})
    except ValueError as exc:
        logger.warning('provision-context rejeitado: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 400
    except TelnetError as exc:
        logger.error('provision-context Telnet: %s', exc)
        return jsonify({'success': False, 'error': str(exc)}), 502
    except Exception as exc:
        logger.exception('provision-context erro inesperado')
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
    host = os.environ.get('OLT_SERVICE_HOST', '127.0.0.1')
    app.run(host=host, port=PORT, debug=False)
