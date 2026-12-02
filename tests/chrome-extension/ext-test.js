const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { start, requests } = require('./mock-server');

const EXT = path.resolve(__dirname, '..', '..', 'chrome-extension');
const PORT = 18080;
const SHOT = process.argv[2];
const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + extra}`);
}


// Reconnaissance vocale et synthèse vocale simulées (le vrai micro n'est pas testable automatiquement).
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
  speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend && u.onend(), 30); };
  speechSynthesis.cancel = () => {};
};

(async () => {
  const server = await start(PORT);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-profile-'));
  const context = await chromium.launchPersistentContext(userDir, {
    headless: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-sandbox',
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'], // micro simulé pour la page d'autorisation
  });

  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = sw.url().split('/')[2];
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  check('le service worker démarre et le manifeste est chargé', manifest.name === 'Traducteur Darija' && manifest.manifest_version === 3);

  const page = await context.newPage();
  await page.setViewportSize({ width: 420, height: 820 });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION_REFUSED|401|502|400/.test(m.text())) pageErrors.push(m.text());
  });
  const panelUrl = `chrome-extension://${extId}/sidepanel.html`;
  await page.goto(panelUrl);

  const status = () => page.locator('#status').innerText();
  const result = () => page.locator('#result').innerText();
  const settingsOpen = () => page.locator('#settings').evaluate((d) => d.open);

  // 1. Premier lancement : pas d'identifiants
  check('paramètres ouverts au premier lancement', await settingsOpen());
  await page.click('#translateBtn');
  check('texte vide -> message', /Entrez ou sélectionnez/.test(await status()), await status());
  await page.fill('#source', 'Hello');
  await page.click('#translateBtn');
  check('sans identifiants -> invite à configurer', /nom d'utilisateur/.test(await status()), await status());
  check('compteur de caractères', (await page.locator('#counter').innerText()) === '5 / 5000');

  // 2. Test de connexion
  await page.fill('#serverUrl', `http://localhost:${PORT}/translator/api`);
  await page.fill('#username', 'sabrine');
  await page.fill('#password', 'mauvais');
  await page.click('#testBtn');
  await page.waitForFunction(() => /identifiants incorrects/.test(document.getElementById('status').textContent));
  check('test de connexion : mauvais mot de passe détecté', true);
  await page.fill('#password', 'Pä55wörd');
  await page.click('#testBtn');
  await page.waitForFunction(() => /Connexion réussie/.test(document.getElementById('status').textContent));
  check('test de connexion : succès (mot de passe accentué en UTF-8)', true);
  await page.click('#saveBtn');
  await page.waitForFunction(() => /enregistrés/.test(document.getElementById('status').textContent));
  const stored = await page.evaluate(() => chrome.storage.local.get(null));
  check('paramètres enregistrés', stored.username === 'sabrine' && stored.serverUrl.endsWith('/translator/api'), JSON.stringify(stored));

  // 3. Traduction
  requests.length = 0;
  await page.fill('#source', 'Hello world');
  await page.click('#translateBtn');
  await page.waitForFunction(() => document.getElementById('result').textContent.startsWith('DARIJA'));
  check('traduction affichée', (await result()) === 'DARIJA: Hello world', await result());
  check('sortie en RTL / arabe', (await page.locator('#result').getAttribute('dir')) === 'rtl');
  check('boutons Copier et Écouter activés', !(await page.locator('#copyBtn').isDisabled()) && !(await page.locator('#speakBtn').isDisabled()));
  const post = requests.find((r) => r.method === 'POST');
  const expectedAuth = 'Basic ' + Buffer.from('sabrine:Pä55wörd', 'utf8').toString('base64');
  check('en-tête Authorization Basic (UTF-8) envoyé', post && post.auth === expectedAuth, post && post.auth);
  check('corps JSON envoyé', post && JSON.parse(post.body).text === 'Hello world' && JSON.parse(post.body).sourceLang === null, post && post.body);

  // 4. Langue source choisie + texte arabe/accentué
  await page.selectOption('#sourceLang', 'French');
  await page.fill('#source', 'Où est la gare ? مرحبا');
  await page.click('#translateBtn');
  await page.waitForFunction(() => document.getElementById('result').textContent.includes('gare'));
  check('texte accentué et arabe préservé', (await result()) === 'DARIJA: Où est la gare ? مرحبا', await result());
  const post2 = requests.filter((r) => r.method === 'POST').pop();
  check('langue source envoyée', JSON.parse(post2.body).sourceLang === 'French');

  // 5. Texte trop long
  await page.fill('#source', 'a'.repeat(5001));
  await page.click('#translateBtn');
  check('texte trop long refusé côté extension', /trop long/.test(await status()), await status());

  // 6. Erreur du LLM (502)
  await page.fill('#source', 'FAIL please');
  await page.click('#translateBtn');
  await page.waitForFunction(() => /Translation failed/.test(document.getElementById('status').textContent));
  check('erreur 502 affichée avec le message du serveur', true);
  check('résultat vidé après une erreur', (await result()) === '');

  // 7. Mauvais identifiants enregistrés -> 401
  await page.evaluate(() => chrome.storage.local.set({ password: 'faux' }));
  await page.fill('#source', 'Hello');
  await page.click('#translateBtn');
  await page.waitForFunction(() => /401/.test(document.getElementById('status').textContent));
  check('401 -> message clair et paramètres ouverts', (await settingsOpen()));
  await page.evaluate(() => chrome.storage.local.set({ password: 'Translator#2026' }));

  // 8. Texte envoyé par le menu clic droit (même format que background.js)
  await page.fill('#source', '');
  await sw.evaluate(() => chrome.storage.session.set({ pending: { id: 'p1', text: 'Good morning', at: Date.now() } }));
  await page.waitForFunction(() => document.getElementById('result').textContent === 'DARIJA: Good morning', null, { timeout: 8000 });
  check('texte sélectionné collé automatiquement puis traduit', (await page.inputValue('#source')) === 'Good morning');

  // 9. À l'ouverture : texte récent consommé, texte ancien ignoré
  await sw.evaluate(() => chrome.storage.session.set({ pending: { id: 'p2', text: 'Ancien texte', at: Date.now() - 60000 } }));
  await page.reload();
  await page.waitForTimeout(800);
  check('texte en attente trop ancien ignoré à l\'ouverture', (await page.inputValue('#source')) === '', await page.inputValue('#source'));
  await sw.evaluate(() => chrome.storage.session.set({ pending: { id: 'p3', text: 'Texte frais', at: Date.now() } }));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('result').textContent === 'DARIJA: Texte frais', null, { timeout: 8000 });
  check('texte récent traduit à l\'ouverture du panneau', true);

  // 10. Copier / lire
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `chrome-extension://${extId}` }).catch(() => {});
  await page.click('#copyBtn');
  await page.waitForFunction(() => /copiée|Impossible de copier/.test(document.getElementById('status').textContent));
  check('copie : traduction copiée dans le presse-papiers', /copiée/.test(await status()), await status());
  await page.click('#source');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+V');
  const pasted = await page.inputValue('#source');
  check('copie : contenu du presse-papiers correct (collé avec Ctrl+V)', pasted === 'DARIJA: Texte frais', pasted);

  await page.evaluate(() => { document.getElementById('status').textContent = ''; });
  const voices = await page.evaluate(() => speechSynthesis.getVoices().length);
  await page.click('#speakBtn');
  await page.waitForTimeout(500);
  const speakLabel = await page.locator('#speakBtn').innerText();
  const st = await status();
  check(`lecture à voix haute : ${voices} voix disponible(s), comportement cohérent`,
    (voices === 0 ? /Aucune voix arabe/.test(st) : st === '' || /Aucune voix arabe/.test(st)) && ['Écouter', 'Arrêter'].includes(speakLabel),
    `voix=${voices} statut="${st}" bouton="${speakLabel}"`);

  // 10b. Dictée et traduction voix-à-voix (reconnaissance et synthèse vocales simulées)
  const voicePage = await context.newPage();
  await voicePage.setViewportSize({ width: 420, height: 820 });
  await voicePage.addInitScript(fakeSpeechInit);
  voicePage.on('pageerror', (e) => pageErrors.push(String(e)));
  await voicePage.goto(panelUrl);
  await voicePage.evaluate(async (port) => {
    await chrome.storage.session.clear();
    await chrome.storage.local.set({ serverUrl: `http://localhost:${port}/translator/api`, username: 'sabrine', password: 'Pä55wörd' });
  }, PORT);
  await voicePage.reload();
  const vStatus = () => voicePage.locator('#status').innerText();
  const vLabel = () => voicePage.locator('#micBtn').innerText();
  const spokenCount = () => voicePage.evaluate(() => window.__spoken.length);
  const scenario = (sc) => voicePage.evaluate((x) => { window.__scenario = x; window.__started.length = 0; window.__spoken.length = 0; }, sc);
  const waitStatus = (re) => voicePage.waitForFunction((src) => new RegExp(src).test(document.getElementById('status').textContent), re.source, { timeout: 8000 });
  const posts = () => requests.filter((r) => r.method === 'POST');

  check('bouton Dicter affiché quand la reconnaissance vocale existe', await voicePage.locator('#micBtn').isVisible() && (await vLabel()) === 'Dicter');

  // Langue « détection automatique » : refusée
  await scenario({ steps: [] });
  await voicePage.click('#micBtn');
  check('dictée en mode Auto : demande de choisir la langue, sans démarrer', /Choisissez d'abord la langue/.test(await vStatus()) && (await voicePage.evaluate(() => window.__started.length)) === 0, await vStatus());

  // Dictée complète (français) : texte partiel affiché, traduction, lecture automatique
  await voicePage.selectOption('#sourceLang', 'French');
  requests.length = 0;
  await scenario({ steps: [[20, 'start'], [100, 'result', { interim: 'Bonj' }], [800, 'result', { final: 'Bonjour le monde' }], [850, 'end']] });
  await voicePage.click('#micBtn');
  await voicePage.waitForFunction(() => document.getElementById('source').value === 'Bonj');
  check('texte partiel affiché pendant la dictée', true);
  check('bouton devenu « Arrêter » pendant l\'écoute', (await vLabel()) === 'Arrêter' && /écoute/.test(await vStatus()), `${await vLabel()} / ${await vStatus()}`);
  await voicePage.waitForFunction(() => document.getElementById('result').textContent === 'DARIJA: Bonjour le monde', null, { timeout: 8000 });
  check('texte dicté traduit', (await voicePage.locator('#source').inputValue()) === 'Bonjour le monde');
  const dictated = await voicePage.evaluate(() => window.__started[0]);
  check('reconnaissance lancée en fr-FR, résultats partiels, une phrase', dictated.lang === 'fr-FR' && dictated.interim === true && dictated.continuous === false, JSON.stringify(dictated));
  check('requête envoyée avec la langue source', posts().length === 1 && JSON.parse(posts()[0].body).text === 'Bonjour le monde' && JSON.parse(posts()[0].body).sourceLang === 'French');
  await voicePage.waitForFunction(() => window.__spoken.length === 1, null, { timeout: 5000 });
  const spokenFirst = await voicePage.evaluate(() => window.__spoken[0]);
  check('voix-à-voix : la traduction est lue automatiquement', spokenFirst.text === 'DARIJA: Bonjour le monde' && spokenFirst.lang.startsWith('ar'), JSON.stringify(spokenFirst));
  check('bouton revenu à « Dicter »', (await vLabel()) === 'Dicter');

  // Arrêt manuel : le texte partiel est traduit
  await voicePage.selectOption('#sourceLang', 'English');
  await scenario({ steps: [[20, 'start'], [100, 'result', { interim: 'Hello there' }]], finalOnStop: 'Hello there' });
  await voicePage.click('#micBtn');
  await voicePage.waitForFunction(() => document.getElementById('micBtn').textContent === 'Arrêter');
  await voicePage.waitForFunction(() => document.getElementById('source').value === 'Hello there');
  await voicePage.click('#micBtn');
  await voicePage.waitForFunction(() => document.getElementById('result').textContent === 'DARIJA: Hello there', null, { timeout: 8000 });
  await voicePage.waitForFunction(() => window.__spoken.length === 1, null, { timeout: 5000 });
  check('arrêt manuel : le texte reconnu est traduit puis lu', (await voicePage.evaluate(() => window.__started[0].lang)) === 'en-US');

  // Erreurs de la reconnaissance
  requests.length = 0;
  await scenario({ steps: [[20, 'start'], [60, 'error', { error: 'no-speech' }], [80, 'end']] });
  await voicePage.click('#micBtn');
  await waitStatus(/Aucune parole détectée/);
  check('aucune parole : message, aucune requête envoyée', posts().length === 0 && (await vLabel()) === 'Dicter');
  await scenario({ steps: [[20, 'start'], [60, 'end']] });
  await voicePage.click('#micBtn');
  await waitStatus(/Aucune parole détectée/);
  check('fin sans résultat : même message', true);
  await scenario({ steps: [[20, 'start'], [60, 'error', { error: 'network' }], [80, 'end']] });
  await voicePage.click('#micBtn');
  await waitStatus(/service en ligne/);
  check('erreur réseau de la reconnaissance : message explicite', true);
  await scenario({ steps: [[20, 'start'], [60, 'error', { error: 'audio-capture' }], [80, 'end']] });
  await voicePage.click('#micBtn');
  await waitStatus(/Aucun micro détecté/);
  check('aucun micro : message explicite', true);

  // Erreur du service pendant la traduction vocale : rien n'est lu
  await scenario({ steps: [[20, 'start'], [60, 'result', { final: 'FAIL now' }], [80, 'end']] });
  await voicePage.click('#micBtn');
  await waitStatus(/Translation failed/);
  await voicePage.waitForTimeout(300);
  check('traduction en erreur : rien n\'est lu à voix haute', (await spokenCount()) === 0);

  // Micro non autorisé : ouverture de la page d'autorisation, qui obtient le micro
  await scenario({ steps: [[20, 'start'], [60, 'error', { error: 'not-allowed' }], [80, 'end']] });
  const [permTab] = await Promise.all([context.waitForEvent('page', { timeout: 8000 }), voicePage.click('#micBtn')]);
  await permTab.waitForLoadState();
  check('micro refusé : la page d\'autorisation s\'ouvre', permTab.url() === `chrome-extension://${extId}/mic-permission.html`, permTab.url());
  check('micro refusé : le panneau explique quoi faire', /Autorisez le micro/.test(await vStatus()), await vStatus());
  await permTab.click('#allowBtn');
  await permTab.waitForFunction(() => /Micro autorisé|refusé|Aucun micro/.test(document.getElementById('status').textContent), null, { timeout: 8000 });
  check('page d\'autorisation : getUserMedia obtient le micro (micro simulé)', /Micro autorisé/.test(await permTab.locator('#status').innerText()), await permTab.locator('#status').innerText());
  await permTab.close();

  // Navigateur sans reconnaissance vocale : bouton masqué
  const noVoicePage = await context.newPage();
  await noVoicePage.addInitScript(() => { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; });
  await noVoicePage.goto(panelUrl);
  check('sans reconnaissance vocale : bouton Dicter masqué', !(await noVoicePage.locator('#micBtn').isVisible()));
  await noVoicePage.close();
  await voicePage.close();

  // 11. Capture d'écran de l'état final
  if (SHOT) {
    await page.fill('#source', 'Where is the train station, please?');
    await page.click('#translateBtn');
    await page.waitForFunction(() => document.getElementById('result').textContent.includes('train station'));
    await page.evaluate(() => { document.getElementById('settings').open = false; document.getElementById('status').textContent=''; document.getElementById('status').className='status'; });
    await page.screenshot({ path: SHOT });
  }

  // 12. Serveur arrêté
  await new Promise((r) => server.close(r));
  server.closeAllConnections && server.closeAllConnections();
  await page.fill('#source', 'Hello again');
  await page.click('#translateBtn');
  await page.waitForFunction(() => /Impossible de joindre/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  check('serveur arrêté -> message explicite', true);

  check('aucune erreur JavaScript dans le panneau', pageErrors.length === 0, pageErrors.join(' | '));

  await context.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} vérifications réussies`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('ERREUR DU TEST :', e); process.exit(2); });
