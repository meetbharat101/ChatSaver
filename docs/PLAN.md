# ChatSaver — Implementation Plan

## Phase 1: Manifest & Popup Skeleton
- Update `manifest.json` with ChatSaver branding and permissions
- New popup UI with platform badge, status area, download button
- Remove offscreen-related permissions

## Phase 2: Platform Detection
- Content script checks active tab URL against known platform domains
- Reports detected platform back to popup via service worker
- Shows platform badge (ChatGPT / Claude / Gemini / Unknown)

## Phase 3: Login State Detection
- Content script checks for login page indicators on each platform
- If not logged in: popup shows friendly message + "Go to Login" button
- Platform-specific login page selectors

## Phase 4: DOM Scraping Engine
Platform-specific selectors for extracting chat messages:
- **ChatGPT:** Message containers with user/assistant role attributes
- **Claude:** Message blocks with human/assistant distinction
- **Gemini:** Conversation turn elements
- Each message extracted with role (user/assistant) and HTML content

## Phase 5: Content Formatting
- Normalize scraped HTML into consistent structure
- Preserve code blocks, bold/italic, lists, images
- Apply PDF-friendly styling (fonts, spacing, colors)
- Add visual distinction between user and assistant messages

## Phase 6: PDF Generation
- Integrate html2pdf.js for client-side PDF creation
- Configure page sizing, margins, and page break handling
- Generate filename: `ChatSaver_{Platform}_{YYYY-MM-DD}.pdf`
- Trigger browser download

## Phase 7: UX Polish
- Progress indicator during PDF generation
- Error states (unsupported page, scraping failure)
- Clean loading/disabled states on buttons

## Phase 8: Testing
- Manual verification on ChatGPT, Claude, and Gemini
- Test with various content types (code, images, long chats)
- Test logged-out state on each platform
