import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { TokenVerifier } from 'livekit-server-sdk';

const TEST_KEY = 'test_api_key_32_bytes_minimum_len';
const TEST_SECRET = 'test_api_secret_32_bytes_min_len';
const TEST_URL = 'wss://example-demo.livekit.cloud';
const TEST_ACCESS_CODE = 'demo-secret-code';

function startTokenServer(extraEnv) {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', ['dev-token-server.mjs'], {
      cwd: process.cwd(),
      env: { ...process.env, ...extraEnv },
    });
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('Token server startup timeout'));
    }, 5000);

    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Listening')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (chunk) => {
      // Surface unexpected stderr only on failure
      void chunk;
    });
  });
}

async function runTests() {
  const port = 8798;
  const proc = await startTokenServer({
    TOKEN_SERVER_PORT: String(port),
    LIVEKIT_URL: TEST_URL,
    LIVEKIT_API_KEY: TEST_KEY,
    LIVEKIT_API_SECRET: TEST_SECRET,
    RANA_DEMO_ACCESS_CODE: TEST_ACCESS_CODE,
  });

  try {
    const verifier = new TokenVerifier(TEST_KEY, TEST_SECRET);

    // 0. Reject missing/wrong access code and oversized body without leaking secrets
    const unauthRes = await fetch(`http://localhost:${port}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantName: 'Evaluator One', accessCode: 'wrong' }),
    });
    assert.equal(unauthRes.status, 401);

    const bigRes = await fetch(`http://localhost:${port}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantName: 'A'.repeat(5000), accessCode: TEST_ACCESS_CODE }),
    });
    assert.equal(bigRes.status, 413);

    // 1. Two consecutive requests produce unique rooms and explicit agent dispatch
    const r1 = await fetch(`http://localhost:${port}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantName: 'Evaluator One', accessCode: TEST_ACCESS_CODE }),
    });
    assert.equal(r1.status, 200);
    const d1 = await r1.json();
    assert.equal(d1.serverUrl, TEST_URL);
    assert.match(d1.roomName, /^clinic-lab-[a-f0-9]{8}$/);
    assert.ok(d1.token);

    const r2 = await fetch(`http://localhost:${port}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantName: 'Evaluator Two', accessCode: TEST_ACCESS_CODE }),
    });
    assert.equal(r2.status, 200);
    const d2 = await r2.json();
    assert.notEqual(d1.roomName, d2.roomName, 'Each session must receive a unique room');

    // 2. Verify JWT claims: dispatch, least privilege, and 15m expiry
    const claims = await verifier.verify(d1.token);
    assert.ok(claims.roomConfig, 'roomConfig must be present in JWT');
    assert.equal(claims.roomConfig.agents.length, 1, 'Agent must be dispatched once per room');
    assert.equal(claims.roomConfig.agents[0].agentName, 'northstar-receptionist');
    assert.equal(claims.video.roomJoin, true);
    assert.equal(claims.video.room, d1.roomName);
    assert.equal(claims.video.canPublish, true);
    assert.equal(claims.video.canSubscribe, true);
    assert.equal(claims.video.canPublishData, true);
    assert.equal(claims.video.roomAdmin, false);
    assert.equal(claims.video.roomCreate, false);
    const payload = JSON.parse(
      Buffer.from(d1.token.split('.')[1], 'base64url').toString('utf8')
    );
    const issuedAt = payload.iat ?? payload.nbf;
    assert.equal(payload.exp - issuedAt, 900, 'Token TTL must be 15 minutes (900s)');

    // 3. Reject invalid HTTP method & malformed JSON without leaking secrets
    const getRes = await fetch(`http://localhost:${port}/api/token`, { method: 'GET' });
    assert.equal(getRes.status, 404);

    const badJsonRes = await fetch(`http://localhost:${port}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);
    const badText = await badJsonRes.text();
    assert.ok(!badText.includes(TEST_SECRET));

    console.log('ALL TOKEN & DISPATCH TESTS PASSED');
  } finally {
    proc.kill();
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
