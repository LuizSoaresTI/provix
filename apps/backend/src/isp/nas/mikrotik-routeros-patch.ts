/**
 * node-routeros lanca RosException fora da Promise do write(), derrubando o processo Node (502).
 * - Channel.onUnknown (!empty)
 * - Receiver.sendTagData (UNREGISTEREDTAG apos resposta orfa)
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Channel } = require('node-routeros/dist/Channel') as {
  Channel: {
    prototype: {
      onUnknown: (reply: unknown) => void;
    };
  };
};

function replyToText(reply: unknown): string {
  if (typeof reply === 'string') return reply;
  if (typeof reply === 'object' && reply !== null && 'word' in reply) {
    return String((reply as { word?: string }).word ?? '');
  }
  return JSON.stringify(reply ?? '');
}

Channel.prototype.onUnknown = function onUnknownPatched(this: {
  emit: (event: string, payload?: unknown) => void;
}, reply: unknown) {
  const detail = replyToText(reply);
  // RouterOS envia !empty quando um print nao retorna registros — nao e erro.
  if (detail === '!empty' || detail.endsWith('!empty')) {
    this.emit('done', []);
    return;
  }
  this.emit('trap', {
    message: `Resposta inesperada do Mikrotik (${detail})`,
  });
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Receiver } = require('node-routeros/dist/connector/Receiver') as {
  Receiver: {
    prototype: {
      sendTagData: (currentTag: string) => void;
      cleanUp: () => void;
      tags: Map<string, { callback: (packet: unknown) => void }>;
      currentPacket: unknown[];
    };
  };
};

Receiver.prototype.sendTagData = function sendTagDataPatched(this: {
  tags: Map<string, { callback: (packet: unknown) => void }>;
  currentPacket: unknown[];
  cleanUp: () => void;
}, currentTag: string) {
  const tag = this.tags.get(currentTag);
  if (tag) {
    tag.callback(this.currentPacket);
  }
  this.cleanUp();
};

/**
 * Depois do login, um timeout do socket (SOCKTMOUT) emite 'error' no RouterOSAPI.
 * Sem listener, o Node encerra o processo inteiro e o painel de todos os provedores zera.
 * O timeout fica só naquela consulta ao roteador.
 */
type MikrotikApi = NodeJS.EventEmitter & {
  listenerCount?: (event: string) => number;
};

function mensagemErroMikrotik(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message?: string }).message || err);
  }
  return String(err ?? 'erro');
}

function erroDeTimeoutMikrotik(err: unknown): boolean {
  const errno = err && typeof err === 'object' && 'errno' in err
    ? String((err as { errno?: string }).errno || '')
    : '';
  const message = mensagemErroMikrotik(err);
  return errno === 'SOCKTMOUT' || message.includes('Timed out');
}

function registrarErroDeSocket(api: MikrotikApi): void {
  api.on('error', (err: unknown) => {
    console.error(
      `[mikrotik] erro de socket absorvido para nao derrubar a API: ${mensagemErroMikrotik(err)}`,
    );
  });
}

const apiModule = require('node-routeros/dist/RouterOSAPI') as {
  RouterOSAPI: new (...args: unknown[]) => MikrotikApi;
};

const OriginalRouterOSAPI = apiModule.RouterOSAPI;

const originalEmit = OriginalRouterOSAPI.prototype.emit;
OriginalRouterOSAPI.prototype.emit = function emitSemDerrubarProcesso(
  this: MikrotikApi,
  event: string,
  ...args: unknown[]
) {
  if (event === 'error' && this.listenerCount?.('error') === 0) {
    console.error(
      `[mikrotik] erro de socket absorvido para nao derrubar a API: ${mensagemErroMikrotik(args[0])}`,
    );
    return false;
  }
  return originalEmit.call(this, event, ...args);
};

function RouterOSAPIComRedeSegura(...args: unknown[]) {
  const api = new OriginalRouterOSAPI(...args);
  registrarErroDeSocket(api);
  return api;
}
RouterOSAPIComRedeSegura.prototype = OriginalRouterOSAPI.prototype;
apiModule.RouterOSAPI = RouterOSAPIComRedeSegura as unknown as typeof OriginalRouterOSAPI;

process.on('uncaughtException', (err: unknown) => {
  if (!erroDeTimeoutMikrotik(err)) {
    console.error(err);
    process.exit(1);
  }
  console.error(
    `[mikrotik] timeout contido, API permanece no ar: ${mensagemErroMikrotik(err)}`,
  );
});
