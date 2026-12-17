import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';
import { randomUUID, timingSafeEqual } from 'node:crypto';

const AGENT_NAME = 'northstar-receptionist';
const MAX_BODY_BYTES = 4096;

interface ApiRequest {
  method?: string;
  body?: { participantName?: string; roomName?: string; accessCode?: string } | string;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const ROOM_PREFIX = 'clinic-lab-';

function sanitizeRoomName(requested?: string): string {
  if (typeof requested === 'string' && /^clinic-lab-[a-zA-Z0-9_-]{4,40}$/.test(requested)) {
    return requested;
  }
  return `${ROOM_PREFIX}${randomUUID().slice(0, 8)}`;
}

function sanitizeIdentity(requested?: string): string {
  const cleaned = (requested || 'caller')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  return `${cleaned || 'caller'}-${randomUUID().slice(0, 6)}`;
}

function stripQuotes(val: string): string {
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

function validateLivekitUrl(rawUrl?: string): string | null {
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

function verifyAccessCode(submitted: unknown, expected: string): boolean {
  if (typeof submitted !== 'string' || !submitted) return false;
  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const expectedAccessCode = process.env.RANA_DEMO_ACCESS_CODE
    ? stripQuotes(process.env.RANA_DEMO_ACCESS_CODE)
    : '';
  if (!expectedAccessCode) {
    res.status(503).json({
      error:
        'Demo access protection is not configured on the server (missing RANA_DEMO_ACCESS_CODE).',
    });
    return;
  }

  const rawUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;
  const livekitUrl = validateLivekitUrl(rawUrl);
  const apiKey = process.env.LIVEKIT_API_KEY ? stripQuotes(process.env.LIVEKIT_API_KEY) : '';
  const apiSecret = process.env.LIVEKIT_API_SECRET ? stripQuotes(process.env.LIVEKIT_API_SECRET) : '';

  if (!rawUrl || !apiKey || !apiSecret) {
    res.status(503).json({
      error:
        'LiveKit server credentials are not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET on the server.',
    });
    return;
  }

  if (!livekitUrl) {
    res.status(503).json({
      error:
        'Invalid LIVEKIT_URL configured on server. Expected a valid wss:// or ws:// WebSocket URL.',
    });
    return;
  }

  let parsedBody: { participantName?: string; roomName?: string; accessCode?: string } = {};
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      res.status(413).json({ error: 'Request body too large.' });
      return;
    }
    try {
      parsedBody = JSON.parse(req.body);
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_BODY_BYTES) {
      res.status(413).json({ error: 'Request body too large.' });
      return;
    }
    parsedBody = req.body;
  }

  if (!verifyAccessCode(parsedBody.accessCode, expectedAccessCode)) {
    res.status(401).json({ error: 'Invalid or missing demo access code.' });
    return;
  }

  const roomName = sanitizeRoomName(parsedBody.roomName);
  const participantIdentity = sanitizeIdentity(parsedBody.participantName);

  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: parsedBody.participantName?.trim().slice(0, 40) || 'Demo Caller',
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

  // Explicitly dispatch the registered LiveKit agent once for this new room
  token.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });

  const jwt = await token.toJwt();
  res.status(200).json({
    token: jwt,
    serverUrl: livekitUrl,
    roomName,
    participantIdentity,
  });
}
