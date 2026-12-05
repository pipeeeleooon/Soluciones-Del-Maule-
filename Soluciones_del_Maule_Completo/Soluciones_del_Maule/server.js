"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { promisify } = require("node:util");
const { DatabaseSync } = require("node:sqlite");

const scrypt = promisify(crypto.scrypt);
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8000);
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const PASSWORD_MIN_LENGTH = 12;
const MAX_BODY_BYTES = 16 * 1024;
const ROOT = __dirname;
const DATABASE_PATH = process.env.DATABASE_PATH || path.join(ROOT, "data", "soluciones.sqlite");
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};
const PUBLIC_FILES = new Set([
  "index.html",
  "empresa.html",
  "cotizacion.html",
  "preguntas.html",
  "acceso.html",
  "cuenta.html",
  "admin.html",
  "acceso.html",
  "cuenta.html",
  "admin.html",
  "css/styles.css",
  "js/main.js",
  "js/quote.js",
  "js/access.js",
  "js/account.js",
  "js/admin.js",
  "js/access.js",
  "js/account.js",
  "js/admin.js",
  "assets/logo-soluciones-maule.jpeg",
  "assets/favicon.svg",
  "assets/banner-servicios.svg",
  "assets/whatsapp-icon.svg",
  "assets/instagram-icon.svg"
]);

fs.mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });

