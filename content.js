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

  // ── Image Extraction ───────────────────────────────────────

  function extractImageSrcs(containerEl) {
    const imgs = containerEl.querySelectorAll('img');
    const srcs = [];
    imgs.forEach(img => {
      const src = img.src || img.getAttribute('src');
      if (src && !src.startsWith('data:image/svg') && !src.includes('icon') && !src.includes('avatar')) {
        srcs.push({ src, width: img.naturalWidth || img.width || 200, height: img.naturalHeight || img.height || 150 });
      }
    });
    return srcs;
  }

  async function imageToBase64(src) {
    try {
      // If already a data URL, return as-is
      if (src.startsWith('data:')) {
        return src;
      }
      // Try fetching and converting via canvas
      const img = new Image();
      img.crossOrigin = 'anonymous';
      return new Promise((resolve) => {
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const dataUrl = canvas.toDataURL('image/png');
            resolve(dataUrl);
          } catch (e) {
            console.log('ChatSaver: canvas toDataURL failed (CORS):', e.message);
            resolve(null);
          }
        };
        img.onerror = () => {
          console.log('ChatSaver: image load failed:', src.substring(0, 80));
          resolve(null);
        };
        img.src = src;
      });
    } catch (e) {
      console.log('ChatSaver: imageToBase64 error:', e.message);
      return null;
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
          messages.push({ role, html, images: extractImageSrcs(contentEl) });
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
        messages.push({ role, html, images: extractImageSrcs(contentEl) });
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
        allMsgs.push({ el, role: 'user', html: contentEl.innerHTML?.trim(), images: extractImageSrcs(contentEl) });
      });
      assistantMsgs.forEach(el => {
        const contentEl = el.querySelector('.prose, [class*="markdown"], [class*="content"]') || el;
        allMsgs.push({ el, role: 'assistant', html: contentEl.innerHTML?.trim(), images: extractImageSrcs(contentEl) });
      });

      // Sort by DOM position
      allMsgs.sort((a, b) => {
        const pos = a.el.compareDocumentPosition(b.el);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });

      allMsgs.forEach(m => {
        if (m.html && m.html.length > 1) {
          messages.push({ role: m.role, html: m.html, images: m.images || [] });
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
        messages.push({ role, html, images: extractImageSrcs(contentEl) });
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
            messages.push({ role: 'user', html: div.innerHTML, images: extractImageSrcs(div) });
          } else if (hasAssistantIndicator) {
            messages.push({ role: 'assistant', html: div.innerHTML, images: extractImageSrcs(div) });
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
        allMsgs.push({ el, role: 'user', html: el.innerHTML?.trim(), images: extractImageSrcs(el) });
      });
      modelResponses.forEach(el => {
        allMsgs.push({ el, role: 'assistant', html: el.innerHTML?.trim(), images: extractImageSrcs(el) });
      });
      allMsgs.sort((a, b) => {
        const pos = a.el.compareDocumentPosition(b.el);
        return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
      allMsgs.forEach(m => {
        if (m.html && m.html.length > 1) {
          messages.push({ role: m.role, html: m.html, images: m.images || [] });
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
          messages.push({ role: isUser ? 'user' : 'assistant', html, images: extractImageSrcs(el) });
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
        messages.push({ role: isUser ? 'user' : 'assistant', html: turn.innerHTML, images: extractImageSrcs(turn) });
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

  // Strip emojis and replace with text markers (jsPDF Helvetica can't render Unicode emoji)
  function stripEmojis(text) {
    // Replace common emoji patterns with readable markers
    // Emoji ranges: most emojis are in U+1F000-U+1FAFF, U+2600-U+27BF, U+FE00-U+FE0F, etc.
    return text
      .replace(/[\u{1F600}-\u{1F64F}]/gu, '')   // emoticons
      .replace(/[\u{1F300}-\u{1F5FF}]/gu, '')   // symbols & pictographs
      .replace(/[\u{1F680}-\u{1F6FF}]/gu, '')   // transport & map
      .replace(/[\u{1F1E0}-\u{1F1FF}]/gu, '')   // flags
      .replace(/[\u{2600}-\u{27BF}]/gu, '*')    // misc symbols → bullet
      .replace(/[\u{1F900}-\u{1F9FF}]/gu, '')   // supplemental symbols
      .replace(/[\u{1FA00}-\u{1FA6F}]/gu, '')   // chess symbols
      .replace(/[\u{1FA70}-\u{1FAFF}]/gu, '')   // symbols extended
      .replace(/[\u{2702}-\u{27B0}]/gu, '*')    // dingbats → bullet
      .replace(/[\u{FE00}-\u{FE0F}]/gu, '')     // variation selectors
      .replace(/[\u{200D}]/gu, '')               // zero-width joiner
      .replace(/[\u{20E3}]/gu, '')               // combining enclosing keycap
      .replace(/[\u{E0020}-\u{E007F}]/gu, '')   // tags
      .replace(/\*{2,}/g, ' * ')                 // collapse multiple bullets
      .replace(/\s{2,}/g, ' ');                  // collapse multiple spaces
  }

  // Fix spaced-out text caused by CSS letter-spacing in innerText
  function fixSpacedText(text) {
    // Detect pattern: single chars separated by spaces like "A I   R i v a l r y"
    // These occur when headings/bold have letter-spacing CSS
    return text.replace(/\b([A-Za-z]) ([A-Za-z]) ([A-Za-z]) ([A-Za-z])/g, (match) => {
      // If we see 4+ single chars separated by spaces, collapse them
      const collapsed = match.replace(/ /g, '');
      return collapsed;
    }).replace(/(?<![a-zA-Z])([A-Za-z])(?: ([A-Za-z])){3,}/g, (match) => {
      // More robust: collapse any sequence of 4+ spaced single chars
      return match.replace(/ /g, '');
    });
  }

  function htmlToPlainText(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html;

    // Remove buttons, SVGs, scripts, interactive elements
    const removeSelectors = 'button, svg, script, style, [class*="copy"], [class*="action"], [class*="toolbar"], [class*="icon-"], nav, header, footer';
    temp.querySelectorAll(removeSelectors).forEach(el => el.remove());
    temp.querySelectorAll('[aria-hidden="true"]').forEach(el => el.remove());

    // Strip letter-spacing from all elements to prevent spaced-out text in innerText
    temp.querySelectorAll('*').forEach(el => {
      el.style.letterSpacing = 'normal';
      el.style.wordSpacing = 'normal';
    });

    // Convert headings to bold markers
    temp.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(el => {
      const headingText = el.textContent.trim();
      el.textContent = '\n' + headingText + '\n';
    });

    // Convert <strong>/<b> — keep text, just ensure no weird spacing
    temp.querySelectorAll('strong, b').forEach(el => {
      el.style.letterSpacing = 'normal';
    });

    // Convert code blocks to indented text
    temp.querySelectorAll('pre').forEach(el => {
      const codeText = el.textContent;
      const indented = codeText.split('\n').map(line => '    ' + line).join('\n');
      el.textContent = '\n[code]\n' + indented + '\n[/code]\n';
    });

    // Inline code
    temp.querySelectorAll('code').forEach(el => {
      if (!el.closest('pre')) {
        el.textContent = '`' + el.textContent + '`';
      }
    });

    // Convert list items with proper numbering
    temp.querySelectorAll('ol').forEach(ol => {
      ol.querySelectorAll(':scope > li').forEach((li, i) => {
        const text = li.textContent.trim();
        li.textContent = `${i + 1}. ${text}`;
      });
    });
    temp.querySelectorAll('ul').forEach(ul => {
      ul.querySelectorAll(':scope > li').forEach(li => {
        const text = li.textContent.trim();
        li.textContent = `  * ${text}`;
      });
    });

    // Use textContent (not innerText) to avoid CSS-influenced spacing
    let text = temp.textContent || '';

    // Fix any remaining spaced-out text patterns
    text = fixSpacedText(text);

    // Strip emojis that jsPDF can't render
    text = stripEmojis(text);

    // Clean up whitespace
    text = text.replace(/\t/g, '    ');           // tabs to spaces
    text = text.replace(/\r\n/g, '\n');           // normalize line endings
    text = text.replace(/\n{3,}/g, '\n\n');       // collapse excessive blank lines
    text = text.replace(/^ +$/gm, '');            // remove lines with only spaces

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

      const pageWidth = doc.internal.pageSize.getWidth();  // 210mm
      const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
      const margin = 15;
      const contentLeft = margin + 5;
      const textWidth = pageWidth - margin * 2 - 10;  // usable text width
      const lineHeightFactor = 1.4;
      let y = margin;

      // ── Helper: write lines with auto page break, returns final y ──
      function writeText(text, fontSize, color, fontStyle) {
        doc.setFontSize(fontSize);
        doc.setTextColor(color[0], color[1], color[2]);
        doc.setFont('helvetica', fontStyle || 'normal');

        const lineH = fontSize * 0.3528 * lineHeightFactor; // pt to mm * factor
        const lines = doc.splitTextToSize(text, textWidth);

        for (const line of lines) {
          if (y + lineH > pageHeight - margin) {
            doc.addPage();
            y = margin;
          }
          doc.text(line, contentLeft, y);
          y += lineH;
        }
      }

      // ── Helper: calculate text height without rendering ──
      function calcTextHeight(text, fontSize) {
        doc.setFontSize(fontSize);
        const lineH = fontSize * 0.3528 * lineHeightFactor;
        const lines = doc.splitTextToSize(text, textWidth);
        return lines.length * lineH;
      }

      // ── Header ──
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 51, 51);
      doc.text('ChatSaver Export', pageWidth / 2, y, { align: 'center' });
      y += 9;

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(136, 136, 136);
      const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      doc.text(`${platformName} conversation - ${date}`, pageWidth / 2, y, { align: 'center' });
      y += 4;

      // Divider line
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.3);
      doc.line(margin, y, pageWidth - margin, y);
      y += 8;

      // ── Pre-load all images as base64 ──
      console.log('ChatSaver: pre-loading images...');
      const imageCache = new Map();
      for (const msg of messages) {
        if (msg.images && msg.images.length > 0) {
          for (const imgInfo of msg.images) {
            if (!imageCache.has(imgInfo.src)) {
              const base64 = await imageToBase64(imgInfo.src);
              if (base64) {
                imageCache.set(imgInfo.src, base64);
              }
            }
          }
        }
      }
      console.log('ChatSaver: loaded', imageCache.size, 'images');

      // ── Messages ──
      for (const msg of messages) {
        const isUser = msg.role === 'user';
        const label = isUser ? 'YOU' : platformName.toUpperCase();
        const text = htmlToPlainText(msg.html);

        if ((!text || text.length < 1) && (!msg.images || msg.images.length === 0)) continue;

        // Calculate total height for this message block
        const labelHeight = 8 * 0.3528 * lineHeightFactor + 2;
        const textHeight = text ? calcTextHeight(text, 9.5) : 0;
        // Estimate image height contribution
        let imgTotalHeight = 0;
        const maxImgWidth = textWidth;
        if (msg.images) {
          for (const imgInfo of msg.images) {
            if (imageCache.has(imgInfo.src)) {
              const scale = Math.min(maxImgWidth / (imgInfo.width || 200), 1);
              const imgH = (imgInfo.height || 150) * scale * 0.264583; // px to mm
              imgTotalHeight += Math.min(imgH, 120) + 4; // cap at 120mm + spacing
            }
          }
        }
        const blockHeight = labelHeight + textHeight + imgTotalHeight + 8;

        // If block fits on current page, draw background first
        // If not, we'll draw per-page backgrounds as we go
        const bgColor = isUser ? [240, 244, 255] : [245, 245, 245];
        const borderColor = isUser ? [199, 210, 254] : [220, 220, 220];
        const labelColor = isUser ? [67, 56, 202] : [5, 150, 105];

        // Check if we need a new page before starting
        if (y + 15 > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }

        // Draw background — either full block or just to page bottom
        const availableOnPage = pageHeight - margin - y;
        const bgHeight = Math.min(blockHeight, availableOnPage);
        doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
        doc.setDrawColor(borderColor[0], borderColor[1], borderColor[2]);
        doc.roundedRect(margin, y, pageWidth - margin * 2, bgHeight, 2, 2, 'FD');

        y += 4; // top padding

        // Label
        writeText(label, 8, labelColor, 'bold');
        y += 2;

        // Message text
        if (text && text.length > 0) {
          writeText(text, 9.5, [40, 40, 40], 'normal');
        }

        // Embed images
        if (msg.images && msg.images.length > 0) {
          for (const imgInfo of msg.images) {
            const base64 = imageCache.get(imgInfo.src);
            if (!base64) continue;

            // Calculate display dimensions (fit within text width, cap height)
            const origW = imgInfo.width || 200;
            const origH = imgInfo.height || 150;
            const scale = Math.min(maxImgWidth / origW, 1);
            let imgW = origW * scale * 0.264583; // px to mm
            let imgH = origH * scale * 0.264583;

            // Cap image height at 120mm
            if (imgH > 120) {
              const capScale = 120 / imgH;
              imgW *= capScale;
              imgH = 120;
            }

            // Page break if needed
            if (y + imgH + 4 > pageHeight - margin) {
              doc.addPage();
              y = margin;
            }

            y += 2; // spacing before image
            try {
              doc.addImage(base64, 'PNG', contentLeft, y, imgW, imgH);
              y += imgH + 2; // spacing after image
            } catch (e) {
              console.log('ChatSaver: addImage failed:', e.message);
            }
          }
        }

        y += 6; // bottom padding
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
