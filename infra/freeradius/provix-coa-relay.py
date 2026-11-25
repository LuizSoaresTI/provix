#!/usr/bin/env python3
"""Recebe Disconnect do backend e envia pelo radclient deste host.

A NE20 so responde CoA/Disconnect cuja origem e o IP do FreeRADIUS.
O pod em producao sai por outro IP e a requisicao estoura o tempo.
"""

import hmac
import json
import os
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BIND = os.environ.get("COA_RELAY_BIND", "10.10.10.6")
PORT = int(os.environ.get("COA_RELAY_PORT", "8765"))
TOKEN = os.environ.get("COA_RELAY_TOKEN", "")
CONTAINER = os.environ.get("COA_RELAY_RADCLIENT_CONTAINER", "freeradius-carlos-net")
ALLOWED = {"User-Name", "NAS-IP-Address", "Acct-Session-Id", "Framed-IP-Address"}


def ipv4(value: str) -> bool:
    parts = str(value or "").split(".")
    if len(parts) != 4:
        return False
    for part in parts:
        if not part.isdigit() or int(part) > 255:
            return False
    return True


def attributes_text(raw) -> str:
    if not isinstance(raw, list) or not raw:
        raise ValueError("attributes ausentes")
    lines = []
    has_user = False
    for item in raw:
        if not isinstance(item, (list, tuple)) or len(item) != 2:
            raise ValueError("atributo invalido")
        name, value = str(item[0]), str(item[1])
        if name not in ALLOWED:
            raise ValueError("atributo nao permitido")
        if any(ch in value for ch in "\r\n\""):
            raise ValueError("valor de atributo invalido")
        if name == "User-Name":
            has_user = True
        lines.append(f'{name} = "{value}"')
    if not has_user:
        raise ValueError("User-Name ausente")
    return "\n".join(lines) + "\n"


def run_radclient(host: str, port: int, secret: str, text: str) -> tuple[str, str]:
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            CONTAINER,
            "radclient",
            "-t",
            "4",
            "-r",
            "1",
            f"{host}:{port}",
            "disconnect",
            secret,
        ],
        input=text,
        text=True,
        capture_output=True,
        timeout=8,
    )
    output = f"{proc.stdout}\n{proc.stderr}"
    if "Disconnect-NAK" in output:
        return "Disconnect-NAK", output
    if "Received Disconnect-ACK" in output:
        return "Disconnect-ACK", output
    tail = " ".join(output.split())[:240] or f"radclient exit {proc.returncode}"
    raise TimeoutError(tail)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        return

    def send_json(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def authorized(self) -> bool:
        header = self.headers.get("Authorization", "")
        if not TOKEN or not header.startswith("Bearer "):
            return False
        got = header[7:].strip().encode()
        return hmac.compare_digest(got, TOKEN.encode())

    def do_POST(self) -> None:
        if self.path.split("?", 1)[0] != "/disconnect":
            self.send_json(404, {"message": "nao encontrado"})
            return
        if not self.authorized():
            self.send_json(401, {"message": "nao autorizado"})
            return
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 8192:
            self.send_json(400, {"message": "corpo invalido"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode())
            host = str(data.get("host") or "")
            port = int(data.get("port") or 0)
            secret = str(data.get("secret") or "")
            text = attributes_text(data.get("attributes"))
        except (ValueError, TypeError, json.JSONDecodeError) as err:
            self.send_json(400, {"message": str(err)})
            return
        if not ipv4(host) or port < 1 or port > 65535 or not secret:
            self.send_json(400, {"message": "destino invalido"})
            return
        try:
            code, _output = run_radclient(host, port, secret, text)
        except TimeoutError as err:
            self.send_json(504, {"message": str(err)})
            return
        except subprocess.TimeoutExpired:
            self.send_json(504, {"message": f"Timeout relay CoA {host}:{port}"})
            return
        except OSError as err:
            self.send_json(502, {"message": str(err)})
            return
        self.send_json(200, {"code": code, "rttMs": 0})


def main() -> None:
    if not TOKEN:
        raise SystemExit("COA_RELAY_TOKEN ausente")
    server = ThreadingHTTPServer((BIND, PORT), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
