// Cloudflare Worker — Gemini image-reading proxy for Quoteapp

// When the caller passes `catalog` (existing Pricing items), Gemini is asked
// to also match each extracted line against it by meaning — not exact text —
// so OCR noise, abbreviations, and unit-formatting differences (e.g. "sqmm"
// vs "sq mm") still resolve to the right catalog row. See docs/pricing.md
// and docs/quotations.md for how callers use the resulting `catalogId`.

const DEFAULT_MODEL = "gemini-3.8-flash";

function buildPrompt(catalog) {
  const hasCatalog = Array.isArray(catalog) && catalog.length > 0;

  const schema = hasCatalog
    ? `[{"name":"item description in English","qty":number,"rate":number or null,"catalogId":"id from the catalog list below, or null"}]`
    : `[{"name":"item description in English","qty":number,"rate":number or null}]`;

  const catalogField = hasCatalog
    ? `\n- catalogId: if this item clearly matches one in the catalog list below, its id — match by meaning, not exact text (tolerate OCR mistakes, abbreviations, word order, spacing, unit formatting like "sqmm" vs "sq mm"); if nothing matches confidently, use null`
    : "";

  const catalogBlock = hasCatalog
    ? `\n\nExisting catalog (id: name) — use these ids for catalogId matching:\n${catalog.map((c) => `${c.id}: ${c.name}`).join("\n")}`
    : "";

  return `You are reading an image or PDF of a handwritten or printed list of electrical materials (Indian market: wires, MCBs, sockets, lugs, pipes, fans, isolators, switches, etc.). The text may be in Telugu, English, or a mix — transliterate any Telugu text to English.

Focus ONLY on the document content — ignore any computer screens, backgrounds, or watermarks. For multi-page PDFs, extract items from ALL pages.

Extract EVERY line item from top to bottom. Return a JSON array only, no explanation:

${schema}

Field rules:
- name: what the item is, in English. Be specific — include wire size (e.g. "2.5 sqmm FR wire"), brand if visible, type/variant
- qty: the quantity for that line item (must be a positive number; if unclear, use 1)
- rate: the unit price per item, NOT the line total. If a line shows two numbers, the smaller is usually the unit rate and the larger is qty × rate. If no price is visible, use null${catalogField}

Important:
- Do NOT skip any item, even if partially illegible — give your best reading
- Do NOT merge multiple items into one line
- If the same item appears on multiple lines with different quantities, keep them separate
- Numbers in Indian notation: 1,00,000 = 100000

Return ONLY the JSON array, no markdown fences, no explanation.${catalogBlock}`;
}

function buildVerifyPrompt(items, catalog) {
  const hasCatalog = Array.isArray(catalog) && catalog.length > 0;

  const catalogBlock = hasCatalog
    ? `\n\nExisting catalog (id: name) for catalogId matching:\n${catalog.map((c) => `${c.id}: ${c.name}`).join("\n")}`
    : "";

  return `You are verifying an extraction from an image or PDF of electrical materials. The first pass extracted these items:

${JSON.stringify(items, null, 2)}

Look at the image again carefully and fix any errors:
1. Are any items MISSING from the list? Add them.
2. Are any item names misread? Correct them (transliterate Telugu to English).
3. Are qty and rate swapped on any line? The rate is the unit price (smaller number), qty is how many.
4. Are any items duplicated or merged that should be separate?
5. Are the rates unit prices (not line totals)?

Return the corrected JSON array in the same format. If everything looks correct, return the same array unchanged. Return ONLY the JSON array, no explanation.${catalogBlock}`;
}

async function callGemini(env, model, prompt, imageBase64, mimeType) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: imageBase64 } },
        ]}],
        generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
      }),
    }
  );
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

function parseItems(rawText) {
  if (!rawText) return null;
  const cleaned = rawText.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const arrMatch = cleaned.match(/\[[\s\S]*\]/);
  if (!arrMatch) return null;
  try {
    const items = JSON.parse(arrMatch[0]);
    return Array.isArray(items) ? items : null;
  } catch {
    return null;
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    if (url.pathname === "/list") {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${env.GEMINI_API_KEY}`);
      const d = await r.json();
      return json({ models: (d.models || []).map(m => m.name) });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: CORS });
    }

    let imageBase64, mimeType, catalog, model;
    try {
      const body = await request.json();
      imageBase64 = body.imageBase64;
      mimeType = body.mimeType || "image/jpeg";
      catalog = Array.isArray(body.catalog) ? body.catalog : [];
      model = (typeof body.model === "string" && body.model.trim()) || DEFAULT_MODEL;
    } catch {
      return json({ error: "Invalid request body" }, 400);
    }

    if (!imageBase64) return json({ error: "imageBase64 is required" }, 400);
    if (!env.GEMINI_API_KEY) return json({ error: "GEMINI_API_KEY secret not set on this worker" }, 500);

    // --- Pass 1: Extract ---
    let rawText = "";
    try {
      rawText = await callGemini(env, model, buildPrompt(catalog), imageBase64, mimeType);
    } catch (e) {
      return json({ error: `Gemini request failed: ${e.message}` }, 502);
    }

    let items = parseItems(rawText);

    if (!items || items.length === 0) {
      return json({
        items: [],
        confidence: "low",
        model,
        passes: 1,
        notes: rawText ? rawText.slice(0, 400) : "No response from Gemini",
      });
    }

    // --- Pass 2 (conditional): Verify & fix if extraction looks shaky ---
    const needsVerify = items.length <= 2 || items.some(it => !it.name || it.name.length < 2);
    let passes = 1;

    if (needsVerify) {
      try {
        const verifyText = await callGemini(env, model, buildVerifyPrompt(items, catalog), imageBase64, mimeType);
        const verified = parseItems(verifyText);
        if (verified && verified.length > 0) {
          items = verified;
          passes = 2;
        }
      } catch {
        // verification failed — use pass-1 results
      }
    }

    const confidence = passes === 2 ? "full" : "partial";
    return json({ items, confidence, model, passes, notes: "" });
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
