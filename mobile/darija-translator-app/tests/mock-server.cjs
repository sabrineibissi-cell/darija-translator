// Faux service qui imite l'API translator-service (Basic Auth du conteneur, erreurs JSON, CORS).
// Sert aux tests automatiques et permet d'essayer l'application SANS WildFly ni clé Gemini :
//   node tests/mock-server.cjs 8080
// Identifiants acceptés : sabrine / Translator#2026   (ou sabrine / Pä55wörd)
const http = require('http');

const VALID = [
  ['sabrine', 'Translator#2026'],
  ['sabrine', 'Pä55wörd'],
];
const requests = [];

function start(port, host = '127.0.0.1') {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      requests.push({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: raw });

      const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      };
      const send = (status, body, type = 'application/json;charset=UTF-8', extra = {}) => {
        res.writeHead(status, { 'Content-Type': type, ...cors, ...extra });
        res.end(body);
      };
      const json = (status, obj) => send(status, JSON.stringify(obj));

      if (req.method === 'OPTIONS') return send(204, '');
      if (req.url === '/translator/api/translate/health' && req.method === 'GET') return json(200, { status: 'UP' });

      if (req.url === '/translator/api/translate' && req.method === 'POST') {
        // Le conteneur authentifie avant d'appeler l'application ; sa réponse 401 est en HTML.
        let authorized = false;
        const header = req.headers.authorization || '';
        if (/^Basic /i.test(header)) {
          const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
          const i = decoded.indexOf(':');
          authorized = VALID.some(([u, p]) => u === decoded.slice(0, i) && p === decoded.slice(i + 1));
        }
        if (!authorized) {
          return send(401, '<html><body>401 Unauthorized</body></html>', 'text/html', {
            'WWW-Authenticate': 'Basic realm="Darija Translator"',
          });
        }

        let body;
        try {
          body = JSON.parse(raw);
        } catch (_) {
          return json(400, { status: 400, message: 'Malformed JSON request.' });
        }
        const text = body.text;
        if (!text || !String(text).trim()) return json(400, { status: 400, message: "The 'text' field is required." });
        if (text.includes('SLOW')) return setTimeout(() => json(200, { translation: 'lent' }), 1500);
        if (text.includes('FAIL')) return json(502, { status: 502, message: 'Translation failed: Gemini API returned HTTP 429' });
        if (text.includes('HTMLERR')) return send(500, '<html>Internal error</html>', 'text/html');
        if (text.includes('BADJSON')) return send(200, 'not json at all');

        const prefix = body.sourceLang ? `دارجة(${body.sourceLang})` : 'دارجة';
        return setTimeout(
          () => json(200, { original: text, translation: `${prefix}: ${text}`, targetLang: 'Darija' }),
          150
        );
      }
      return json(404, { status: 404, message: 'HTTP 404 Not Found' });
    });
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

module.exports = { start, requests };

if (require.main === module) {
  const port = Number(process.argv[2] || 8080);
  start(port, '0.0.0.0').then(() => console.log(`Faux service sur http://0.0.0.0:${port}/translator/api (sabrine / Translator#2026)`));
}
