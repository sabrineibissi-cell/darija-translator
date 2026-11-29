// Client du service REST translator-service. Aucune dépendance React Native : ce module
// peut être testé directement avec Node (voir tests/api.test.js).

export const DEFAULT_TIMEOUT_MS = 40000; // le LLM peut être lent
export const MAX_TEXT_LENGTH = 5000; // limite appliquée par le serveur

/** Erreur lisible par l'utilisateur. `code` : EMPTY, TOO_LONG, NO_CREDENTIALS, AUTH, NETWORK, TIMEOUT, SERVER. */
export class TranslatorError extends Error {
  constructor(message, code, status = null) {
    super(message);
    this.name = 'TranslatorError';
    this.code = code;
    this.status = status;
  }
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Encode une chaîne en UTF-8 puis en Base64 (btoa() ne gère que le Latin-1). */
export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += BASE64[b0 >> 2];
    out += BASE64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += i + 1 < bytes.length ? BASE64[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)] : '=';
    out += i + 2 < bytes.length ? BASE64[b2 & 63] : '=';
  }
  return out;
}

export function basicAuthHeader(username, password) {
  return 'Basic ' + utf8ToBase64(`${username}:${password}`);
}

export function normalizeBaseUrl(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

/** Envoie la requête ; ne retourne jamais d'erreur réseau brute. */
async function request(settings, path, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl } = {}) {
  const doFetch = fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      Authorization: basicAuthHeader(settings.username, settings.password),
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return await doFetch(normalizeBaseUrl(settings.serverUrl) + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit', // pas de cookies ni de boîte de dialogue d'authentification du navigateur (version web)
      signal: controller.signal,
    });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw new TranslatorError(
        `Le serveur met trop de temps à répondre (plus de ${Math.round(timeoutMs / 1000)} s).`,
        'TIMEOUT'
      );
    }
    throw new TranslatorError(
      "Impossible de joindre le serveur. Vérifiez l'URL (sur téléphone, utilisez l'adresse IP de l'ordinateur et non localhost) et que WildFly est démarré.",
      'NETWORK'
    );
  } finally {
    clearTimeout(timer);
  }
}

async function readServerMessage(response) {
  try {
    const data = await response.json();
    if (data && typeof data.message === 'string') return data.message;
  } catch (_) {
    // corps non JSON (page d'erreur HTML du conteneur)
  }
  return null;
}

function requireCredentials(settings) {
  if (!settings.username || !settings.password) {
    throw new TranslatorError(
      "Renseignez d'abord votre nom d'utilisateur et votre mot de passe dans les paramètres.",
      'NO_CREDENTIALS'
    );
  }
}

/** Traduit `text` en Darija. `sourceLang` : nom de la langue (ex. "English") ou vide pour la détection automatique. */
export async function translate(text, sourceLang, settings, options = {}) {
  const trimmed = (text ?? '').trim();
  if (!trimmed) throw new TranslatorError('Entrez ou dictez un texte à traduire.', 'EMPTY');
  if (trimmed.length > MAX_TEXT_LENGTH) {
    throw new TranslatorError(
      `Le texte est trop long (${trimmed.length} caractères, maximum ${MAX_TEXT_LENGTH}).`,
      'TOO_LONG'
    );
  }
  requireCredentials(settings);

  const response = await request(settings, '/translate', {
    ...options,
    method: 'POST',
    body: { text: trimmed, sourceLang: sourceLang || null },
  });

  if (response.status === 200) {
    let data;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }
    if (!data || typeof data.translation !== 'string') {
      throw new TranslatorError('Réponse inattendue du serveur.', 'SERVER', 200);
    }
    return data.translation;
  }
  if (response.status === 401) {
    throw new TranslatorError('Identifiants incorrects (401). Vérifiez-les dans les paramètres.', 'AUTH', 401);
  }
  const message = await readServerMessage(response);
  throw new TranslatorError(message ?? `Erreur du serveur (HTTP ${response.status}).`, 'SERVER', response.status);
}

/**
 * Teste le serveur sans appeler le LLM : GET /translate/health (public), puis un POST avec un texte vide,
 * que le conteneur n'accepte qu'avec de bons identifiants (401 sinon, 400 si tout est correct).
 * @returns {Promise<string>} un message de succès ; lève TranslatorError sinon
 */
export async function testConnection(settings, options = {}) {
  const health = await request(settings, '/translate/health', options);
  if (!health.ok) {
    throw new TranslatorError(`Le serveur répond, mais l'URL semble incorrecte (HTTP ${health.status}).`, 'SERVER', health.status);
  }
  const auth = await request(settings, '/translate', { ...options, method: 'POST', body: { text: '' } });
  if (auth.status === 401) {
    throw new TranslatorError('Serveur joignable, mais identifiants incorrects (401).', 'AUTH', 401);
  }
  if (auth.status === 400) return 'Connexion réussie : serveur joignable et identifiants valides.';
  throw new TranslatorError(`Serveur joignable, réponse inattendue (HTTP ${auth.status}).`, 'SERVER', auth.status);
}
