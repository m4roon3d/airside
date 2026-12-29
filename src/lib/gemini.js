// Bring-your-own-key Gemini calls, straight from the browser.
export async function gemini(settings, prompt, { json = false, temperature = 0.4, signal } = {}) {
  if (!settings.geminiKey) throw new Error('No Gemini key');
  const model = (settings.geminiModel || 'gemini-flash-latest').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings.geminiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  if (!res.ok) {
    let msg = `Gemini error ${res.status}`;
    try { const e = await res.json(); if (e.error?.message) msg = e.error.message; } catch { /* */ }
    throw new Error(msg);
  }
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) throw new Error('Gemini returned no text');
  if (!json) return text;
  try { return JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()); } catch { throw new Error('Gemini returned text that is not JSON'); }
}
