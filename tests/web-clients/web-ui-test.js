// Test de l'interface web (page PHP ou page Python) dans Chromium, contre un faux service REST.
// Lancement : tests/web-clients/run.sh   (démarre les vrais serveurs PHP et Flask, puis ce test pour chacun)
// Reconnaissance vocale et synthèse vocale sont simulées : un vrai micro n'est pas testable automatiquement.
const { chromium } = require('playwright');
const { start, requests } = require('../chrome-extension/mock-server.js');

const WEB_URL = process.argv[2];
const API_PORT = Number(process.env.API_PORT || 18110);
const SHOT_PREFIX = process.argv[3]; // optionnel : préfixe des captures d'écran
const PASSWORD = 'Pä55wörd';

const results = [];
function check(name, cond, extra = '') {
  results.push(!!cond);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + extra}`);
}

// Scénario : window.__scenario = { steps: [[délai_ms, 'start'|'result'|'error'|'end', {interim|final|error}]], finalOnStop }
const fakeSpeechInit = () => {
  window.__started = [];
  window.__spoken = [];
  class FakeRecognition {
    start() {
      window.__started.push({ lang: this.lang, interim: this.interimResults, continuous: this.continuous });
      const scenario = window.__scenario || { steps: [] };
      this._finalOnStop = scenario.finalOnStop;
      this._timers = scenario.steps.map(([delay, type, props]) => setTimeout(() => this._fire(type, props || {}), delay));
    }
    _fire(type, props) {
      if (type === 'result') {
        const item = [{ transcript: props.final ?? props.interim, confidence: 0.9 }];
        item.isFinal = props.final !== undefined;
        return this.onresult && this.onresult({ resultIndex: 0, results: [item] });
      }
      const handler = this['on' + type];
      return handler && handler(Object.assign(new Event(type), props));
    }
    stop() {
      this._timers.forEach(clearTimeout);
      if (this._finalOnStop) this._fire('result', { final: this._finalOnStop });
      setTimeout(() => this._fire('end', {}), 10);
    }
  }
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechRecognition = FakeRecognition;
  speechSynthesis.speak = (u) => {
    window.__spoken.push({ text: u.text, lang: u.lang });
    window.__lastUtterance = u;
  };
  speechSynthesis.cancel = () => {};
};

(async () => {
  const api = await start(API_PORT);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 480, height: 900 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(fakeSpeechInit);
  const page = await context.newPage();
  const errors = [];
  const hosts = new Set();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => hosts.add(new URL(r.url()).host));

  const $ = (sel) => page.locator(sel);
  const status = () => $('#status').innerText();
  const waitStatus = (re, timeout = 8000) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('status').textContent), re.source, { timeout });
  const waitResult = (text, timeout = 8000) => page.waitForFunction((x) => document.getElementById('result').textContent === x, text, { timeout });
  const scenario = (sc) => page.evaluate((x) => { window.__scenario = x; window.__started.length = 0; window.__spoken.length = 0; }, sc);
  const posts = () => requests.filter((r) => r.method === 'POST');

  await page.goto(WEB_URL);
  await $('#text').waitFor();

  // --- Page ---
  check('la page affiche le titre et tous les boutons', (await page.title()) === 'Traducteur Darija'
    && (await $('#translateBtn').isVisible()) && (await $('#copyBtn').isVisible()) && (await $('#speakBtn').isVisible()) && (await $('#micBtn').isVisible()));
  check('6 langues proposées, détection automatique par défaut', (await $('#source option').count()) === 6 && (await $('#source').inputValue()) === '');
  check('copier et écouter désactivés tant qu\'il n\'y a pas de traduction', (await $('#copyBtn').isDisabled()) && (await $('#speakBtn').isDisabled()));
  check('compteur initial', (await $('#counter').innerText()) === '0 / 5000');

  // --- Traduction écrite ---
  await $('#translateBtn').click();
  await waitStatus(/Entrez ou dictez/);
  check('texte vide -> message, aucune requête', posts().length === 0);

  await $('#text').fill('Where is the train station?');
  check('compteur de caractères', (await $('#counter').innerText()) === '27 / 5000');
  requests.length = 0;
  await $('#translateBtn').click();
  await waitResult('DARIJA: Where is the train station?');
  check('traduction affichée', true);
  check('le résultat est affiché de droite à gauche', (await $('#result').getAttribute('dir')) === 'rtl');
  check('copier et écouter activés', (await $('#copyBtn').isEnabled()) && (await $('#speakBtn').isEnabled()));
  const sent = posts()[0];
  check('le serveur appelle le service avec Basic Auth en UTF-8', sent.auth === 'Basic ' + Buffer.from(`sabrine:${PASSWORD}`).toString('base64'), sent.auth);
  check('langue source null en détection automatique', JSON.parse(sent.body).sourceLang === null);

  await $('#source').selectOption('French');
  await $('#text').fill('Où est la gare ? مرحبا');
  await $('#translateBtn').click();
  await waitResult('DARIJA: Où est la gare ? مرحبا');
  check('langue source envoyée, texte accentué et arabe préservé', JSON.parse(posts().at(-1).body).sourceLang === 'French');
  if (SHOT_PREFIX) await page.screenshot({ path: `${SHOT_PREFIX}-bureau.png` });

  // --- Erreurs ---
  await $('#text').fill('FAIL please');
  await $('#translateBtn').click();
  await waitStatus(/Translation failed/);
  check('erreur 502 du service : message affiché, résultat vidé', (await $('#result').innerText()) === '' && (await $('#translateBtn').isEnabled()));
  const before = posts().length;
  await $('#text').fill('a'.repeat(5001));
  check('compteur en rouge au-delà de 5000', (await $('#counter').getAttribute('class')).includes('over'));
  await $('#translateBtn').click();
  await waitStatus(/trop long/);
  check('texte trop long refusé sans requête', posts().length === before);

  // --- Copie ---
  await $('#text').fill('Copy me');
  await $('#translateBtn').click();
  await waitResult('DARIJA: Copy me');
  await $('#copyBtn').click();
  await waitStatus(/copiée/);
  check('copie : presse-papiers correct', (await page.evaluate(() => navigator.clipboard.readText())) === 'DARIJA: Copy me');

  // --- Lecture à voix haute (synthèse simulée, aucune voix arabe) ---
  await page.evaluate(() => { window.__spoken.length = 0; });
  await $('#speakBtn').click();
  await page.waitForFunction(() => window.__spoken.length === 1, null, { timeout: 5000 });
  const spoken = await page.evaluate(() => window.__spoken[0]);
  check('lecture : texte et langue envoyés au moteur vocal', spoken.text === 'DARIJA: Copy me' && spoken.lang === 'ar-SA', JSON.stringify(spoken));
  check('lecture : message si aucune voix arabe', /Aucune voix arabe/.test(await status()), await status());
  check('lecture : bouton « Arrêter » pendant la lecture', (await $('#speakBtn').innerText()) === 'Arrêter');
  await page.evaluate(() => window.__lastUtterance.onend());
  check('lecture : bouton revenu à « Écouter » à la fin', (await $('#speakBtn').innerText()) === 'Écouter');

  // --- Dictée ---
  await $('#source').selectOption('');
  await scenario({ steps: [] });
  await $('#micBtn').click();
  await waitStatus(/Choisissez d'abord la langue/);
  check('dictée en détection automatique : demande de choisir la langue, sans démarrer', (await page.evaluate(() => window.__started.length)) === 0);

  await $('#source').selectOption('French');
  requests.length = 0;
  await scenario({ steps: [[20, 'start'], [100, 'result', { interim: 'Bonj' }], [800, 'result', { final: 'Bonjour le monde' }], [850, 'end']] });
  await $('#micBtn').click();
  await page.waitForFunction(() => document.getElementById('text').value === 'Bonj');
  check('texte partiel affiché pendant la dictée', true);
  check('bouton « Arrêter » et message d\'écoute pendant la dictée', (await $('#micBtn').innerText()) === 'Arrêter' && /écoute/.test(await status()));
  await waitResult('DARIJA: Bonjour le monde');
  check('texte dicté traduit', (await $('#text').inputValue()) === 'Bonjour le monde');
  const rec = await page.evaluate(() => window.__started[0]);
  check('reconnaissance lancée en fr-FR, résultats partiels, une phrase', rec.lang === 'fr-FR' && rec.interim === true && rec.continuous === false, JSON.stringify(rec));
  check('requête envoyée avec le texte dicté et la langue', JSON.parse(posts()[0].body).text === 'Bonjour le monde' && JSON.parse(posts()[0].body).sourceLang === 'French');
  await page.waitForFunction(() => window.__spoken.length === 1, null, { timeout: 5000 });
  check('voix-à-voix : la traduction est lue automatiquement', (await page.evaluate(() => window.__spoken[0].text)) === 'DARIJA: Bonjour le monde');
  check('bouton revenu à « Dicter »', (await $('#micBtn').innerText()) === 'Dicter');
  await page.evaluate(() => window.__lastUtterance.onend());

  await $('#source').selectOption('English');
  await scenario({ steps: [[20, 'start'], [100, 'result', { interim: 'Hello there' }]], finalOnStop: 'Hello there' });
  await $('#micBtn').click();
  await page.waitForFunction(() => document.getElementById('micBtn').textContent === 'Arrêter');
  await page.waitForFunction(() => document.getElementById('text').value === 'Hello there');
  await $('#micBtn').click();
  await waitResult('DARIJA: Hello there');
  await page.waitForFunction(() => window.__spoken.length === 1, null, { timeout: 5000 });
  check('arrêt manuel : le texte reconnu est traduit puis lu', (await page.evaluate(() => window.__started[0].lang)) === 'en-US');
  await page.evaluate(() => window.__lastUtterance.onend());

  const errorCases = [
    ['no-speech', /Aucune parole détectée/, 'aucune parole'],
    ['audio-capture', /Aucun micro détecté/, 'aucun micro'],
    ['network', /service en ligne/, 'erreur réseau'],
    ['not-allowed', /Accès au micro refusé/, 'micro refusé'],
  ];
  for (const [code, re, label] of errorCases) {
    requests.length = 0;
    await scenario({ steps: [[20, 'start'], [60, 'error', { error: code }], [80, 'end']] });
    await $('#micBtn').click();
    await waitStatus(re);
    check(`dictée : ${label} -> message explicite, aucune requête`, posts().length === 0 && (await $('#micBtn').innerText()) === 'Dicter');
  }
  await scenario({ steps: [[20, 'start'], [60, 'end']] });
  await $('#micBtn').click();
  await waitStatus(/Aucune parole détectée/);
  check('dictée : fin sans résultat -> même message', true);

  await scenario({ steps: [[20, 'start'], [60, 'result', { final: 'FAIL now' }], [80, 'end']] });
  await $('#micBtn').click();
  await waitStatus(/Translation failed/);
  await page.waitForTimeout(300);
  check('traduction vocale en erreur : rien n\'est lu à voix haute', (await page.evaluate(() => window.__spoken.length)) === 0);

  // --- Sécurité : identifiants côté serveur, jeton CSRF ---
  const html = await page.content();
  const appJs = await page.evaluate(() => fetch('app.js').then((r) => r.text()).catch(() => ''));
  check('le mot de passe n\'apparaît ni dans la page ni dans le script', !html.includes(PASSWORD) && !appJs.includes(PASSWORD) && !html.includes('sabrine'));
  check('le navigateur ne contacte que le serveur de la page', hosts.size === 1 && hosts.has(new URL(WEB_URL).host), [...hosts].join(','));
  const translateUrl = await page.evaluate(() => document.querySelector('meta[name="translate-url"]').content);
  const noToken = await page.evaluate(async (u) => {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Hi' }) });
    return { status: r.status, body: await r.json() };
  }, translateUrl);
  check('appel direct sans jeton CSRF refusé (403)', noToken.status === 403 && /Session expirée/.test(noToken.body.message), JSON.stringify(noToken));
  const getApi = await page.evaluate(async (u) => (await fetch(u)).status, translateUrl);
  check('GET sur le point d\'entrée refusé (405)', getApi === 405, String(getApi));
  const csp = await page.evaluate(async () => (await fetch(location.href)).headers.get('content-security-policy'));
  check('en-tête Content-Security-Policy présent', /default-src 'self'/.test(csp || ''), String(csp));

  // --- Navigateur sans reconnaissance vocale ---
  const bare = await context.newPage();
  await bare.addInitScript(() => { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; });
  await bare.goto(WEB_URL);
  check('sans reconnaissance vocale : bouton Dicter masqué et indication affichée', !(await bare.locator('#micBtn').isVisible()) && (await bare.locator('#voiceHint').isVisible()));
  await bare.close();

  // --- Petit écran ---
  await page.setViewportSize({ width: 390, height: 844 });
  await $('#text').fill('Hello world');
  await $('#source').selectOption('English');
  await $('#translateBtn').click();
  await waitResult('DARIJA: Hello world');
  check('petit écran : pas de défilement horizontal', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOT_PREFIX) await page.screenshot({ path: `${SHOT_PREFIX}-mobile.png` });

  // --- Service arrêté ---
  await new Promise((r) => api.close(r));
  api.closeAllConnections && api.closeAllConnections();
  await $('#text').fill('Hello again');
  await $('#translateBtn').click();
  await waitStatus(/Impossible de joindre/, 15000);
  check('service REST arrêté : message explicite et bouton de nouveau actif', await $('#translateBtn').isEnabled());

  check('aucune erreur JavaScript', errors.length === 0, errors.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERREUR DU TEST :', e); process.exit(2); });
