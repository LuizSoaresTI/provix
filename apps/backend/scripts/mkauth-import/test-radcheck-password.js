#!/usr/bin/env node
const assert = require('assert');
const { parseRadcheck } = require('./parser');

const rows = [
  { username: 'user1', attribute: 'Cleartext-Password', value: 'abc123xyz', tipo: 'log' },
  { username: 'user1', attribute: 'Framed-Protocol', value: 'PPP', tipo: 'log' },
  { username: 'user1', attribute: 'Simultaneous-Use', value: '1', tipo: 'log' },
  { username: 'user2', attribute: 'Password', value: 'outraSenha', tipo: 'log' },
];

const { passwords } = parseRadcheck(rows);
assert.strictEqual(passwords.get('user1'), 'abc123xyz', 'nao deve sobrescrever com Framed-Protocol/Simultaneous-Use');
assert.strictEqual(passwords.get('user1').length, 9);
assert.strictEqual(passwords.get('user2'), 'outraSenha');
console.log('OK: parseRadcheck password attribute filter');
