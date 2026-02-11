// Content Script - ChatSaver Extension
// Runs in the context of ChatGPT, Claude, and Gemini pages
(() => {
  // Guard against multiple injections — but allow re-registration of message listener
  if (window.__chatSaverLoaded) {
    console.log('ChatSaver content script already loaded, skipping re-init');
    return;
  }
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
        if (window.location.pathname.includes('/auth')) return false;
        return !!document.querySelector('article[data-testid^="conversation-turn"]') ||
               !!document.querySelector('[data-message-author-role]');

      case 'claude':
        if (window.location.pathname.includes('/login')) return false;
        return !!document.querySelector('[data-testid^="chat-message"]') ||
               !!document.querySelector('.font-claude-message') ||
               !!document.querySelector('main');

      case 'gemini':
        if (window.location.pathname.includes('/signin')) return false;
        return !!document.querySelector('.conversation-container') ||
               !!document.querySelector('message-content') ||
               !!document.querySelector('.chat-history');

      default:
        return false;
    }
  }

  // ── DOM Scraping ────────────────────────────────────────────────

  function scrapeChatGPT() {
    const messages = [];

    // Primary: article elements with data-turn attribute
    let turns = document.querySelectorAll('article[data-testid^="conversation-turn"]');

    if (turns.length === 0) {
      // Fallback: any element with data-message-author-role
      turns = document.querySelectorAll('[data-message-author-role]');
      turns.forEach(el => {
        const role = el.getAttribute('data-message-author-role');
        if (role !== 'user' && role !== 'assistant') return;
        const contentEl = el.querySelector('.markdown, .whitespace-pre-wrap') || el;
        const html = contentEl.innerHTML?.trim();
        if (html && html.length > 1) {
          messages.push({ role, html });
        }
      });
      return messages;
    }

    turns.forEach(article => {
      // Role from data-turn attribute on the article
      const role = article.getAttribute('data-turn');
      if (role !== 'user' && role !== 'assistant') return;

      // For user messages: look for the user text in whitespace-pre-wrap or the inner div
      // For assistant messages: look for .markdown.prose
      let contentEl;
      if (role === 'user') {
        contentEl = article.querySelector('.whitespace-pre-wrap') ||
                    article.querySelector('[data-message-author-role="user"]');
      } else {
        contentEl = article.querySelector('.markdown.prose') ||
                    article.querySelector('.markdown') ||
                    article.querySelector('[data-message-author-role="assistant"]');
      }

      if (!contentEl) return;

      const html = contentEl.innerHTML?.trim();
      if (html && html.length > 1) {
        messages.push({ role, html });
      }
    });

    return messages;
  }

  function scrapeClaude() {
    const messages = [];

    // Try multiple selector strategies for Claude
    // Strategy 1: data-testid based selectors
    const humanMsgs = document.querySelectorAll('[data-testid^="chat-message-human"], [data-testid^="user-message"]');
    const assistantMsgs = document.querySelectorAll('[data-testid^="chat-message-assistant"], [data-testid^="ai-message"]');

    if (humanMsgs.length > 0 || assistantMsgs.length > 0) {
      // Collect all messages with their position in DOM for ordering
      const allMsgs = [];
      humanMsgs.forEach(el => {
        const contentEl = el.querySelector('.prose, [class*="markdown"], [class*="content"]') || el;
        allMsgs.push({ el, role: 'user', html: contentEl.innerHTML?.trim() });
      });
      assistantMsgs.forEach(el => {
        const contentEl = el.querySelector('.prose, [class*="markdown"], [class*="content"]') || el;
        allMsgs.push({ el, role: 'assistant', html: contentEl.innerHTML?.trim() });
      });

      // Sort by DOM position
      allMsgs.sort((a, b) => {
        const pos = a.el.compareDocumentPosition(b.el);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });

      allMsgs.forEach(m => {
        if (m.html && m.html.length > 1) {
          messages.push({ role: m.role, html: m.html });
        }
      });
      return messages;
    }

    // Strategy 2: Look for message containers by class patterns
    const msgBlocks = document.querySelectorAll(
      '.font-claude-message, .font-user-message, [class*="MessageContent"], [class*="human-turn"], [class*="ai-turn"]'
    );

    msgBlocks.forEach(el => {
      const cls = el.className || '';
      let role = 'unknown';
      if (cls.includes('user') || cls.includes('human')) role = 'user';
      else if (cls.includes('claude') || cls.includes('ai') || cls.includes('assistant')) role = 'assistant';

      if (role === 'unknown') return;

      const contentEl = el.querySelector('.prose, [class*="markdown"]') || el;
      const html = contentEl.innerHTML?.trim();
      if (html && html.length > 1) {
        messages.push({ role, html });
      }
    });

    // Strategy 3: Walk the main conversation area
    if (messages.length === 0) {
      const conversationArea = document.querySelector('[class*="conversation"], main, [role="main"]');
      if (conversationArea) {
        // Look for alternating message pairs
        const allDivs = conversationArea.querySelectorAll(':scope > div');
        allDivs.forEach(div => {
          const text = div.textContent?.trim();
          if (!text || text.length < 2) return;
          // Try to detect role from content/structure
          const hasUserIndicator = div.querySelector('[class*="user"], [class*="human"]');
          const hasAssistantIndicator = div.querySelector('[class*="assistant"], [class*="claude"], .prose');
          if (hasUserIndicator) {
            messages.push({ role: 'user', html: div.innerHTML });
          } else if (hasAssistantIndicator) {
            messages.push({ role: 'assistant', html: div.innerHTML });
          }
        });
      }
    }

    return messages;
  }

  function scrapeGemini() {
    const messages = [];

    // Strategy 1: Look for user/model turn containers
    // Gemini uses Angular components, the rendered DOM has specific patterns
    const userQueries = document.querySelectorAll(
      '.query-text, .user-query, [class*="query-content"], [class*="user-text"]'
    );
    const modelResponses = document.querySelectorAll(
      '.model-response-text, .response-container .markdown, [class*="response-content"], [class*="model-text"]'
    );

    if (userQueries.length > 0 || modelResponses.length > 0) {
      const allMsgs = [];
      userQueries.forEach(el => {
        allMsgs.push({ el, role: 'user', html: el.innerHTML?.trim() });
      });
      modelResponses.forEach(el => {
        allMsgs.push({ el, role: 'assistant', html: el.innerHTML?.trim() });
      });
      allMsgs.sort((a, b) => {
        const pos = a.el.compareDocumentPosition(b.el);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
      allMsgs.forEach(m => {
        if (m.html && m.html.length > 1) {
          messages.push({ role: m.role, html: m.html });
        }
      });
      return messages;
    }

    // Strategy 2: message-content custom elements
    const msgContents = document.querySelectorAll('message-content');
    if (msgContents.length > 0) {
      msgContents.forEach(el => {
        const isUser = el.classList.contains('user') ||
                       el.getAttribute('data-author-type') === 'user' ||
                       el.closest('.user-query, [class*="query"]');
        const html = el.innerHTML?.trim();
        if (html && html.length > 1) {
          messages.push({ role: isUser ? 'user' : 'assistant', html });
        }
      });
      return messages;
    }

    // Strategy 3: Broad conversation container scan
    const container = document.querySelector('.conversation-container, .chat-history, [class*="conversation"]');
    if (container) {
      const turns = container.querySelectorAll(':scope > div, :scope > [class*="turn"]');
      let isUser = true; // Gemini typically starts with user
      turns.forEach(turn => {
        const text = turn.textContent?.trim();
        if (!text || text.length < 2) return;
        messages.push({ role: isUser ? 'user' : 'assistant', html: turn.innerHTML });
        isUser = !isUser;
      });
    }

    return messages;
  }

  function scrapeMessages(platform) {
    console.log('ChatSaver: scraping messages for platform:', platform);
    let messages = [];

    switch (platform) {
      case 'chatgpt':
        messages = scrapeChatGPT();
        break;
      case 'claude':
        messages = scrapeClaude();
        break;
      case 'gemini':
        messages = scrapeGemini();
        break;
    }

    console.log('ChatSaver: found', messages.length, 'messages');
    return messages;
  }

  // ── PDF Generation (jsPDF — no iframe/canvas, CSP-safe) ────────

  function htmlToPlainText(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html;

    // Remove buttons, SVGs, scripts, interactive elements
    const removeSelectors = 'button, svg, script, style, [class*="copy"], [class*="action"], [class*="toolbar"], [class*="icon-"], nav, header, footer';
    temp.querySelectorAll(removeSelectors).forEach(el => el.remove());
    temp.querySelectorAll('[aria-hidden="true"]').forEach(el => el.remove());

    // Convert code blocks to indented text
    temp.querySelectorAll('pre, code').forEach(el => {
      const codeText = el.textContent;
      const indented = codeText.split('\n').map(line => '    ' + line).join('\n');
      el.textContent = '\n' + indented + '\n';
    });

    // Convert list items
    temp.querySelectorAll('li').forEach((li, i) => {
      const parent = li.parentElement;
      const prefix = parent?.tagName === 'OL' ? `${i + 1}. ` : '  - ';
      li.textContent = prefix + li.textContent.trim();
    });

    // Get clean text with preserved line breaks
    let text = temp.innerText || temp.textContent || '';
    // Collapse excessive blank lines
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim();
  }

  function generateFilename(platform) {
    const names = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
    const date = new Date().toISOString().slice(0, 10);
    return `ChatSaver_${names[platform] || platform}_${date}.pdf`;
  }

  async function exportToPdf(platform) {
    const platformNames = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
    const platformName = platformNames[platform] || platform;

    const messages = scrapeMessages(platform);
    if (messages.length === 0) {
      return { success: false, error: 'No messages found to export. Make sure there is a conversation on the page.' };
    }

    console.log('ChatSaver: generating PDF with', messages.length, 'messages');

    try {
      if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {
        throw new Error('jsPDF library not loaded. Please try again.');
      }

      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      const usableWidth = pageWidth - margin * 2;
      let y = margin;

      // ── Helper: add text with word wrap and auto page break ──
      function addText(text, fontSize, color, isBold) {
        doc.setFontSize(fontSize);
        doc.setTextColor(color[0], color[1], color[2]);
        if (isBold) {
          doc.setFont('helvetica', 'bold');
        } else {
          doc.setFont('helvetica', 'normal');
        }

        const lines = doc.splitTextToSize(text, usableWidth - 10);
        const lineHeight = fontSize * 0.5;

        for (const line of lines) {
          if (y + lineHeight > pageHeight - margin) {
            doc.addPage();
            y = margin;
          }
          doc.text(line, margin + 5, y);
          y += lineHeight;
        }
      }

      // ── Header ──
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 51, 51);
      doc.text('ChatSaver Export', pageWidth / 2, y, { align: 'center' });
      y += 8;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(136, 136, 136);
      const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      doc.text(`${platformName} conversation — ${date}`, pageWidth / 2, y, { align: 'center' });
      y += 5;

      // Divider line
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.line(margin, y, pageWidth - margin, y);
      y += 10;

      // ── Messages ──
      for (const msg of messages) {
        const isUser = msg.role === 'user';
        const label = isUser ? 'YOU' : platformName.toUpperCase();
        const text = htmlToPlainText(msg.html);

        if (!text || text.length < 1) continue;

        // Check if we need a new page for the label + some text
        if (y + 15 > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }

        // Message background
        const bgColor = isUser ? [240, 244, 255] : [248, 248, 248];
        const labelColor = isUser ? [67, 56, 202] : [5, 150, 105];

        // Calculate message height (estimate)
        doc.setFontSize(10);
        const wrappedLines = doc.splitTextToSize(text, usableWidth - 10);
        const estimatedHeight = Math.min(wrappedLines.length * 5 + 14, pageHeight - margin * 2);

        // Draw background rectangle
        doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
        doc.setDrawColor(isUser ? 199 : 229, isUser ? 210 : 229, isUser ? 254 : 229);
        doc.roundedRect(margin, y - 2, usableWidth, Math.min(estimatedHeight, pageHeight - y - margin + 2), 2, 2, 'FD');

        // Label
        y += 4;
        addText(label, 8, labelColor, true);
        y += 2;

        // Message content
        addText(text, 10, [30, 30, 30], false);
        y += 8;
      }

      // Save
      const filename = generateFilename(platform);
      doc.save(filename);
      console.log('ChatSaver: PDF saved as', filename);
      return { success: true };

    } catch (error) {
      console.error('ChatSaver PDF generation failed:', error);
      return { success: false, error: error.message };
    }
  }

  // ── Message Handler ─────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('ChatSaver content script received:', message.type);

    switch (message.type) {
      case 'getStatus': {
        const platform = message.platform || detectPlatform();
        const loggedIn = isLoggedIn(platform);
        const msgs = loggedIn ? scrapeMessages(platform) : [];
        console.log('ChatSaver status:', { platform, loggedIn, messageCount: msgs.length });
        sendResponse({
          platform,
          loggedIn,
          messageCount: msgs.length
        });
        return true;
      }

      case 'exportPdf': {
        const platform = message.platform || detectPlatform();
        console.log('ChatSaver: starting PDF export for', platform);
        exportToPdf(platform).then(result => {
          console.log('ChatSaver: export result', result);
          sendResponse(result);
        }).catch(error => {
          console.error('ChatSaver: export error', error);
          sendResponse({ success: false, error: error.message });
        });
        return true;
      }

      default:
        console.log('ChatSaver: unknown message type', message.type);
        break;
    }
  });
})();
