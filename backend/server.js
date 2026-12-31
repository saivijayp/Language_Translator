/**
 * Language Translation Tool - Backend Server
 * ------------------------------------------
 * Built with Node.js and Express.
 * Keeps all translation API calls and private API keys on the server
 * so credentials are never exposed in frontend code.
 *
 * Translation flow:
 *  1. Primary: LibreTranslate API (configured via LIBRETRANSLATE_URL & LIBRETRANSLATE_API_KEY in .env)
 *  2. Optional fallback: Free MyMemory API when LibreTranslate requires a key or is unreachable
 *     (can be turned off by setting ENABLE_FALLBACK=false in .env).
 */

const path = require("path");
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

// Configuration loaded from environment variables (.env)
const PORT = Number(process.env.PORT) || 3000;
const OFFICIAL_LIBRETRANSLATE_URL = "https://libretranslate.com/translate";
const LIBRETRANSLATE_URL = (
  process.env.LIBRETRANSLATE_URL || OFFICIAL_LIBRETRANSLATE_URL
).trim();
const LIBRETRANSLATE_API_KEY = (process.env.LIBRETRANSLATE_API_KEY || "").trim();
const ENABLE_FALLBACK = process.env.ENABLE_FALLBACK !== "false";
const MYMEMORY_EMAIL = (process.env.MYMEMORY_EMAIL || "").trim();

const MAX_TEXT_LENGTH = 2000;
const REQUEST_TIMEOUT_MS = 10000;

// Check if the user has configured a working LibreTranslate setup
// (either an API key for the official instance, or a custom/self-hosted URL)
const isUsingOfficialLibreTranslate =
  LIBRETRANSLATE_URL.toLowerCase().includes("libretranslate.com");
const hasLibreTranslateReady =
  Boolean(LIBRETRANSLATE_API_KEY) || !isUsingOfficialLibreTranslate;

// Supported languages shown in the dropdown menus
const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "ta", name: "Tamil" },
  { code: "hi", name: "Hindi" },
  { code: "fr", name: "French" },
  { code: "es", name: "Spanish" },
  { code: "de", name: "German" },
  { code: "te", name: "Telugu" },
  { code: "kn", name: "Kannada" },
  { code: "ml", name: "Malayalam" },
  { code: "ar", name: "Arabic" },
  { code: "zh", name: "Chinese (Simplified)" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "nl", name: "Dutch" },
  { code: "tr", name: "Turkish" },
];

const VALID_TARGET_CODES = new Set(LANGUAGES.map((lang) => lang.code));
const VALID_SOURCE_CODES = new Set(["auto", ...VALID_TARGET_CODES]);

// Middleware
app.use(cors()); // Allows frontend requests if opened from a separate dev server
app.use(express.json({ limit: "100kb" })); // Parse incoming JSON request bodies

// Serve the static frontend folder from the same server (http://localhost:3000)
app.use(express.static(path.join(__dirname, "../frontend")));

/**
 * Helper: Performs fetch() with a timeout so slow external APIs do not hang forever.
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Helper: Calls the LibreTranslate API from the backend.
 * The API key (if configured) stays strictly on the server.
 */
