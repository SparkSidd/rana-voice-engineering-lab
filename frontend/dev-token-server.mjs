import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';

const AGENT_NAME = 'northstar-receptionist';
const MAX_BODY_BYTES = 4096;

function verifyAccessCode(submitted, expected) {
  if (typeof submitted !== 'string' || !submitted) return false;
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function stripQuotes(val) {
  const trimmed = val.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function validateLivekitUrl(rawUrl) {
  if (!rawUrl) return null;
  const cleaned = stripQuotes(rawUrl);
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
      return null;
    }
    return cleaned;
  } catch {
    return null;
  }
}

// Load .env from frontend/.env, root .env, and agent/.env if present (without extra dependencies)
for (const relPath of ['.env', '../.env', '../agent/.env']) {
  const envPath = path.resolve(process.cwd(), relPath);
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const key = trimmed.slice(0, eq).trim();
        const val = stripQuotes(trimmed.slice(eq + 1));
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

const port = Number(process.env.TOKEN_SERVER_PORT || 8787);

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.url === '/api/health' && req.method === 'GET') {
    const configured = Boolean(
      (process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL) &&
        process.env.LIVEKIT_API_KEY &&
        process.env.LIVEKIT_API_SECRET
    );
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, livekitConfigured: configured }));
    return;
  }

  if (req.url !== '/api/token' || req.method !== 'POST') {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const rawUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;
  const livekitUrl = validateLivekitUrl(rawUrl);
  const apiKey = process.env.LIVEKIT_API_KEY ? stripQuotes(process.env.LIVEKIT_API_KEY) : '';
  const apiSecret = process.env.LIVEKIT_API_SECRET ? stripQuotes(process.env.LIVEKIT_API_SECRET) : '';

  if (!rawUrl || !apiKey || !apiSecret) {
    res.writeHead(503);
    res.end(
      JSON.stringify({
        error:
          'LiveKit credentials missing. Configure LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET in .env.',
      })
    );
    return;
  }

  if (!livekitUrl) {
    res.writeHead(503);
    res.end(
      JSON.stringify({
        error:
          'Invalid LIVEKIT_URL on server. Expected a valid wss:// or ws:// WebSocket URL without surrounding quotes.',
      })
    );
    return;
  }

  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      res.writeHead(413);
      res.end(JSON.stringify({ error: 'Request body too large.' }));
      return;
    }
  }
  let parsed = {};
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    res.writeHead(400);
    res.end(JSON.stringify({ error: 'Invalid JSON' }));
    return;
  }

  const expectedAccessCode = process.env.RANA_DEMO_ACCESS_CODE
    ? stripQuotes(process.env.RANA_DEMO_ACCESS_CODE)
    : '';
  if (expectedAccessCode && !verifyAccessCode(parsed.accessCode, expectedAccessCode)) {
    res.writeHead(401);
    res.end(JSON.stringify({ error: 'Invalid or missing demo access code.' }));
    return;
  }

  const roomName =
    typeof parsed.roomName === 'string' && /^clinic-lab-[a-zA-Z0-9_-]{4,40}$/.test(parsed.roomName)
      ? parsed.roomName
      : `clinic-lab-${randomUUID().slice(0, 8)}`;

  const participantIdentity = `caller-${randomUUID().slice(0, 6)}`;
  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: typeof parsed.participantName === 'string' && parsed.participantName.trim() ? parsed.participantName.trim().slice(0, 40) : 'Demo Caller',
    ttl: '15m',
  });

  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: false,
    roomCreate: false,
  });

  token.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });

  const jwt = await token.toJwt();
  res.writeHead(200);
  res.end(JSON.stringify({ token: jwt, serverUrl: livekitUrl, roomName, participantIdentity }));
});

server.listen(port, () => {
  console.log(`[token-server] Listening on http://localhost:${port}`);
});