const database = new DatabaseSync(DATABASE_PATH);
database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('client', 'admin')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS quotes (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service TEXT NOT NULL,
    commune TEXT NOT NULL,
    urgency TEXT NOT NULL,
    detail TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Recibida'
      CHECK (status IN ('Recibida', 'En revisión', 'Contactado', 'Cerrada')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS quotes_user_date ON quotes(user_id, created_at DESC);
`);
database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Math.floor(Date.now() / 1000));

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = await scrypt(password, salt, 64);
  return { salt, hash: hash.toString("hex") };
}

function safeEqualHex(left, right) {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

async function configureAdminFromEnvironment() {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;

  if (!email && !password) {
    const adminExists = database.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (!adminExists) {
      console.warn("Admin account not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD before startup.");
    }
    return;
  }
  if (!email || !password || !isValidEmail(email) || password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(`Admin setup requires a valid ADMIN_EMAIL and ADMIN_PASSWORD (${PASSWORD_MIN_LENGTH}+ characters).`);
  }

  const existing = database.prepare("SELECT role FROM users WHERE email = ?").get(email);
  if (existing) {
    if (existing.role !== "admin") {
      throw new Error("ADMIN_EMAIL belongs to a client account; use a different admin email.");
    }
    return;
  }

  const passwordData = await hashPassword(password);
  database.prepare(
    "INSERT INTO users (name, email, password_salt, password_hash, role) VALUES (?, ?, ?, ?, 'admin')"
  ).run("Administración", email, passwordData.salt, passwordData.hash);
  console.log("Admin account created from environment configuration.");
}

function sendJson(response, status, value, extraHeaders = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    ...extraHeaders
  });
  response.end(JSON.stringify(value));
}

function sendError(response, status, message) {
  sendJson(response, status, { error: message });
}

function parseCookies(request) {
  const cookies = new Map();
  for (const part of (request.headers.cookie || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0) {
      cookies.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
    }
  }
  return cookies;
}

function sessionCookie(request, token, maxAge) {
  const secure = request.socket.encrypted ? "; Secure" : "";
  return `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function getSessionUser(request) {
  const token = parseCookies(request).get("session");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return null;
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const session = database.prepare(`
    SELECT users.id, users.name, users.email, users.role
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash, Math.floor(Date.now() / 1000));
  return session || null;
}

function ensureSameOrigin(request, response) {
  const origin = request.headers.origin;
  if (!origin) {
    return true;
  }
  try {
    if (new URL(origin).host === request.headers.host) {
      return true;
    }
  } catch {
    return false;
  }
  sendError(response, 403, "Origen de solicitud no permitido.");
  return false;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bodySize = 0;
    let tooLarge = false;
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      reject(Object.assign(new Error("La solicitud debe enviarse como JSON."), { status: 415 }));
      request.resume();
      return;
    }
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      bodySize += Buffer.byteLength(chunk, "utf8");
      if (bodySize > MAX_BODY_BYTES) {
        tooLarge = true;
      } else if (!tooLarge) {
        body += chunk;
      }
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("La solicitud es demasiado grande."), { status: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(Object.assign(new Error("El formato de la solicitud no es válido."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

const requestCounts = new Map();

function isRateLimited(request, key, limit) {
  const now = Date.now();
  const ip = request.socket.remoteAddress || "unknown";
  const bucketKey = `${ip}:${key}`;
  let bucket = requestCounts.get(bucketKey);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 15 * 60 * 1000 };
    requestCounts.set(bucketKey, bucket);
  }
  bucket.count += 1;
  if (requestCounts.size > 2000) {
    for (const [storedKey, storedBucket] of requestCounts) {
      if (now >= storedBucket.resetAt) {
        requestCounts.delete(storedKey);
      }
    }
  }
  return bucket.count > limit;
}

function validQuote(data) {
  const services = new Set([
    "Gasfitería Integral",
    "Electricidad Domiciliaria y Comercial",
    "Soporte Informático y Redes",
    "Aire Acondicionado y Climatización",
    "Múltiples Servicios"
  ]);
  const communes = new Set([
    "Talca",
    "San Clemente",
    "Maule",
    "Pelarco",
    "Pencahue",
    "San Javier",
    "Otro sector cercano a Talca"
  ]);
  const urgencies = new Set([
    "Visita Programada (24-48 hrs)",
    "Urgencia Hoy",
    "Solo Cotización / Proyecto"
  ]);
  return data
    && services.has(data.service)
    && communes.has(data.commune)
    && urgencies.has(data.urgency)
    && typeof data.detail === "string"
    && data.detail.trim().length >= 5
    && data.detail.length <= 3000;
}

async function handleApi(request, response, url) {
  const route = `${request.method} ${url.pathname}`;

  if (route === "GET /api/me") {
    sendJson(response, 200, { user: getSessionUser(request) });
    return;
  }

  if (!ensureSameOrigin(request, response)) {
    return;
  }

  if (route === "POST /api/register" || route === "POST /api/login") {
    if (isRateLimited(request, request.method, request.method === "POST" ? 12 : 12)) {
      sendError(response, 429, "Demasiados intentos. Espera 15 minutos e inténtalo nuevamente.");
      return;
    }

    const data = await readJson(request);
    const email = normalizeEmail(data.email);
    const password = typeof data.password === "string" ? data.password : "";

    if (route === "POST /api/register") {
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (name.length < 2 || name.length > 100 || !isValidEmail(email) || password.length < PASSWORD_MIN_LENGTH) {
        sendError(response, 400, `Ingresa nombre, correo válido y una contraseña de al menos ${PASSWORD_MIN_LENGTH} caracteres.`);
        return;
      }
      if (database.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
        sendError(response, 409, "No se pudo crear la cuenta con esos datos.");
        return;
      }
      const passwordData = await hashPassword(password);
      const result = database.prepare(`
        INSERT OR IGNORE INTO users (name, email, password_salt, password_hash, role)
        VALUES (?, ?, ?, ?, 'client')
      `).run(name, email, passwordData.salt, passwordData.hash);
      if (result.changes === 0) {
        sendError(response, 409, "No se pudo crear la cuenta con esos datos.");
        return;
      }
      const user = { id: Number(result.lastInsertRowid), name, email, role: "client" };
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
      database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash, user.id, expiresAt);
      sendJson(response, 201, { user }, { "Set-Cookie": sessionCookie(request, token, SESSION_TTL_SECONDS) });
      return;
    }

    const user = database.prepare("SELECT * FROM users WHERE email = ?").get(email);
    const passwordData = user
      ? await hashPassword(password, user.password_salt)
      : await hashPassword(password || "invalid-password", "0".repeat(32));
    const matches = user && safeEqualHex(passwordData.hash, user.password_hash);
    if (!matches) {
      sendError(response, 401, "Correo o contraseña incorrectos.");
      return;
    }

    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    database.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash, user.id, expiresAt);
    sendJson(response, 200, {
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    }, { "Set-Cookie": sessionCookie(request, token, SESSION_TTL_SECONDS) });
    return;
  }

  if (route === "POST /api/logout") {
    const token = parseCookies(request).get("session");
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    }
    sendJson(response, 200, { success: true }, { "Set-Cookie": sessionCookie(request, "", 0) });
    return;
  }

  if (route === "POST /api/quotes") {
    if (isRateLimited(request, "quotes", 20)) {
      sendError(response, 429, "Demasiadas solicitudes. Inténtalo más tarde.");
      return;
    }
    const user = getSessionUser(request);
    if (!user) {
      sendError(response, 401, "Inicia sesión con una cuenta de cliente para enviar la solicitud por el sitio web.");
      return;
    }
    const data = await readJson(request);
    if (!validQuote(data)) {
      sendError(response, 400, "Revisa los datos del formulario e inténtalo nuevamente.");
      return;
    }
    const result = database.prepare(`
      INSERT INTO quotes (user_id, service, commune, urgency, detail)
      VALUES (?, ?, ?, ?, ?)
    `).run(user.id, data.service, data.commune, data.urgency, data.detail.trim());
    const quote = database.prepare(`
      SELECT id, service, commune, urgency, detail, status, created_at
      FROM quotes WHERE id = ?
    `).get(Number(result.lastInsertRowid));
    sendJson(response, 201, { quote });
    return;
  }

  if (route === "GET /api/quotes") {
    const user = getSessionUser(request);
    if (!user) {
      sendError(response, 401, "Inicia sesión para ver las solicitudes.");
      return;
    }
    const quotes = user.role === "admin"
      ? database.prepare(`
          SELECT quotes.id, users.name, users.email, quotes.service, quotes.commune,
                 quotes.urgency, quotes.detail, quotes.status, quotes.created_at
          FROM quotes JOIN users ON users.id = quotes.user_id
          ORDER BY quotes.created_at DESC LIMIT 200
        `).all()
      : database.prepare(`
          SELECT id, service, commune, urgency, detail, status, created_at
          FROM quotes WHERE user_id = ? ORDER BY created_at DESC LIMIT 100
        `).all(user.id);
    sendJson(response, 200, { quotes });
    return;
  }

  const statusMatch = request.method === "PATCH" && url.pathname.match(/^\/api\/quotes\/(\d+)$/);
  if (statusMatch) {
    const user = getSessionUser(request);
    if (!user || user.role !== "admin") {
      sendError(response, user ? 403 : 401, "Se requiere una cuenta de administrador.");
      return;
    }
    const data = await readJson(request);
    const statuses = new Set(["Recibida", "En revisión", "Contactado", "Cerrada"]);
    if (!statuses.has(data.status)) {
      sendError(response, 400, "El estado seleccionado no es válido.");
      return;
    }
    const result = database.prepare("UPDATE quotes SET status = ? WHERE id = ?").run(data.status, Number(statusMatch[1]));
    if (result.changes === 0) {
      sendError(response, 404, "No se encontró esa solicitud.");
      return;
    }
    sendJson(response, 200, { success: true });
    return;
  }

  sendError(response, 404, "Ruta API no encontrada.");
}

function serveStatic(request, response, url) {
  let relativePath;
  try {
    relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
  } catch {
    sendError(response, 400, "La ruta solicitada no es válida.");
    return;
  }

  if (!PUBLIC_FILES.has(relativePath)) {
    sendError(response, 404, "Página o recurso no encontrado.");
    return;
  }
  const filePath = path.join(ROOT, relativePath);
  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendError(response, error.code === "ENOENT" ? 404 : 500, "No se pudo cargar el recurso solicitado.");
      return;
    }
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'"
    });
    response.end(content);
  });
}

async function start() {
  await configureAdminFromEnvironment();

  const server = http.createServer((request, response) => {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      handleApi(request, response, url).catch((error) => {
        console.error("API request failed:", error.message);
        if (!response.headersSent) {
          sendError(response, error.status || 500, error.status ? error.message : "Ocurrió un error interno. Inténtalo nuevamente.");
        } else {
          response.destroy();
        }
      });
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendError(response, 405, "Método no permitido.");
      return;
    }
    serveStatic(request, response, url);
  });

  server.listen(PORT, HOST, () => {
    const address = server.address();
    console.log(`Soluciones del Maule disponible en http://${HOST}:${address.port}`);
  });
}

start().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exitCode = 1;
});
