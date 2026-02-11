# ChatSaver

A Chrome extension that downloads your AI chat conversations from **ChatGPT**, **Claude**, or **Gemini** as a well-formatted PDF — with one click.

## Why?

- ChatGPT, Claude, and Gemini have **no built-in PDF export**
- Copy-paste loses formatting (code blocks, lists, bold/italic)
- Screenshots are fragmented and tedious for long conversations
- You need a clean, shareable record of your AI conversations

## Features

- **Auto-detect platform** — recognizes ChatGPT, Claude, or Gemini from the active tab
- **Login detection** — prompts you to log in if needed
- **Full formatting** — preserves code blocks, lists, bold/italic, headings
- **Image capture** — embeds chat images directly into the PDF
- **Privacy-first** — all processing happens locally in your browser, zero data sent externally
- **Smart filenames** — auto-generates `ChatSaver_ChatGPT_2026-02-11.pdf`

## Supported Platforms

| Platform | Domain |
|----------|--------|
| ChatGPT  | `chatgpt.com` / `chat.openai.com` |
| Claude   | `claude.ai` |
| Gemini   | `gemini.google.com` |

## Installation

1. Clone this repository:
   ```bash
   git clone https://github.com/YOUR_USERNAME/ChatSaver.git
   ```
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top-right corner)
4. Click **Load unpacked** and select the cloned folder
5. The ChatSaver icon will appear in your extensions toolbar

## Usage

1. Navigate to a ChatGPT, Claude, or Gemini conversation
2. Click the **ChatSaver** extension icon
3. The popup will show the detected platform and message count
4. Click **Download as PDF**
5. Your conversation is saved as a formatted PDF

## Tech Stack

- **Chrome Extension Manifest V3**
- **Vanilla JavaScript** (ES2022) — no build tools needed
- **jsPDF** — client-side PDF generation (CSP-safe, no iframes)
- **Native DOM APIs** — platform-specific CSS selectors for scraping

## Project Structure

```
ChatSaver/
├── manifest.json        # Extension manifest (MV3)
├── popup.html           # Extension popup UI
├── popup.js             # Popup logic — platform detection, download trigger
├── content.js           # Content script — DOM scraping, PDF generation
├── service-worker.js    # Minimal service worker
├── lib/
│   └── jspdf.umd.min.js  # jsPDF library (v2.5.1)
├── icons/               # Extension icons (16, 48, 128px)
├── docs/                # Documentation (plan, tech stack, rules)
├── PRD.md               # Product requirements document
└── .gitignore
```

## How It Works

1. **Popup** queries the active tab URL to detect the AI platform
2. **Content script** is injected into the page via `chrome.scripting.executeScript`
3. Content script uses **platform-specific DOM selectors** to scrape messages
4. Messages are converted to plain text with formatting preserved (code blocks, lists, headings)
5. Images are extracted and converted to base64 via canvas
6. **jsPDF** generates the PDF entirely client-side
7. PDF is downloaded with an auto-generated filename

## Permissions

| Permission | Why |
|------------|-----|
| `activeTab` | Access the current tab to detect platform and inject content script |
| `scripting` | Inject content script into AI platform pages for DOM scraping |

No data is collected, stored remotely, or transmitted. Everything stays in your browser.

## License

MIT
