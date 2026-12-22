import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { getDbConnection } from './db';

/**
 * Le vrai mysql2 face à un faux MySQL 8.4 qui vient de redémarrer : son cache
 * de mots de passe est vide, il exige l'authentification complète de
 * `caching_sha2_password`, donc l'échange de sa clé publique. mysql2 3.27 le
 * refuse sans `allowPublicKeyRetrieval` : un bump de dépendance pouvait couper
 * tous les partages en prod, tests au vert.
 */
const SALT = Buffer.from('0123456789abcdefghij');
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

let server: Server;
let received = '';

const packet = (seq: number, body: Buffer) =>
  Buffer.concat([Buffer.from([body.length & 255, body.length >> 8, 0, seq]), body]);

function greet(socket: Socket) {
  // Capacités : LONG_PASSWORD, CONNECT_WITH_DB, PROTOCOL_41, SECURE_CONNECTION, PLUGIN_AUTH.
  const caps = 0x1 | 0x8 | 0x200 | 0x8000 | 0x80000;
  const head = Buffer.from('\x0a8.4.0\0', 'latin1');
  const mid = Buffer.alloc(18);
  mid.writeUInt16LE(caps & 0xffff, 0);
  mid.writeUInt8(255, 2);
  mid.writeUInt16LE(2, 3);
  mid.writeUInt16LE(caps >>> 16, 5);
  mid.writeUInt8(21, 7);
  const body = [head, Buffer.alloc(4, 1), SALT.subarray(0, 8), Buffer.from([0]), mid];
  body.push(SALT.subarray(8), Buffer.from('\0caching_sha2_password\0', 'latin1'));
  socket.write(packet(0, Buffer.concat(body)));
}

function serve(socket: Socket) {
  let step = 0;
  socket.on('error', () => {});
  socket.on('data', (data: Buffer) => {
    const seq = data[3] + 1;
    step += 1;
    if (step === 1) {
      socket.write(packet(seq, Buffer.from([1, 4]))); // authentification complète exigée
    } else if (step === 2) {
      expect(data[4]).toBe(2); // le client demande la clé
      const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
      socket.write(packet(seq, Buffer.concat([Buffer.from([1]), Buffer.from(pem)])));
    } else if (step === 3) {
      const clear = privateDecrypt(
        { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING },
        data.subarray(4),
      );
      received = Buffer.from(clear.map((b, i) => b ^ SALT[i % SALT.length])).toString();
      socket.write(packet(seq, Buffer.from([0, 0, 0, 2, 0, 0, 0])));
    } else socket.end();
  });
  greet(socket);
}

afterEach(() => {
  vi.unstubAllEnvs();
  server.close();
});

it('se connecte à un MySQL 8.4 au cache d’authentification vide, sans TLS', async () => {
  server = createServer(serve);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  vi.stubEnv('DB_HOST', '127.0.0.1');
  vi.stubEnv('DB_PORT', String((server.address() as AddressInfo).port));
  vi.stubEnv('DB_USER', 'app');
  vi.stubEnv('DB_PASSWORD', 'secret-de-test');
  vi.stubEnv('DB_NAME', 'partage');
  const conn = await getDbConnection();
  expect(conn).not.toBeNull();
  expect(received).toBe('secret-de-test\0');
  await conn!.end();
});
