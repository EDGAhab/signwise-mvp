// Netlify Function: AI contract review via Groq (free tier).
// Set GROQ_API_KEY in Netlify environment variables. Without it, the
// client falls back to the local rule-based analyzer.
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'POST only' }) };
  }
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    return { statusCode: 200, body: JSON.stringify({ fallback: true }) };
  }
  let text = '';
  try {
    text = String(JSON.parse(event.body || '{}').text || '').slice(0, 12000);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'bad json' }) };
  }
  if (!text) return { statusCode: 400, body: JSON.stringify({ error: 'no text' }) };

  const prompt = `You review contracts for risk flagging only, not legal advice. ` +
    `Return strict JSON: {"summary": string, "risks": [{"title": string, "level": "high"|"medium"|"low", "why": string}]}. ` +
    `Summary: plain language, parties, money, deadlines, obligations. Risks: clauses that could hurt either party.\n\nContract:\n${text}`;

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        response_format: { type: 'json_object' }
      })
    });
    if (!res.ok) return { statusCode: 200, body: JSON.stringify({ fallback: true }) };
    const data = await res.json();
    const parsed = JSON.parse(data.choices[0].message.content);
    return { statusCode: 200, body: JSON.stringify(parsed) };
  } catch {
    return { statusCode: 200, body: JSON.stringify({ fallback: true }) };
  }
};
