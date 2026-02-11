# Product Context — ChatSaver

## The Problem
AI chat platforms (ChatGPT, Claude, Gemini) lack native PDF export. Users who want to save, share, or archive their conversations must resort to:
- Copy-paste (loses formatting)
- Screenshots (fragmented, tedious)
- Third-party tools (privacy concerns, often paid)

## The Solution: ChatSaver
A Chrome extension that exports the current AI chat conversation as a well-formatted PDF with one click.
- **Universal:** Works on ChatGPT, Claude, and Gemini
- **Private:** Zero data egress — PDF generated entirely in-browser
- **Fast:** No network round-trips, < 5s for typical conversations

## How It Works
1. User opens a chat on ChatGPT, Claude, or Gemini
2. User clicks the ChatSaver extension icon
3. Extension auto-detects the platform and login state
4. User clicks "Download as PDF"
5. Extension scrapes the chat DOM, formats it, and generates a PDF locally
6. PDF downloads with an auto-generated filename

## Success Criteria
1. Works reliably on all 3 supported platforms
2. Preserves formatting: code blocks, bold/italic, lists, images
3. PDF generation completes in < 5 seconds for typical conversations
4. Zero data leaves the browser — fully private
