// Service Worker - ChatSaver Extension
console.log('ChatSaver SW Loaded');

// Supported platform domains
const PLATFORM_PATTERNS = [
  { pattern: 'chatgpt.com', platform: 'chatgpt' },
  { pattern: 'chat.openai.com', platform: 'chatgpt' },
  { pattern: 'claude.ai', platform: 'claude' },
  { pattern: 'gemini.google.com', platform: 'gemini' }
];

// Detect platform from URL
function detectPlatformFromUrl(url) {
  if (!url) return null;
  for (const { pattern, platform } of PLATFORM_PATTERNS) {
    if (url.includes(pattern)) return platform;
  }
  return null;
}

// Get the active tab
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Inject content script and execute a function
async function executeInTab(tabId, func, args = []) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js']
  });
  // After injecting, send a message to the content script in that tab
  return results;
}

// Send message to content script in a specific tab
async function sendToContentScript(tabId, message) {
  return chrome.tabs.sendMessage(tabId, message);
}

// Message handler
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('SW received:', message.type);

  switch (message.type) {
    case 'CHECK_PLATFORM':
      handleCheckPlatform(sendResponse);
      return true;

    case 'EXPORT_PDF':
      handleExportPdf(sendResponse);
      return true;

    case 'EXPORT_PROGRESS':
      // Forward progress from content script to popup
      chrome.runtime.sendMessage(message).catch(() => {});
      break;

    default:
      console.log('Unknown message type:', message.type);
  }
});

// Check platform: inject content script and ask it to detect
async function handleCheckPlatform(sendResponse) {
  try {
    const tab = await getActiveTab();
    if (!tab?.url) {
      sendResponse({ error: 'No active tab found.' });
      return;
    }

    const platform = detectPlatformFromUrl(tab.url);
    if (!platform) {
      sendResponse({ platform: null });
      return;
    }

    // Inject content script
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (e) {
      console.error('Failed to inject content script:', e);
      sendResponse({ error: 'Cannot access this page. Try refreshing.' });
      return;
    }

    // Small delay to let content script initialize
    await new Promise(r => setTimeout(r, 100));

    // Ask content script for platform status
    const response = await sendToContentScript(tab.id, {
      type: 'GET_STATUS',
      platform
    });
    sendResponse(response);
  } catch (error) {
    console.error('handleCheckPlatform error:', error);
    sendResponse({ error: error.message });
  }
}

// Export PDF: tell content script to scrape and generate
async function handleExportPdf(sendResponse) {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) {
      sendResponse({ success: false, error: 'No active tab found.' });
      return;
    }

    // Inject html2pdf library first, then content script
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['lib/html2pdf.bundle.min.js']
      });
    } catch (e) {
      console.log('html2pdf may already be loaded:', e.message);
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (e) {
      console.log('Content script may already be loaded:', e.message);
    }

    await new Promise(r => setTimeout(r, 100));

    const response = await sendToContentScript(tab.id, { type: 'EXPORT_PDF' });
    sendResponse(response);
  } catch (error) {
    console.error('handleExportPdf error:', error);
    sendResponse({ success: false, error: error.message });
  }
}
