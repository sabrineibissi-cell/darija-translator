// Faux service qui imite le comportement de l'API WildFly (Basic Auth du conteneur, erreurs JSON de l'application).
const http = require('http');

const VALID = [['sabrine', 'Translator#2026'], ['sabrine', 'Pä55wörd']];
const requests = [];

function start(port) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      requests.push({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: raw });
      const json = (status, obj) => {
        res.writeHead(status, { 'Content-Type': 'application/json;charset=UTF-8' });
        res.end(JSON.stringify(obj));
      };

      if (req.url === '/translator/api/translate/health' && req.method === 'GET') {
        return json(200, { status: 'UP' });
      }
      if (req.url === '/translator/api/translate' && req.method === 'POST') {
        // Le conteneur authentifie avant d'appeler l'application ; sa réponse 401 est en HTML.
        let ok = false;
        const h = req.headers.authorization || '';
        if (/^Basic /i.test(h)) {
          const decoded = Buffer.from(h.slice(6), 'base64').toString('utf8');
          const i = decoded.indexOf(':');
          ok = VALID.some(([u, p]) => u === decoded.slice(0, i) && p === decoded.slice(i + 1));
        }
        if (!ok) {
          res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Darija Translator"', 'Content-Type': 'text/html' });
          return res.end('<html><body>401 Unauthorized</body></html>');
        }
        let body;
        try { body = JSON.parse(raw); } catch (e) { return json(400, { status: 400, message: 'Malformed JSON request.' }); }
        if (!body.text || !body.text.trim()) return json(400, { status: 400, message: "The 'text' field is required." });
        if (body.text.includes('FAIL')) return json(502, { status: 502, message: 'Translation failed: Gemini API returned HTTP 429' });
        return setTimeout(() => json(200, { original: body.text, translation: 'DARIJA: ' + body.text, targetLang: 'Darija' }), 150);
      }
      json(404, { status: 404, message: 'HTTP 404 Not Found' });
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

module.exports = { start, requests };
