/**
 * F5-TTS Smoke Test
 * Verifies the Node.js -> Python F5-TTS bridge is functional.
 * Run: node test-tts.js
 * Prerequisite: python f5_server.py must be running on port 8000
 */

const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');

const F5_TTS_URL = process.env.LOCAL_TTS_URL || 'http://127.0.0.1:8000/generate';
const OUTPUT_PATH = path.resolve('./temp/test_audio.wav');

// F5-TTS server ref audio config (must match your running server setup)
const REF_AUDIO = 'ref.wav';
const REF_TEXT = "But the CIA is an organization that protects itself. Vance had noticed Arthur's tears. He noticed the tremors in his hands. The erratic behavior. The hunter became the hunted.";

async function runSmokeTtest() {
  console.log('─'.repeat(60));
  console.log('  F5-TTS Bridge Smoke Test');
  console.log('─'.repeat(60));
  console.log(`  Target URL  : ${F5_TTS_URL}`);
  console.log(`  Output Path : ${OUTPUT_PATH}`);
  console.log('─'.repeat(60));

  // Step 1: Ensure temp directory exists
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  console.log('\n[1/4] Temp directory confirmed.');

  // Step 2: Check F5-TTS server is reachable before sending payload
  console.log('[2/4] Pinging F5-TTS server...');
  try {
    await axios.get('http://127.0.0.1:8000', { timeout: 5000 });
  } catch (err) {
    // FastAPI will return 404 on GET /, but a connection error means server is down
    if (err.code === 'ECONNREFUSED' || err.code === 'ECONNABORTED') {
      throw new Error(
        'F5-TTS server is not running. Start it first:\n  python f5_server.py'
      );
    }
    // 404/422 means server is alive but root path not defined — that is fine
    console.log('  Server is alive (received expected non-2xx on root ping).');
  }

  // Step 3: Send the TTS generation request
  console.log('[3/4] Sending TTS generation request...');
  const payload = {
    text: 'Hello world, this is a strict I/O test.',
    output_path: OUTPUT_PATH,
    ref_audio: REF_AUDIO,
    ref_text: REF_TEXT
  };

  console.log('  Payload:', JSON.stringify(payload, null, 4));

  let response;
  try {
    response = await axios.post(F5_TTS_URL, payload, {
      timeout: 300_000, // 5 min — model inference can be slow on first run
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    if (err.response) {
      // Server responded with an error status
      throw new Error(
        `F5-TTS server returned HTTP ${err.response.status}: ${JSON.stringify(err.response.data)}`
      );
    }
    // Network-level failure
    throw new Error(`Could not reach F5-TTS server: ${err.message}`);
  }

  if (response.status !== 200) {
    throw new Error(
      `Expected HTTP 200 from F5-TTS but received ${response.status}. Body: ${JSON.stringify(response.data)}`
    );
  }

  console.log(`  ✓ HTTP ${response.status} received. Server response:`, response.data);

  // Step 4: Verify the file actually landed on disk
  console.log('[4/4] Verifying output file on disk...');
  try {
    await fs.access(OUTPUT_PATH);
  } catch {
    throw new Error(
      `F5-TTS reported success but the output file was NOT found at:\n  ${OUTPUT_PATH}\n` +
      `This means the server wrote to a different path or failed silently.`
    );
  }

  const stats = await fs.stat(OUTPUT_PATH);
  if (stats.size === 0) {
    throw new Error(`Output file exists but is 0 bytes. The TTS engine may have failed silently.`);
  }

  console.log('\n' + '─'.repeat(60));
  console.log('  ✅ SMOKE TEST PASSED');
  console.log(`  Audio file  : ${OUTPUT_PATH}`);
  console.log(`  File size   : ${(stats.size / 1024).toFixed(1)} KB`);
  console.log('─'.repeat(60));
  console.log('\n  The Node -> Python F5-TTS bridge is functional.');
  console.log('  You are ready to implement Component 1.\n');
}

runSmokeTtest().catch(err => {
  console.error('\n' + '─'.repeat(60));
  console.error('  ❌ SMOKE TEST FAILED');
  console.error('─'.repeat(60));
  console.error(`\n  ${err.message}\n`);
  process.exit(1);
});