async function translateWithLibreTranslate(text, source, target) {
  const payload = {
    q: text,
    source,
    target,
    format: "text",
  };

  // Only include api_key when set (self-hosted LibreTranslate often needs no key)
  if (LIBRETRANSLATE_API_KEY) {
    payload.api_key = LIBRETRANSLATE_API_KEY;
  }

  const response = await fetchWithTimeout(LIBRETRANSLATE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    throw new Error(`LibreTranslate returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    const apiMessage = data && data.error ? data.error : `HTTP ${response.status}`;
    throw new Error(`LibreTranslate error: ${apiMessage}`);
  }

  if (!data || typeof data.translatedText !== "string") {
    throw new Error("LibreTranslate response did not include translated text.");
  }

  return data.translatedText;
}

/**
 * Helper: Splits text into chunks that stay within a UTF-8 byte limit.
 * MyMemory enforces a 500-byte limit per request, and non-Latin scripts
 * (like Tamil, Hindi, Arabic, Japanese) use 2–3 bytes per character.
 */
function splitIntoByteSafeChunks(text, maxBytes = 450) {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) {
    return [text];
  }

  const chunks = [];
  // Split primarily on spaces/newlines while keeping whitespace intact
  const tokens = text.split(/(\s+)/);
  let current = "";

  for (const token of tokens) {
    const candidate = current + token;
    if (Buffer.byteLength(candidate, "utf8") <= maxBytes) {
      current = candidate;
      continue;
    }

    if (current.trim()) {
      chunks.push(current.trim());
      current = "";
    }

    // Handle a single very long token (e.g., text with no spaces)
    if (Buffer.byteLength(token, "utf8") > maxBytes) {
      let piece = "";
      for (const char of token) {
        if (Buffer.byteLength(piece + char, "utf8") > maxBytes) {
          if (piece) chunks.push(piece);
          piece = char;
        } else {
          piece += char;
        }
      }
      current = piece;
    } else {
      current = token;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Helper: Maps app language codes to MyMemory's expected codes.
 */
function toMyMemoryCode(code, isSource) {
  if (isSource && code === "auto") return "autodetect";
  if (code === "zh") return "zh-CN";
  return code;
}

/**
 * Helper: Calls the free MyMemory Translation API as a fallback.
 * Requires no API key so the internship project works immediately out of the box.
 */
async function translateWithMyMemory(text, source, target) {
  const sourceCode = toMyMemoryCode(source, true);
  const targetCode = toMyMemoryCode(target, false);
  const chunks = splitIntoByteSafeChunks(text, 450);
  const translatedParts = [];

  for (const chunk of chunks) {
    const params = new URLSearchParams({
      q: chunk,
      langpair: `${sourceCode}|${targetCode}`,
    });

    if (MYMEMORY_EMAIL) {
      params.set("de", MYMEMORY_EMAIL);
    }

    const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
    const response = await fetchWithTimeout(url, { method: "GET" });

    let data = null;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Fallback API returned an invalid response (HTTP ${response.status}).`);
    }

    if (!response.ok || (data && Number(data.responseStatus) !== 200)) {
      const apiMessage =
        (data && data.responseDetails) || `HTTP ${response.status}`;
      throw new Error(`Fallback API error: ${apiMessage}`);
    }

    if (!data || !data.responseData || typeof data.responseData.translatedText !== "string") {
      throw new Error("Fallback API response did not include translated text.");
    }

    let translated = data.responseData.translatedText;

    // MyMemory's public translation memory occasionally contains cached error strings
    // with HTTP 200 (e.g., "QUERY LENGTH LIMIT EXCEDEED..."). If seen, pick a clean match.
    if (/QUERY LENGTH LIMIT/i.test(translated)) {
      const cleanMatches = Array.isArray(data.matches)
        ? data.matches.filter(
            (m) =>
              m &&
              typeof m.translation === "string" &&
              m.translation.trim() &&
              !/QUERY LENGTH LIMIT/i.test(m.translation)
          )
        : [];
      const mtMatch = cleanMatches.find((m) => m["created-by"] === "MT!");
      if (mtMatch) {
        translated = mtMatch.translation;
      } else if (cleanMatches.length > 0) {
        translated = cleanMatches[0].translation;
      } else {
        throw new Error("Fallback API returned a cached limit error for this phrase.");
      }
    }

    translatedParts.push(translated);
  }

  return translatedParts.join(" ");
}

// ---------- API Routes ----------

/**
 * GET /api/health
 * Simple status check to confirm the backend server is running.
 */
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    libreTranslateConfigured: hasLibreTranslateReady,
    fallbackEnabled: ENABLE_FALLBACK,
  });
});

