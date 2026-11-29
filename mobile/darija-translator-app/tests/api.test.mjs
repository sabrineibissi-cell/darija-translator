import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { basicAuthHeader, normalizeBaseUrl, testConnection, translate, TranslatorError, utf8ToBase64 } from '../src/api.js';

const require = createRequire(import.meta.url);
const { start, requests } = require('./mock-server.cjs');

const PORT = 18085;
const good = { serverUrl: `http://127.0.0.1:${PORT}/translator/api`, username: 'sabrine', password: 'Translator#2026' };
let server;

before(async () => {
  server = await start(PORT);
});
after(() => {
  server.close();
  server.closeAllConnections?.();
});
beforeEach(() => {
  requests.length = 0;
});

async function rejects(promise, code, messagePart, status) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof TranslatorError, `TranslatorError attendue, reçu : ${error}`);
    assert.equal(error.code, code);
    if (messagePart) assert.match(error.message, new RegExp(messagePart));
    if (status !== undefined) assert.equal(error.status, status);
    return true;
  });
}

test('utf8ToBase64 est identique à Buffer pour toutes les longueurs et tous les alphabets', () => {
  for (const text of ['', 'a', 'ab', 'abc', 'abcd', 'Pä55wörd', 'مرحبا بالعالم', 'sabrine:Translator#2026', '😀 emoji', 'é'.repeat(7)]) {
    assert.equal(utf8ToBase64(text), Buffer.from(text, 'utf8').toString('base64'), `texte : ${text}`);
  }
});

test('basicAuthHeader et normalizeBaseUrl', () => {
  assert.equal(basicAuthHeader('sabrine', 'Pä55wörd'), 'Basic ' + Buffer.from('sabrine:Pä55wörd', 'utf8').toString('base64'));
  assert.equal(normalizeBaseUrl('  http://x/api///  '), 'http://x/api');
});

test('traduction réussie', async () => {
  assert.equal(await translate('Hello world', '', good), 'دارجة: Hello world');
});

test('URL avec slash final', async () => {
  assert.equal(await translate('Hi', '', { ...good, serverUrl: good.serverUrl + '/' }), 'دارجة: Hi');
});

test('langue source envoyée, null si absente', async () => {
  assert.equal(await translate('Bonjour', 'French', good), 'دارجة(French): Bonjour');
  assert.equal(JSON.parse(requests.at(-1).body).sourceLang, 'French');
  await translate('Bonjour', '', good);
  assert.equal(JSON.parse(requests.at(-1).body).sourceLang, null);
});

test('texte arabe et accentué préservé', async () => {
  const text = 'Où est la gare ? مرحبا';
  assert.equal(await translate(text, '', good), `دارجة: ${text}`);
});

test('identifiants accentués envoyés en UTF-8', async () => {
  await translate('Hello', '', { ...good, password: 'Pä55wörd' });
  assert.equal(requests.at(-1).auth, 'Basic ' + Buffer.from('sabrine:Pä55wörd', 'utf8').toString('base64'));
});

test('texte vide, trop long et identifiants manquants : refusés sans requête', async () => {
  await rejects(translate('   ', '', good), 'EMPTY');
  await rejects(translate(null, '', good), 'EMPTY');
  await rejects(translate('a'.repeat(5001), '', good), 'TOO_LONG', 'trop long');
  await rejects(translate('Hello', '', { ...good, username: '' }), 'NO_CREDENTIALS');
  await rejects(translate('Hello', '', { ...good, password: '' }), 'NO_CREDENTIALS');
  assert.equal(requests.length, 0);
});

test('mauvais mot de passe : 401', async () => {
  await rejects(translate('Hello', '', { ...good, password: 'faux' }), 'AUTH', 'Identifiants incorrects', 401);
});

test('erreur du LLM : message du serveur', async () => {
  await rejects(translate('FAIL please', '', good), 'SERVER', 'Translation failed', 502);
});

test("page d'erreur HTML : message générique", async () => {
  await rejects(translate('HTMLERR', '', good), 'SERVER', 'HTTP 500', 500);
});

test('réponse 200 invalide', async () => {
  await rejects(translate('BADJSON', '', good), 'SERVER', 'inattendue', 200);
});

test('mauvaise URL : 404', async () => {
  await rejects(translate('Hello', '', { ...good, serverUrl: good.serverUrl + '/oups' }), 'SERVER', '404', 404);
});

test('serveur injoignable', async () => {
  await rejects(translate('Hello', '', { ...good, serverUrl: 'http://127.0.0.1:9/translator/api' }), 'NETWORK', 'Impossible de joindre');
});

test('délai dépassé', async () => {
  await rejects(translate('SLOW', '', good, { timeoutMs: 200 }), 'TIMEOUT', 'trop de temps');
});

test('testConnection : succès, sans appeler le LLM', async () => {
  assert.match(await testConnection(good), /Connexion réussie/);
  assert.deepEqual(requests.map((r) => `${r.method} ${r.url}`), [
    'GET /translator/api/translate/health',
    'POST /translator/api/translate',
  ]);
});

test('testConnection : mauvais identifiants, mauvaise URL, serveur arrêté', async () => {
  await rejects(testConnection({ ...good, password: 'faux' }), 'AUTH', 'identifiants incorrects', 401);
  await rejects(testConnection({ ...good, serverUrl: good.serverUrl + '/oups' }), 'SERVER', 'URL semble incorrecte', 404);
  await rejects(testConnection({ ...good, serverUrl: 'http://127.0.0.1:9/translator/api' }), 'NETWORK');
});
