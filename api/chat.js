// Vercel serverless function. Environment variable: GEMINI_API_KEY
const FIREBASE_WEB_KEY = "AIzaSyB1cHHUwj9kXhNASYoOPmHi8Hh1GKfiWV8"; // Firebase web key (ашық кілт)
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.5-flash-lite"].filter(Boolean);

module.exports = async function handler(req, res) {
  const fail = (code, error) => res.status(code).json({ error });
  if (req.method !== "POST") return fail(405, "Тек POST");
  const key = process.env.GEMINI_API_KEY;
  if (!key) return fail(500, "Серверде GEMINI_API_KEY орнатылмаған");

  const { systemInstruction, contents, idToken } = req.body || {};
  if (!idToken) return fail(401, "Google аккаунтымен кіріңіз (Preview режимінде AI жұмыс істемейді)");
  if (typeof systemInstruction !== "string" || !Array.isArray(contents) || !contents.length ||
      JSON.stringify(req.body).length > 120000) return fail(400, "Сұраныс форматы қате немесе тым ұзын");

  try {
    const auth = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken })
    });
    if (!auth.ok) return fail(401, "Firebase сессиясы расталмады, қайта кіріңіз");

    let status = 502, message = "Gemini жауап бермеді";
    for (const model of MODELS) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { maxOutputTokens: 4096 }
        })
      });
      const data = await r.json().catch(() => ({}));
      const text = (data.candidates?.[0]?.content?.parts || [])
        .filter(p => !p.thought).map(p => p.text || "").join("").trim();
      if (r.ok && text) return res.status(200).json({ text, model });
      status = r.ok ? 502 : r.status;
      message = `[${model}] ${data.error?.message || "Бос жауап"}`;
      if (![404, 429, 500, 503].includes(status) && !r.ok) break;
    }
    return fail(status, message);
  } catch (e) {
    return fail(502, "Желі қатесі: " + e.message);
  }
};
