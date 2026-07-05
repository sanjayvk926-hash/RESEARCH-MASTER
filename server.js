const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = '127.0.0.1';
const INDEX_PATH = path.join(__dirname, 'index.html');

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(payload));
}

function sendText(res, statusCode, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

async function proxyToGemini(payload) {
  const apiKey = payload.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    const error = new Error('Missing Gemini API key. Set GEMINI_API_KEY before starting the server.');
    error.statusCode = 500;
    throw error;
  }

  const modelName = payload.modelName || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

  const requestBody = {
    contents: [{ parts: [{ text: payload.promptText }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: payload.schema
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody)
  });

  const responseText = await response.text();
  let data = {};

  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    data = { raw: responseText };
  }

  if (!response.ok) {
    const message = data.error?.message || `Provider responded with ${response.status}`;
    const error = new Error(message);
    error.statusCode = response.status;
    throw error;
  }

  return data;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendText(res, 204, '');
    return;
  }

  if (req.url === '/api/gemini' && req.method === 'POST') {
    let body = '';

    req.on('data', chunk => {
      body += chunk;
    });

    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const data = await proxyToGemini(payload);
        sendJson(res, 200, data);
      } catch (error) {
        sendJson(res, error.statusCode || 500, {
          error: {
            message: error.message || 'Proxy request failed.'
          }
        });
      }
    });
    return;
  }

  if (req.url === '/' || req.url === '/index.html') {
    fs.readFile(INDEX_PATH, 'utf8', (err, content) => {
      if (err) {
        sendText(res, 500, 'Unable to read index.html');
        return;
      }
      sendText(res, 200, content, 'text/html; charset=utf-8');
    });
    return;
  }

  sendText(res, 404, 'Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`Research assistant server running at http://${HOST}:${PORT}`);
});
