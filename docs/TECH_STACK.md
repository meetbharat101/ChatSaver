# ChatSaver — Tech Stack

## Core Technologies
- **Runtime:** Chrome Extension Manifest V3
- **Language:** Vanilla JavaScript (ES2022)
- **Build Tooling:** None (raw JS, no bundlers)

## PDF Generation
- **Library:** [html2pdf.js](https://github.com/eKoopmans/html2pdf.js)
  - Bundles `html2canvas` (renders HTML to canvas) + `jsPDF` (canvas to PDF)
  - Loaded as a bundled script in the content script context

## DOM Parsing
- Native DOM APIs (`querySelector`, `querySelectorAll`)
- Platform-specific CSS selectors for ChatGPT, Claude, and Gemini
- Fallback selectors for resilience against minor DOM changes

## Extension Architecture
```
Popup (UI) <-> Service Worker (Router) <-> Content Script (DOM Access)
```

## State & Storage
- `chrome.storage.local` for user preferences (if needed)
- `chrome.runtime.sendMessage` for one-time message passing

## Permissions
- `activeTab` — access the current tab
- `scripting` — inject content scripts on demand

## Testing
- Manual cross-platform verification
- No automated test framework needed for MVP
