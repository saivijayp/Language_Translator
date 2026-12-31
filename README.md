# Language Translation Tool

A clean, beginner-friendly **Language Translation Tool** built as an internship mini project using HTML, CSS, JavaScript, Node.js, Express, and the LibreTranslate API (with an automatic free fallback so translation works right out of the box).

## Features

- Modern, light-themed responsive UI with blue and purple accent colors
- Side-by-side input and translated output panels (stacks cleanly on mobile)
- Source Language dropdown (with **Auto Detect**) and Target Language dropdown
- 18 supported languages: English, Tamil, Hindi, French, Spanish, German, Telugu, Kannada, Malayalam, Arabic, Chinese (Simplified), Japanese, Korean, Italian, Portuguese, Russian, Dutch, and Turkish
- Swap languages button (`⇄`)
- **Translate** button with loading indicator (`Ctrl + Enter` shortcut supported)
- **Copy** button with clipboard confirmation
- **Clear** button to reset input and output fields
- Friendly error messages for empty input, matching languages, or API failures
- Server-side API integration so private API keys are never exposed in frontend code

## Project Structure

```text
language-translation-tool/
├── backend/
│   ├── .env.example     # Sample environment variables (copy to .env)
│   ├── .gitignore       # Prevents committing node_modules and .env
│   ├── package.json     # Backend dependencies and scripts
│   └── server.js        # Express server + LibreTranslate/fallback API routes
├── frontend/
│   ├── index.html       # Main web page
│   ├── style.css        # Responsive light theme styling
│   └── script.js        # Frontend interaction & API calls
└── README.md
```

## Prerequisites

- [Node.js](https://nodejs.org/) **v18 or higher** (includes built-in `fetch` and `npm`)
- An internet connection (for external translation APIs)

Check if Node.js is installed:

```bash
node -v
npm -v
```

## How to Install and Run Locally

1. **Open a terminal** and navigate to the `backend` folder:

   ```bash
   cd language-translation-tool/backend
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **(Optional) Configure environment variables:**

   Copy `.env.example` to `.env`:

   - **Windows PowerShell:**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```

   *(Even if you skip this step, the backend automatically uses the free keyless MyMemory fallback so translation works immediately.)*

4. **Start the server:**

   ```bash
   npm start
   ```

   For auto-reload while editing code, you can run:

   ```bash
   npm run dev
   ```

5. **Open the app in your browser:**

   Visit **[http://localhost:3000](http://localhost:3000)**

   The Express server serves both the backend API (`/api/*`) and the frontend (`frontend/`) on the same port.

## Using LibreTranslate API (Recommended Setup)

The official public LibreTranslate instance (`https://libretranslate.com/translate`) requires an API key. This project supports two ways to use LibreTranslate:

### Option A: Official LibreTranslate API Key

1. Get an API key from [LibreTranslate Portal](https://portal.libretranslate.com).
2. Add it to `backend/.env` (**never** put it inside `frontend/`):

   ```env
   LIBRETRANSLATE_URL=https://libretranslate.com/translate
   LIBRETRANSLATE_API_KEY=your_private_api_key_here
   ```

3. Restart `npm start`.

### Option B: Free Self-Hosted LibreTranslate (Docker)

If you have Docker installed, you can run LibreTranslate locally for free with no API key:

```bash
docker run -ti --rm -p 5000:5000 libretranslate/libretranslate
```

Then update `backend/.env`:

```env
PORT=3000
LIBRETRANSLATE_URL=http://localhost:5000/translate
LIBRETRANSLATE_API_KEY=
```

*(Because Express runs on port `3000` by default, it won't conflict with LibreTranslate on port `5000`.)*

### Automatic Fallback Behavior

- When `LIBRETRANSLATE_API_KEY` is empty and the official `libretranslate.com` URL is used, the backend automatically falls back to the free [MyMemory Translation API](https://mymemory.translated.net/doc/spec.php) (no API key required, UTF-8 byte-safe chunking included) so the project works immediately during demos and internship reviews.
- Set `ENABLE_FALLBACK=false` in `backend/.env` if you want to enforce LibreTranslate-only mode.
- The badge on the output box shows which provider handled the translation.

## Backend API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Checks server status and configuration |
| `GET` | `/api/languages` | Returns the list of supported languages |
| `POST` | `/api/translate` | Translates text (`{ text, source, target }`) |

### Example `POST /api/translate` Request

```json
{
  "text": "Hello, how are you?",
  "source": "en",
  "target": "ta"
}
```

### Example Response

```json
{
  "translatedText": "வணக்கம், நீங்கள் எப்படி இருக்கிறீர்கள்?",
  "source": "en",
  "target": "ta",
  "provider": "MyMemory (Free Fallback)"
}
```

## Troubleshooting

- **`node` or `npm` is not recognized:** Install Node.js LTS from [nodejs.org](https://nodejs.org/), restart your terminal, and run `node -v` again.
- **Could not reach the translation server:** Make sure `npm start` is running inside the `backend/` folder and that nothing else is blocking port `3000`.
- **Port 3000 already in use:** Change `PORT=3001` in `backend/.env`, restart the server, and open `http://localhost:3001`.
- **Daily quota reached on fallback API:** Add your email to `MYMEMORY_EMAIL` in `backend/.env` to raise the free limit from 5,000 to 50,000 characters/day, or configure LibreTranslate using Option A or B above.
