const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'meals.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

let writeLock = Promise.resolve();

/**
 * Ensures the data directory and JSON file exist.
 */
async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, '[]\n', 'utf-8');
  }
}

/**
 * Reads all meal records sorted from newest to oldest.
 * @returns {Promise<Array<{id: string, date: string, pouches: number, createdAt: string}>>}
 */
async function readMeals() {
  await ensureDataFile();
  const raw = await fs.readFile(DATA_FILE, 'utf-8');
  const parsed = JSON.parse(raw || '[]');
  if (!Array.isArray(parsed)) return [];
  return parsed.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/**
 * Persists the meal records array safely using a sequential write lock.
 * @param {Array} meals
 */
function writeMeals(meals) {
  writeLock = writeLock.then(async () => {
    await ensureDataFile();
    await fs.writeFile(DATA_FILE, JSON.stringify(meals, null, 2) + '\n', 'utf-8');
  });
  return writeLock;
}

/**
 * Sends a JSON response.
 */
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Reads and parses a JSON request body (up to 64 KB).
 */
function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 65536) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Serves static files from the public directory, falling back to index.html for SPA routes.
 */
async function serveStatic(reqPath, res) {
  const normalized = path.normalize(reqPath === '/' ? '/index.html' : reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, normalized);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  } catch {
    // Fallback to index.html for unknown non-API paths (SPA behavior)
    try {
      const indexContent = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
      res.end(indexContent);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/meals' && req.method === 'GET') {
      const meals = await readMeals();
      return sendJson(res, 200, { meals });
    }

    if (pathname === '/api/meals' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const parsedDate = new Date(body.date);
      const pouches = Number(body.pouches);

      if (!body.date || Number.isNaN(parsedDate.getTime())) {
        return sendJson(res, 400, { error: 'La fecha y hora proporcionadas no son válidas.' });
      }
      if (!Number.isFinite(pouches) || pouches <= 0) {
        return sendJson(res, 400, { error: 'La cantidad de sobres debe ser mayor que 0.' });
      }

      const newMeal = {
        id: crypto.randomUUID(),
        date: parsedDate.toISOString(),
        pouches,
        createdAt: new Date().toISOString(),
      };

      const meals = await readMeals();
      meals.push(newMeal);
      meals.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      await writeMeals(meals);

      return sendJson(res, 201, { meal: newMeal, meals });
    }

    if (pathname.startsWith('/api/meals/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/meals/'.length));
      const meals = await readMeals();
      const filtered = meals.filter((meal) => meal.id !== id);

      if (filtered.length === meals.length) {
        return sendJson(res, 404, { error: 'Registro no encontrado.' });
      }

      await writeMeals(filtered);
      return sendJson(res, 200, { deletedId: id, meals: filtered });
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      return await serveStatic(pathname, res);
    }

    sendJson(res, 405, { error: 'Método no permitido' });
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: 'Error interno del servidor' });
  }
});

if (require.main === module) {
  ensureDataFile().then(() => {
    server.listen(PORT, () => {
      console.log(`CatFood SPA escuchando en http://localhost:${PORT}`);
    });
  });
}

module.exports = { server, readMeals, writeMeals };
