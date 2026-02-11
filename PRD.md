# ChatSaver — Product Requirements Document

## 1. Product Statement
**ChatSaver** is a Chrome extension that lets you download your current AI chat conversation as a well-formatted PDF with one click.

## 2. The "Why"
- ChatGPT, Claude, and Gemini have no built-in PDF export
- Copy-paste loses formatting (code blocks, lists, images)
- Screenshots are fragmented and tedious for long conversations
- Users need a clean, shareable record of their AI conversations

## 3. Supported Platforms
| Platform | Domain | Status |
|----------|--------|--------|
| ChatGPT  | `chatgpt.com` | Supported |
| Claude   | `claude.ai` | Supported |
| Gemini   | `gemini.google.com` | Supported |

## 4. Core Features (MVP)

### 4.1 Auto-Detect Platform
- Reads the active tab URL to determine which AI platform is open
- Shows detected platform in the popup badge

### 4.2 Login State Detection
- Checks if the user is logged in on the detected platform
- If not logged in: shows a friendly message and button to open the login page

### 4.3 DOM Scraping
- Platform-specific CSS selectors to extract chat messages
- Distinguishes user messages from assistant messages
- Preserves message order and conversation flow

### 4.4 Full Formatting Preservation
- Code blocks with syntax styling
- Bold, italic, and other inline formatting
- Ordered and unordered lists
- Images (embedded as base64 in PDF)
- Tables and other structured content

### 4.5 Client-Side PDF Generation
- Uses `jsPDF` for direct PDF generation (CSP-safe, no iframes or canvas injection)
- All processing happens in the browser — no data leaves the device
- Styled output with clear user/assistant message distinction

### 4.6 Smart Download
- Auto-generated filename: `ChatSaver_{Platform}_{YYYY-MM-DD}.pdf`
- Standard browser download dialog

## 5. Non-Functional Requirements
- **Privacy:** Zero data transmission — everything stays in the browser
- **Performance:** PDF generation in < 5 seconds for a typical conversation
- **No cloud dependency:** Works entirely offline after installation
- **Minimal permissions:** Only `activeTab` and `scripting`
