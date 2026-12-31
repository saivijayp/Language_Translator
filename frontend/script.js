/**
 * Language Translation Tool - Frontend Logic
 * ------------------------------------------
 * Sends translation requests to the Node.js/Express backend API.
 * No private API keys are stored in this file.
 */

// When served by the Express backend (on any port, e.g., http://localhost:3000 or 4000),
// use relative API paths. If opened directly as a local file or via VS Code Live Server,
// fall back to the default backend URL http://localhost:3000.
const API_BASE_URL =
  window.location.protocol === "file:" ||
  ((window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
    (window.location.port === "5500" || window.location.port === "5501"))
    ? "http://localhost:3000"
    : "";

const MAX_LENGTH = 2000;
const PLACEHOLDER_OUTPUT = "Your translated text will appear here...";

// Default language list (also refreshed from /api/languages if the server responds)
const DEFAULT_LANGUAGES = [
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

// DOM element references
const sourceLangSelect = document.getElementById("sourceLang");
const targetLangSelect = document.getElementById("targetLang");
const swapBtn = document.getElementById("swapBtn");
const sourceTextArea = document.getElementById("sourceText");
const charCountEl = document.getElementById("charCount");
const translatedOutputEl = document.getElementById("translatedOutput");
const loadingIndicatorEl = document.getElementById("loadingIndicator");
const providerBadgeEl = document.getElementById("providerBadge");
const errorBoxEl = document.getElementById("errorBox");
const errorMessageEl = document.getElementById("errorMessage");
const translateBtn = document.getElementById("translateBtn");
const translateBtnSpinner = document.getElementById("translateBtnSpinner");
const translateBtnText = document.getElementById("translateBtnText");
const copyBtn = document.getElementById("copyBtn");
const copyBtnText = document.getElementById("copyBtnText");
const copyStatusEl = document.getElementById("copyStatus");
const clearBtn = document.getElementById("clearBtn");

let currentTranslatedText = "";
let copyFeedbackTimer = null;

/**
 * Populates both language dropdown menus while preserving current selections.
 */
function populateLanguageDropdowns(languages) {
  const prevSource = sourceLangSelect.value || "en";
  const prevTarget = targetLangSelect.value || "fr";

  sourceLangSelect.innerHTML = "";
  targetLangSelect.innerHTML = "";

  // Add "Auto Detect" only to the Source Language dropdown
  const autoOption = document.createElement("option");
  autoOption.value = "auto";
  autoOption.textContent = "Auto Detect";
  sourceLangSelect.appendChild(autoOption);

  languages.forEach((lang) => {
    const sourceOption = document.createElement("option");
    sourceOption.value = lang.code;
    sourceOption.textContent = lang.name;
    sourceLangSelect.appendChild(sourceOption);

    const targetOption = document.createElement("option");
    targetOption.value = lang.code;
    targetOption.textContent = lang.name;
    targetLangSelect.appendChild(targetOption);
  });

  sourceLangSelect.value = prevSource;
  targetLangSelect.value = prevTarget;
  updateSwapButtonState();
}

/**
 * Loads the supported language list from the backend (falls back silently if offline).
 */
async function loadLanguagesFromServer() {
  try {
    const response = await fetch(`${API_BASE_URL}/api/languages`);
    if (!response.ok) return;
    const data = await response.json();
    if (Array.isArray(data.languages) && data.languages.length > 0) {
      populateLanguageDropdowns(data.languages);
    }
  } catch {
    // Keep DEFAULT_LANGUAGES already rendered in the dropdowns
  }
}

function updateCharCount() {
  charCountEl.textContent = `${sourceTextArea.value.length} / ${MAX_LENGTH}`;
}

function updateSwapButtonState() {
  swapBtn.disabled = sourceLangSelect.value === "auto";
}

function showError(message) {
  errorMessageEl.textContent = message;
  errorBoxEl.classList.remove("hidden");
}

function hideError() {
  errorMessageEl.textContent = "";
  errorBoxEl.classList.add("hidden");
}

function resetOutput() {
  currentTranslatedText = "";
  translatedOutputEl.textContent = PLACEHOLDER_OUTPUT;
  translatedOutputEl.classList.add("is-placeholder");
  providerBadgeEl.classList.add("hidden");
  providerBadgeEl.textContent = "";
  copyBtn.disabled = true;
  copyStatusEl.textContent = "";
}

function setLoading(isLoading) {
  translateBtn.disabled = isLoading;
  clearBtn.disabled = isLoading;
  sourceLangSelect.disabled = isLoading;
  targetLangSelect.disabled = isLoading;
  swapBtn.disabled = isLoading || sourceLangSelect.value === "auto";

  if (isLoading) {
    loadingIndicatorEl.classList.remove("hidden");
    translateBtnSpinner.classList.remove("hidden");
    translateBtnText.textContent = "Translating...";
    copyBtn.disabled = true;
  } else {
    loadingIndicatorEl.classList.add("hidden");
    translateBtnSpinner.classList.add("hidden");
    translateBtnText.textContent = "Translate";
    copyBtn.disabled = !currentTranslatedText;
  }
}

/**
 * Swaps the source and target languages (disabled when Source is Auto Detect).
 */
function swapLanguages() {
  if (sourceLangSelect.value === "auto") return;

  const temp = sourceLangSelect.value;
  sourceLangSelect.value = targetLangSelect.value;
  targetLangSelect.value = temp;
  hideError();
}

/**
 * Calls POST /api/translate on the backend and displays the result.
 */
async function handleTranslate() {
  const text = sourceTextArea.value.trim();
  const source = sourceLangSelect.value;
  const target = targetLangSelect.value;

  hideError();
  copyStatusEl.textContent = "";

  // Client-side friendly validation before calling the API
  if (!text) {
    showError("Please enter some text before clicking Translate.");
    sourceTextArea.focus();
    return;
  }

  if (source !== "auto" && source === target) {
    showError("Please choose two different languages for translation.");
    return;
  }

  setLoading(true);

  try {
    const response = await fetch(`${API_BASE_URL}/api/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text, source, target }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      throw new Error("Received an unexpected response from the server.");
    }

    if (!response.ok) {
      showError(data.error || "Translation failed. Please try again.");
      return;
    }

    // Safely display translated text using textContent (prevents HTML injection)
    currentTranslatedText = data.translatedText || "";
    translatedOutputEl.textContent = currentTranslatedText;
    translatedOutputEl.classList.remove("is-placeholder");

    if (data.provider) {
      providerBadgeEl.textContent = data.provider;
      providerBadgeEl.classList.remove("hidden");
    }
  } catch (error) {
    showError(
      "Could not reach the translation server. Make sure the Node.js backend is running on port 3000."
    );
    console.error("Translation request error:", error);
  } finally {
    setLoading(false);
  }
}

/**
 * Copies the translated text to the user's clipboard with visual confirmation.
 */
async function handleCopy() {
  if (!currentTranslatedText) return;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(currentTranslatedText);
    } else {
      // Fallback for older browsers or non-HTTPS origins
      const tempTextarea = document.createElement("textarea");
      tempTextarea.value = currentTranslatedText;
      tempTextarea.style.position = "fixed";
      tempTextarea.style.opacity = "0";
      document.body.appendChild(tempTextarea);
      tempTextarea.select();
      document.execCommand("copy");
      document.body.removeChild(tempTextarea);
    }

    copyBtnText.textContent = "Copied!";
    copyStatusEl.textContent = "Copied to clipboard";

    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      copyBtnText.textContent = "Copy";
      copyStatusEl.textContent = "";
    }, 2000);
  } catch {
    showError("Unable to copy text automatically. Please select and copy it manually.");
  }
}

/**
 * Clears both the input and output boxes and resets status messages.
 */
function handleClear() {
  sourceTextArea.value = "";
  updateCharCount();
  resetOutput();
  hideError();
  copyBtnText.textContent = "Copy";
  sourceTextArea.focus();
}

// ---------- Event Listeners ----------
translateBtn.addEventListener("click", handleTranslate);
copyBtn.addEventListener("click", handleCopy);
clearBtn.addEventListener("click", handleClear);
swapBtn.addEventListener("click", swapLanguages);

sourceLangSelect.addEventListener("change", () => {
  updateSwapButtonState();
  hideError();
});

targetLangSelect.addEventListener("change", hideError);

sourceTextArea.addEventListener("input", () => {
  updateCharCount();
  if (!errorBoxEl.classList.contains("hidden")) {
    hideError();
  }
});

// Keyboard shortcut: Ctrl + Enter (or Cmd + Enter on Mac) to translate
sourceTextArea.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    handleTranslate();
  }
});

// ---------- Initialize App ----------
populateLanguageDropdowns(DEFAULT_LANGUAGES);
updateCharCount();
loadLanguagesFromServer();
