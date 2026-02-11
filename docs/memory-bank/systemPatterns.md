# System Patterns — ChatSaver

## Architecture
```
Popup (UI) <-> Service Worker (Router) <-> Content Script (DOM Access)
```

### The UI (Popup)
- *Role:* User-facing control panel.
- *Responsibility:* Shows detected platform, login state, download button, progress.
- *Restriction:* Does NOT access page DOM. Sends commands to service worker.

### The Manager (Service Worker)
- *Role:* Stateless message router.
- *Responsibility:* Routes messages between popup and content script. Injects content script via `chrome.scripting.executeScript`.
- *Restriction:* No persistent state in memory. No DOM access.

### The Worker (Content Script)
- *Role:* DOM accessor and PDF generator.
- *Responsibility:* Detects platform from URL. Checks login state. Scrapes chat messages. Builds formatted HTML. Generates PDF via html2pdf.js. Triggers download.
- *Why Content Script?* Only content scripts have access to the page DOM.

## Data Flow
```
1. User clicks extension icon -> Popup opens
2. Popup sends CHECK_PLATFORM to Service Worker
3. Service Worker injects content script into active tab
4. Content script detects platform + login state -> reports back
5. Popup displays platform badge + login status
6. User clicks "Download as PDF"
7. Popup sends EXPORT_PDF to Service Worker
8. Service Worker forwards to content script
9. Content script scrapes DOM -> builds HTML -> html2pdf generates PDF -> triggers download
10. Content script reports success/failure -> Popup updates UI
```

## Message Protocol
All messages follow: `{ type: 'ACTION_NAME', payload: { ... } }`

Key message types:
- `CHECK_PLATFORM` — popup asks SW to detect platform
- `PLATFORM_STATUS` — content script reports platform + login state
- `EXPORT_PDF` — popup requests PDF generation
- `EXPORT_PROGRESS` — content script reports generation progress
- `EXPORT_COMPLETE` — content script reports success
- `EXPORT_ERROR` — content script reports failure
