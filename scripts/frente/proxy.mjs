#!/usr/bin/env node
// Frente Orbital — tiny reverse proxy for self-hosting (no nginx needed).
//
// Mirrors the routing of nginx.conf in front of the game server:
//   /wN/...                  → worker N   (localhost:3001+N, /wN stripped)
//   POST /api/create_game    → a random worker (it mints the game id)
//   everything else          → master     (localhost:3000)
// WebSockets are forwarded too. Usage: node scripts/frente/proxy.mjs [port]
import http from "node:http";
import net from "node:net";

const PORT = Number(process.argv[2] ?? process.env.FRENTE_PORT ?? 8080);
const MASTER = 3000;
const NUM_WORKERS = Number(process.env.NUM_WORKERS ?? 2);
const RANDOM_WORKER_PATHS = new Set([
  "/api/create_game",
  "/api/adminbot/create_game",
  "/api/adminbot/create_pool",
]);

function route(url, method) {
  const [path, query = ""] = (url ?? "/").split(/\?(.*)/s);
  const m = /^\/w(\d+)(\/.*)?$/.exec(path);
  if (m) {
    const n = Number(m[1]);
    return {
      port: 3001 + n,
      path: (m[2] ?? "/") + (query ? `?${query}` : ""),
    };
  }
  if (method === "POST" && RANDOM_WORKER_PATHS.has(path)) {
    return {
      port: 3001 + Math.floor(Math.random() * NUM_WORKERS),
      path: url,
    };
  }
  return { port: MASTER, path: url };
}

function forwardedHeaders(req) {
  const headers = { ...req.headers };
  const ip = req.socket.remoteAddress ?? "";
  headers["x-forwarded-for"] = headers["x-forwarded-for"]
    ? `${headers["x-forwarded-for"]}, ${ip}`
    : ip;
  headers["x-real-ip"] ??= ip;
  headers["x-forwarded-proto"] ??= "http";
  return headers;
}

const server = http.createServer((req, res) => {
  const target = route(req.url, req.method);
  const proxyReq = http.request(
    {
      host: "127.0.0.1",
      port: target.port,
      path: target.path,
      method: req.method,
      headers: forwardedHeaders(req),
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on("error", (err) => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    res.end(
      `Frente Orbital: el servidor del juego no responde (${err.message})`,
    );
  });
  // The browser gave up (closed tab, aborted fetch): drop the upstream
  // request too instead of leaving it open.
  res.on("close", () => {
    if (!res.writableFinished) proxyReq.destroy();
  });
  req.pipe(proxyReq);
});

server.on("upgrade", (req, socket, head) => {
  const target = route(req.url, req.method);
  const upstream = net.connect(target.port, "127.0.0.1", () => {
    const headers = forwardedHeaders(req);
    let raw = `${req.method} ${target.path} HTTP/${req.httpVersion}\r\n`;
    for (const [k, v] of Object.entries(headers)) {
      for (const value of Array.isArray(v) ? v : [v]) {
        raw += `${k}: ${value}\r\n`;
      }
    }
    upstream.write(raw + "\r\n");
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  const close = () => {
    socket.destroy();
    upstream.destroy();
  };
  upstream.on("error", close);
  socket.on("error", close);
});

server.listen(PORT, () => {
  console.log(`Frente Orbital: proxy escuchando en http://localhost:${PORT}`);
});
