/**
 * server.js — Proxy Server untuk Langflow Chatbot
 * Fungsi utama:
 *   1. Menerima pesan dari frontend (toko-sparepart.html)
 *   2. Meneruskan ke Langflow API
 *   3. Mengekstrak balasan dari data.outputs[0].outputs[0].results.message.text
 *   4. Mengembalikan teks balasan ke frontend
 *
 * Jalankan: node server.js
 * Server berjalan di: http://localhost:3000
 */

const http = require('http');
const https = require('https');
const url = require('url');
const crypto = require('crypto');

// =============================================
// KONFIGURASI — Sesuaikan jika perlu
// =============================================
const CONFIG = {
  // Port server proxy ini berjalan
  SERVER_PORT: 3000,

  // Langflow endpoint
  LANGFLOW_HOST: 'localhost',
  LANGFLOW_PORT: 7860,
  LANGFLOW_FLOW_ID: '559df762-0d42-4f19-941f-f71bb23f74d4',

  // API Key Langflow (dari UI Langflow → Profile → API Keys)
  LANGFLOW_API_KEY: 'sk-EhLEoFCoqEGZEiwQMObx4sQQ3ZgoZI4cYljytm45snY',
};

// URL lengkap endpoint Langflow
const LANGFLOW_ENDPOINT = `http://${CONFIG.LANGFLOW_HOST}:${CONFIG.LANGFLOW_PORT}/api/v1/run/${CONFIG.LANGFLOW_FLOW_ID}`;

console.log('='.repeat(55));
console.log('  AutoParts Pro — Chatbot Proxy Server');
console.log('='.repeat(55));
console.log(`  Proxy    : http://localhost:${CONFIG.SERVER_PORT}`);
console.log(`  Langflow : ${LANGFLOW_ENDPOINT}`);
console.log('='.repeat(55));

// =============================================
// HELPER: Kirim JSON response
// =============================================
function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

// =============================================
// HELPER: Ekstrak teks balasan dari Langflow
// Path: data.outputs[0].outputs[0].results.message.text
// =============================================
function extractReply(data) {
  try {
    const text = data.outputs[0].outputs[0].results.message.text;
    if (text && typeof text === 'string' && text.trim() !== '') {
      return text.trim();
    }
    // Fallback path alternatif jika struktur sedikit berbeda
    const fallback = data?.outputs?.[0]?.outputs?.[0]?.messages?.[0]?.message;
    if (fallback) return fallback.trim();

    console.error('[extractReply] Teks tidak ditemukan di path yang diharapkan. Data:', JSON.stringify(data, null, 2));
    return null;
  } catch (err) {
    console.error('[extractReply] Gagal mengekstrak balasan:', err.message);
    console.error('[extractReply] Raw data:', JSON.stringify(data, null, 2));
    return null;
  }
}

// =============================================
// HELPER: Request ke Langflow
// =============================================
function callLangflow(userMessage, sessionId) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      output_type: 'chat',
      input_type: 'chat',
      input_value: userMessage,
      session_id: sessionId,
    });

    const options = {
      hostname: CONFIG.LANGFLOW_HOST,
      port: CONFIG.LANGFLOW_PORT,
      path: `/api/v1/run/${CONFIG.LANGFLOW_FLOW_ID}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'x-api-key': CONFIG.LANGFLOW_API_KEY,
      },
    };

    console.log(`[Langflow] → Mengirim pesan: "${userMessage}" (session: ${sessionId})`);

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        console.log(`[Langflow] ← HTTP ${res.statusCode}`);

        if (res.statusCode !== 200) {
          console.error(`[Langflow] Error HTTP ${res.statusCode}: ${body}`);
          reject(new Error(`Langflow merespons HTTP ${res.statusCode}: ${body}`));
          return;
        }

        let parsed;
        try {
          parsed = JSON.parse(body);
        } catch (e) {
          console.error('[Langflow] Gagal parse JSON response:', body);
          reject(new Error('Response Langflow bukan JSON valid'));
          return;
        }

        const reply = extractReply(parsed);
        if (!reply) {
          reject(new Error('Balasan kosong atau tidak ditemukan di response Langflow'));
          return;
        }

        console.log(`[Langflow] ✓ Balasan: "${reply.substring(0, 80)}${reply.length > 80 ? '...' : ''}"`);
        resolve(reply);
      });
    });

    req.on('error', (err) => {
      console.error('[Langflow] Koneksi gagal:', err.message);
      reject(new Error(`Tidak dapat terhubung ke Langflow di ${CONFIG.LANGFLOW_HOST}:${CONFIG.LANGFLOW_PORT} — pastikan Langflow sudah berjalan`));
    });

    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error('Request ke Langflow timeout (30 detik)'));
    });

    req.write(payload);
    req.end();
  });
}

// =============================================
// HTTP SERVER
// =============================================
const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url);

  // --- CORS preflight ---
  if (req.method === 'OPTIONS') {
    sendJSON(res, 204, {});
    return;
  }

  // --- Health check ---
  if (req.method === 'GET' && parsedUrl.pathname === '/health') {
    sendJSON(res, 200, {
      status: 'ok',
      langflow: LANGFLOW_ENDPOINT,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // --- Chat endpoint ---
  if (req.method === 'POST' && parsedUrl.pathname === '/chat') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      // Parse request body
      let reqData;
      try {
        reqData = JSON.parse(body);
      } catch {
        console.error('[Server] Request body bukan JSON valid:', body);
        sendJSON(res, 400, { error: 'Request body harus berupa JSON' });
        return;
      }

      const { message, session_id } = reqData;

      if (!message || typeof message !== 'string' || message.trim() === '') {
        sendJSON(res, 400, { error: 'Field "message" wajib diisi dan tidak boleh kosong' });
        return;
      }

      const sessionId = session_id || crypto.randomUUID();

      try {
        const reply = await callLangflow(message.trim(), sessionId);
        sendJSON(res, 200, { reply, session_id: sessionId });
      } catch (err) {
        console.error('[Server] Gagal mendapat balasan dari Langflow:', err.message);
        sendJSON(res, 502, { error: err.message });
      }
    });
    return;
  }

  // --- 404 untuk route lain ---
  sendJSON(res, 404, { error: `Route tidak ditemukan: ${req.method} ${req.url}` });
});

server.listen(CONFIG.SERVER_PORT, () => {
  console.log(`\n✅ Server berjalan di http://localhost:${CONFIG.SERVER_PORT}`);
  console.log(`   Endpoint chat   : POST http://localhost:${CONFIG.SERVER_PORT}/chat`);
  console.log(`   Health check    : GET  http://localhost:${CONFIG.SERVER_PORT}/health`);
  console.log('\n   Tekan Ctrl+C untuk menghentikan server\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Port ${CONFIG.SERVER_PORT} sudah digunakan. Ganti SERVER_PORT di CONFIG.\n`);
  } else {
    console.error('\n❌ Server error:', err.message);
  }
  process.exit(1);
});
