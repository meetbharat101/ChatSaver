// Content Script - ChatSaver Extension
// Runs in the context of ChatGPT, Claude, and Gemini pages
(() => {
  // Guard against multiple injections
  if (window.__chatSaverLoaded) return;
  window.__chatSaverLoaded = true;

  console.log('ChatSaver content script loaded');

  // ── Platform Detection ──────────────────────────────────────────

  function detectPlatform() {
    const url = window.location.hostname;
    if (url.includes('chatgpt.com') || url.includes('chat.openai.com')) return 'chatgpt';
    if (url.includes('claude.ai')) return 'claude';
    if (url.includes('gemini.google.com')) return 'gemini';
    return null;
  }

  // ── Login Detection ─────────────────────────────────────────────

  function isLoggedIn(platform) {
    switch (platform) {
      case 'chatgpt':
        // If on a login/auth page, not logged in
        if (window.location.pathname.includes('/auth')) return false;
        // Check for the main chat UI elements
        return !!(
          document.querySelector('main') &&
          !document.querySelector('[data-testid="login-button"]')
        );

      case 'claude':
        // Claude login page has /login in the path
        if (window.location.pathname.includes('/login')) return false;
        // Check for chat interface elements
        return !!(
          document.querySelector('[class*="conversation"]') ||
          document.querySelector('[class*="chat"]') ||
          document.querySelector('main')
        );

      case 'gemini':
        // Check if on a sign-in redirect or if main chat is visible
        if (window.location.pathname.includes('/signin')) return false;
        return !!(
          document.querySelector('main') ||
          document.querySelector('[class*="conversation"]')
        );

      default:
        return false;
    }
  }

  // ── DOM Scraping ────────────────────────────────────────────────

  // Selectors for each platform (with fallbacks)
  const SELECTORS = {
    chatgpt: {
      messageContainers: [
        '[data-message-author-role]',
        'div[class*="message"]',
        'article[data-testid^="conversation-turn"]'
      ],
      userRole: (el) => {
        const role = el.getAttribute('data-message-author-role');
        if (role === 'user') return 'user';
        if (role === 'assistant') return 'assistant';
        // Fallback: check for user-specific styling
        if (el.querySelector('[data-message-author-role="user"]')) return 'user';
        if (el.querySelector('[data-message-author-role="assistant"]')) return 'assistant';
        return 'unknown';
      },
      messageContent: (el) => {
        // Get the message content div
        const contentEl = el.querySelector('.markdown, .whitespace-pre-wrap, [class*="message-content"]');
        return contentEl || el;
      }
    },
    claude: {
      messageContainers: [
        '[class*="Message"]',
        '[data-testid*="message"]',
        'div[class*="turn"]',
        '.font-claude-message, .font-user-message'
      ],
      userRole: (el) => {
        const text = el.className || '';
        const testId = el.getAttribute('data-testid') || '';
        if (text.includes('human') || text.includes('user') || testId.includes('human') || testId.includes('user')) return 'user';
        if (text.includes('assistant') || text.includes('claude') || testId.includes('assistant')) return 'assistant';
        // Check for nested role indicators
        if (el.querySelector('[class*="human"], [class*="user"]')) return 'user';
        if (el.querySelector('[class*="assistant"], [class*="claude"]')) return 'assistant';
        return 'unknown';
      },
      messageContent: (el) => {
        const contentEl = el.querySelector('[class*="content"], [class*="markdown"], .prose');
        return contentEl || el;
      }
    },
    gemini: {
      messageContainers: [
        'message-content',
        '[class*="conversation-turn"]',
        'div[class*="query-content"], div[class*="response-content"]',
        '.conversation-container > div'
      ],
      userRole: (el) => {
        const tag = el.tagName?.toLowerCase() || '';
        const cls = el.className || '';
        const testId = el.getAttribute('data-testid') || '';
        if (tag === 'message-content') {
          // Gemini custom element — check attributes
          const author = el.getAttribute('data-author-type') || el.getAttribute('author');
          if (author === 'user' || author === '1') return 'user';
          if (author === 'model' || author === '0') return 'assistant';
        }
        if (cls.includes('query') || cls.includes('user') || testId.includes('user')) return 'user';
        if (cls.includes('response') || cls.includes('model') || testId.includes('model')) return 'assistant';
        return 'unknown';
      },
      messageContent: (el) => {
        const contentEl = el.querySelector('.markdown-main-panel, [class*="message-text"], [class*="content"]');
        return contentEl || el;
      }
    }
  };

  function scrapeMessages(platform) {
    const config = SELECTORS[platform];
    if (!config) return [];

    let elements = [];

    // Try each selector until we find messages
    for (const selector of config.messageContainers) {
      try {
        elements = document.querySelectorAll(selector);
        if (elements.length > 0) break;
      } catch (e) {
        console.log('Selector failed:', selector, e);
      }
    }

    if (elements.length === 0) return [];

    const messages = [];
    elements.forEach(el => {
      const role = config.userRole(el);
      const contentEl = config.messageContent(el);
      const html = contentEl.innerHTML;

      // Skip empty or tiny messages (likely UI artifacts)
      if (!html || html.trim().length < 2) return;

      messages.push({ role, html });
    });

    return messages;
  }

  // ── PDF Generation ──────────────────────────────────────────────

  function buildHtmlDocument(messages, platform) {
    const platformNames = {
      chatgpt: 'ChatGPT',
      claude: 'Claude',
      gemini: 'Gemini'
    };
    const platformName = platformNames[platform] || platform;
    const date = new Date().toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric'
    });

    let html = `
      <div style="font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; color: #1a1a1a;">
        <div style="text-align: center; margin-bottom: 30px; padding-bottom: 15px; border-bottom: 2px solid #e5e5e5;">
          <h1 style="font-size: 22px; margin: 0 0 5px 0; color: #333;">ChatSaver Export</h1>
          <p style="font-size: 13px; color: #888; margin: 0;">${platformName} conversation — ${date}</p>
        </div>
    `;

    messages.forEach((msg, i) => {
      const isUser = msg.role === 'user';
      const label = isUser ? 'You' : platformName;
      const bgColor = isUser ? '#f0f4ff' : '#ffffff';
      const borderColor = isUser ? '#c7d2fe' : '#e5e5e5';
      const labelColor = isUser ? '#4338ca' : '#059669';

      html += `
        <div style="margin-bottom: 16px; padding: 14px 18px; background: ${bgColor}; border: 1px solid ${borderColor}; border-radius: 10px; page-break-inside: avoid;">
          <div style="font-size: 11px; font-weight: 700; color: ${labelColor}; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">${label}</div>
          <div style="font-size: 14px; line-height: 1.7; overflow-wrap: break-word;">
            ${msg.html}
          </div>
        </div>
      `;
    });

    html += '</div>';
    return html;
  }

  function generateFilename(platform) {
    const names = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
    const date = new Date().toISOString().slice(0, 10);
    return `ChatSaver_${names[platform] || platform}_${date}.pdf`;
  }

  async function exportToPdf(platform) {
    // Report progress
    chrome.runtime.sendMessage({ type: 'EXPORT_PROGRESS', percent: 20, status: 'Scraping messages...' }).catch(() => {});

    const messages = scrapeMessages(platform);
    if (messages.length === 0) {
      return { success: false, error: 'No messages found to export.' };
    }

    chrome.runtime.sendMessage({ type: 'EXPORT_PROGRESS', percent: 40, status: `Found ${messages.length} messages. Building PDF...` }).catch(() => {});

    const htmlContent = buildHtmlDocument(messages, platform);
    const filename = generateFilename(platform);

    // Create a temporary container for html2pdf
    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '0';
    container.style.width = '800px';
    container.innerHTML = htmlContent;
    document.body.appendChild(container);

    chrome.runtime.sendMessage({ type: 'EXPORT_PROGRESS', percent: 60, status: 'Rendering PDF...' }).catch(() => {});

    try {
      // Check if html2pdf is available
      if (typeof html2pdf === 'undefined') {
        throw new Error('html2pdf library not loaded. Please try again.');
      }

      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: filename,
          image: { type: 'jpeg', quality: 0.95 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            logging: false
          },
          jsPDF: {
            unit: 'mm',
            format: 'a4',
            orientation: 'portrait'
          },
          pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
        })
        .from(container)
        .save();

      chrome.runtime.sendMessage({ type: 'EXPORT_PROGRESS', percent: 100, status: 'Done!' }).catch(() => {});
      return { success: true };
    } catch (error) {
      console.error('PDF generation failed:', error);
      return { success: false, error: error.message };
    } finally {
      container.remove();
    }
  }

  // ── Message Handler ─────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('Content script received:', message.type);

    switch (message.type) {
      case 'GET_STATUS': {
        const platform = message.platform || detectPlatform();
        const loggedIn = isLoggedIn(platform);
        const messages = loggedIn ? scrapeMessages(platform) : [];
        sendResponse({
          platform,
          loggedIn,
          messageCount: messages.length
        });
        return true;
      }

      case 'EXPORT_PDF': {
        const platform = detectPlatform();
        exportToPdf(platform).then(result => {
          sendResponse(result);
        }).catch(error => {
          sendResponse({ success: false, error: error.message });
        });
        return true; // Keep channel open for async
      }

      default:
        break;
    }
  });
})();
