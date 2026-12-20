// A local stand-in for the Cloudflare Worker (same code, in-memory KV) for browser tests: node tests/dev_worker.mjs [port]
import worker from '../cloud/worker.js';
import http from 'node:http';
const kv = new Map();
const env = { EH_SAVES: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
const port = +process.argv[2] || 8787;
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = new Request('http://localhost:' + port + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
  const out = await worker.fetch(r, env);
  res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log('dev worker on ' + port));