/**
 * GET /api/languages
 * Returns the list of supported languages for the frontend dropdowns.
 */
app.get("/api/languages", (req, res) => {
  res.json({ languages: LANGUAGES });
});

/**
 * POST /api/translate
 * Request body: { text: string, source: string, target: string }
 * Response body: { translatedText: string, source: string, target: string, provider: string }
 */
app.post("/api/translate", async (req, res) => {
  const { text, source, target } = req.body || {};

  // 1. Validate text input
  if (typeof text !== "string" || text.trim().length === 0) {
    return res.status(400).json({
      error: "Please enter some text to translate.",
    });
  }

  const trimmedText = text.trim();
  if (trimmedText.length > MAX_TEXT_LENGTH) {
    return res.status(400).json({
      error: `Text is too long. Please keep it within ${MAX_TEXT_LENGTH} characters.`,
    });
  }

  // 2. Validate source and target languages
  const cleanSource = typeof source === "string" ? source.trim().toLowerCase() : "";
  const cleanTarget = typeof target === "string" ? target.trim().toLowerCase() : "";

  if (!VALID_SOURCE_CODES.has(cleanSource)) {
    return res.status(400).json({
      error: "Please select a valid source language.",
    });
  }

  if (!VALID_TARGET_CODES.has(cleanTarget)) {
    return res.status(400).json({
      error: "Please select a valid target language.",
    });
  }

  if (cleanSource !== "auto" && cleanSource === cleanTarget) {
    return res.status(400).json({
      error: "Source and target languages are the same. Please select two different languages.",
    });
  }

  // 3. Call LibreTranslate first when configured (or when fallback is disabled)
  if (hasLibreTranslateReady || !ENABLE_FALLBACK) {
    try {
      const translatedText = await translateWithLibreTranslate(
        trimmedText,
        cleanSource,
        cleanTarget
      );

      return res.json({
        translatedText,
        source: cleanSource,
        target: cleanTarget,
        provider: "LibreTranslate",
      });
    } catch (libreError) {
      console.error("[LibreTranslate failed]", libreError.message);

      if (!ENABLE_FALLBACK) {
        const message = !hasLibreTranslateReady
          ? "LibreTranslate requires an API key. Add LIBRETRANSLATE_API_KEY in backend/.env or run a self-hosted LibreTranslate instance."
          : "Translation service is currently unavailable. Please try again in a moment.";

        return res.status(502).json({ error: message });
      }
    }
  }

  // 4. Fallback to MyMemory free API (no key required)
  try {
    const translatedText = await translateWithMyMemory(
      trimmedText,
      cleanSource,
      cleanTarget
    );

    return res.json({
      translatedText,
      source: cleanSource,
      target: cleanTarget,
      provider: "MyMemory (Free Fallback)",
    });
  } catch (fallbackError) {
    console.error("[MyMemory fallback failed]", fallbackError.message);

    const isTimeout = fallbackError.name === "AbortError";
    return res.status(502).json({
      error: isTimeout
        ? "The translation request timed out. Please check your internet connection and try again."
        : "Sorry, translation failed right now. Please try again in a moment.",
    });
  }
});

// Return JSON 404 for unknown API endpoints
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

// Start the server
app.listen(PORT, () => {
  console.log(`\n✅ Language Translation Tool server is running at http://localhost:${PORT}`);
  if (hasLibreTranslateReady) {
    console.log(`   Primary API: LibreTranslate (${LIBRETRANSLATE_URL})`);
  } else {
    console.log(
      "   Primary API: LibreTranslate (no API key configured in backend/.env)"
    );
    if (ENABLE_FALLBACK) {
      console.log(
        "   Active Mode: Using MyMemory free fallback so translation works right away."
      );
      console.log(
        "   Tip: Add LIBRETRANSLATE_API_KEY or a self-hosted LIBRETRANSLATE_URL in backend/.env to use LibreTranslate directly."
      );
    }
  }
  console.log("");
});
