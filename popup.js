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

// Login URLs per platform
const LOGIN_URLS = {
  chatgpt: 'https://chatgpt.com/auth/login',
  claude: 'https://claude.ai/login',
  gemini: 'https://accounts.google.com/signin'
};

// Platform display names
const PLATFORM_NAMES = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini'
};

// State
let currentPlatform = null;
let isReady = false;

// On popup open, check the active tab platform
async function checkPlatform() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'CHECK_PLATFORM' });
    console.log('Platform check response:', response);

    if (response?.error) {
      showError(response.error);
      return;
    }

    if (!response?.platform) {
      platformBadge.textContent = 'Not detected';
      statusArea.textContent = 'Navigate to ChatGPT, Claude, or Gemini to export a chat.';
      return;
    }

    currentPlatform = response.platform;
    const name = PLATFORM_NAMES[currentPlatform] || currentPlatform;

    // Update badge
    platformBadge.textContent = name;
    platformBadge.className = `platform-badge ${currentPlatform}`;

    if (!response.loggedIn) {
      statusArea.textContent = `You're not logged in to ${name}. Please log in first.`;
      statusArea.className = 'status-area error';
      loginLink.style.display = 'block';
      loginAnchor.href = LOGIN_URLS[currentPlatform] || '#';
      return;
    }

    if (response.messageCount === 0) {
      statusArea.textContent = `${name} detected but no messages found. Start a conversation first.`;
      return;
    }

    // Ready to export
    isReady = true;
    statusArea.textContent = `${name} detected — ${response.messageCount} message${response.messageCount !== 1 ? 's' : ''} found. Ready to export.`;
    statusArea.className = 'status-area success';
    downloadBtn.disabled = false;
  } catch (error) {
    console.error('Platform check failed:', error);
    showError('Could not connect to the page. Try refreshing the tab.');
  }
}

function showError(message) {
  statusArea.textContent = message;
  statusArea.className = 'status-area error';
  downloadBtn.disabled = true;
}

function setProgress(percent) {
  progressBar.classList.add('active');
  progressFill.style.width = `${percent}%`;
}

// Download button click
downloadBtn.addEventListener('click', async () => {
  if (!isReady || !currentPlatform) return;

  downloadBtn.disabled = true;
  downloadBtn.textContent = 'Generating PDF...';
  statusArea.textContent = 'Scraping chat and generating PDF...';
  statusArea.className = 'status-area';
  setProgress(10);

  try {
    const response = await chrome.runtime.sendMessage({ type: 'EXPORT_PDF' });
    console.log('Export response:', response);

    if (response?.success) {
      setProgress(100);
      statusArea.textContent = 'PDF downloaded successfully!';
      statusArea.className = 'status-area success';
      downloadBtn.textContent = 'Download as PDF';
      downloadBtn.disabled = false;
    } else {
      showError(response?.error || 'PDF generation failed.');
      downloadBtn.textContent = 'Download as PDF';
    }
  } catch (error) {
    console.error('Export failed:', error);
    showError(`Export failed: ${error.message}`);
    downloadBtn.textContent = 'Download as PDF';
  }
});

// Listen for progress updates from content script
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'EXPORT_PROGRESS') {
    setProgress(message.percent || 50);
    if (message.status) {
      statusArea.textContent = message.status;
    }
  }
});

// Initialize
checkPlatform();
