// Popup Script - ChatSaver Extension
console.log('ChatSaver Popup Loaded');

// DOM Elements
const platformBadge = document.getElementById('platformBadge');
const statusArea = document.getElementById('statusArea');
const downloadBtn = document.getElementById('downloadBtn');
const progressBar = document.getElementById('progressBar');
const progressFill = document.getElementById('progressFill');
const loginLink = document.getElementById('loginLink');
const loginAnchor = document.getElementById('loginAnchor');

// Platform config
const PLATFORMS = {
  chatgpt: { name: 'ChatGPT', loginUrl: 'https://chatgpt.com/auth/login', patterns: ['chatgpt.com', 'chat.openai.com'] },
  claude:  { name: 'Claude',  loginUrl: 'https://claude.ai/login',       patterns: ['claude.ai'] },
  gemini:  { name: 'Gemini',  loginUrl: 'https://accounts.google.com/signin', patterns: ['gemini.google.com'] }
};

// State
let currentPlatform = null;
let activeTabId = null;

// Detect platform from URL string
function detectPlatform(url) {
  if (!url) return null;
  for (const [key, config] of Object.entries(PLATFORMS)) {
    if (config.patterns.some(p => url.includes(p))) return key;
  }
  return null;
}

// On popup open — detect platform directly from tab URL
async function init() {
  try {
    // Get active tab directly — no service worker needed
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log('Active tab:', tab?.url);

    if (!tab?.url) {
      showStatus('No active tab found.', 'error');
      return;
    }

    activeTabId = tab.id;
    currentPlatform = detectPlatform(tab.url);

    if (!currentPlatform) {
      platformBadge.textContent = 'Not detected';
      showStatus('Navigate to ChatGPT, Claude, or Gemini to export a chat.');
      return;
    }

    const name = PLATFORMS[currentPlatform].name;
    platformBadge.textContent = name;
    platformBadge.className = `platform-badge ${currentPlatform}`;

    showStatus(`${name} detected. Checking page...`);

    // Inject content script and get status
    const result = await injectAndRun(tab.id, 'getStatus', { platform: currentPlatform });
    console.log('Status result:', result);

    if (result?.error) {
      showStatus(result.error, 'error');
      return;
    }

    if (!result?.loggedIn) {
      showStatus(`You're not logged in to ${name}. Please log in first.`, 'error');
      loginLink.style.display = 'block';
      loginAnchor.href = PLATFORMS[currentPlatform].loginUrl;
      return;
    }

    if (result.messageCount === 0) {
      showStatus(`${name} detected but no messages found. Start a conversation first.`);
      return;
    }

    // Ready!
    showStatus(`${name} — ${result.messageCount} message${result.messageCount !== 1 ? 's' : ''} found. Ready to export.`, 'success');
    downloadBtn.disabled = false;

  } catch (error) {
    console.error('Init failed:', error);
    showStatus(`Error: ${error.message}`, 'error');
  }
}

// Inject content script and run a command
async function injectAndRun(tabId, command, data = {}) {
  // Inject html2pdf first (needed for export)
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['lib/jspdf.umd.min.js']
    });
  } catch (e) {
    console.log('html2pdf injection:', e.message);
  }

  // Inject content script
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js']
    });
  } catch (e) {
    console.error('Content script injection failed:', e);
    return { error: 'Cannot access this page. Try refreshing the tab.' };
  }

  // Execute the command via message
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: command, ...data }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Message error:', chrome.runtime.lastError.message);
        resolve({ error: chrome.runtime.lastError.message });
      } else {
        resolve(response);
      }
    });
  });
}

function showStatus(message, type = '') {
  statusArea.textContent = message;
  statusArea.className = `status-area${type ? ' ' + type : ''}`;
}

function setProgress(percent) {
  progressBar.classList.add('active');
  progressFill.style.width = `${percent}%`;
}

// Download button click
downloadBtn.addEventListener('click', async () => {
  if (!currentPlatform || !activeTabId) return;

  downloadBtn.disabled = true;
  downloadBtn.textContent = 'Generating PDF...';
  showStatus('Scraping chat and generating PDF...');
  setProgress(10);

  try {
    const result = await injectAndRun(activeTabId, 'exportPdf', { platform: currentPlatform });
    console.log('Export result:', result);

    if (result?.success) {
      setProgress(100);
      showStatus('PDF downloaded successfully!', 'success');
      downloadBtn.textContent = 'Download as PDF';
      downloadBtn.disabled = false;
    } else {
      showStatus(result?.error || 'PDF generation failed.', 'error');
      downloadBtn.textContent = 'Download as PDF';
      downloadBtn.disabled = false;
    }
  } catch (error) {
    console.error('Export failed:', error);
    showStatus(`Export failed: ${error.message}`, 'error');
    downloadBtn.textContent = 'Download as PDF';
    downloadBtn.disabled = false;
  }
});

// Initialize
init();
