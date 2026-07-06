/**
 * node-routeros lanca RosException em Channel.onUnknown fora da Promise do write(),
 * derrubando o processo Node (502 no Apache). Converte !empty/unknown em trap rejeitavel.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Channel } = require('node-routeros/dist/Channel') as {
  Channel: {
    prototype: {
      onUnknown: (reply: unknown) => void;
    };
  };
};

Channel.prototype.onUnknown = function onUnknownPatched(this: {
  emit: (event: string, payload?: unknown) => void;
}, reply: unknown) {
  const detail =
    typeof reply === 'object' && reply !== null
      ? JSON.stringify(reply)
      : String(reply ?? '!empty');
  this.emit('trap', {
    message: `Resposta inesperada do Mikrotik (${detail})`,
  });
};
