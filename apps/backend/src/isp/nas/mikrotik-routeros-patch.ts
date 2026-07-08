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
