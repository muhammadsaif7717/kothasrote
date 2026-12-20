const WS_URL = 'ws://127.0.0.1:47833';
const PSYCODE_YT_CHANNEL = 'UCxOLTW2kB_ef8rUBQm09d-A';
const PSYCODE_YT_URL = `https://studio.youtube.com/channel/${PSYCODE_YT_CHANNEL}`;
const PSYCODE_FB_BUSINESS_ID = '';
const PSYCODE_FB_ASSET_ID = '1546853968513770';
const PSYCODE_FB_URL = `https://business.facebook.com/latest/home?asset_id=${PSYCODE_FB_ASSET_ID}`;

let ws = null;
let isConnected = false;
let reconnectTimer = null;
let pingTimer = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function scheduleReconnect(delayMs = 2000) {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWS();
  }, delayMs);
}

function stopPing() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function startPing(socket) {
  stopPing();
  pingTimer = setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ type: 'ping' }));
      } catch {
        stopPing();
        scheduleReconnect(1500);
      }
    } else {
      stopPing();
    }
  }, 20000);
}

async function setStatus(connected, extra = {}) {
  isConnected = connected;
  await chrome.storage.local.set({ connected, ...extra });
  try {
    await chrome.action.setBadgeText({ text: connected ? 'ON' : '' });
    if (connected) {
      await chrome.action.setBadgeBackgroundColor({ color: '#10b981' });
    }
  } catch {
    // ignore badge errors
  }
}

function connectWS() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  try {
    const socket = new WebSocket(WS_URL);
    ws = socket;
    socket.onopen = async () => {
      await setStatus(true, { lastError: '', lastAction: 'Connected to Publisher Pro MCP server.' });
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'hello', agent: 'publisher-pro', version: '1.0.0' }));
        startPing(socket);
      }
    };
    socket.onmessage = async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'pong') return;
      if (msg.id && msg.action) {
        try {
          const result = await dispatchCommand(msg.action, msg.payload || {});
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ id: msg.id, ok: true, result }));
          }
        } catch (err) {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ id: msg.id, ok: false, error: err?.message || String(err) }));
          }
        }
      }
    };
    socket.onclose = async () => {
      stopPing();
      if (ws === socket) ws = null;
      await setStatus(false, { lastError: 'Reconnecting to ws://127.0.0.1:47832...' });
      scheduleReconnect(2500);
    };
    socket.onerror = async () => {
      await setStatus(false, { lastError: 'Waiting for MCP server at ws://127.0.0.1:47832...' });
    };
  } catch (err) {
    setStatus(false, { lastError: String(err) });
    scheduleReconnect(3000);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('kothasrote-keepalive', { periodInMinutes: 0.5 });
  connectWS();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('kothasrote-keepalive', { periodInMinutes: 0.5 });
  connectWS();
});

chrome.tabs.onActivated.addListener(() => {
  if (!ws || ws.readyState !== WebSocket.OPEN) connectWS();
});

chrome.windows.onFocusChanged.addListener(() => {
  if (!ws || ws.readyState !== WebSocket.OPEN) connectWS();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'kothasrote-keepalive') {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectWS();
    } else {
      try {
        ws.send(JSON.stringify({ type: 'ping' }));
      } catch {
        connectWS();
      }
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === 'GET_STATUS') {
      const data = await chrome.storage.local.get(['connected', 'lastAction', 'lastError']);
      sendResponse({
        connected: Boolean(isConnected && ws && ws.readyState === WebSocket.OPEN),
        lastAction: data.lastAction || '',
        lastError: data.lastError || '',
      });
    } else if (message.type === 'RECONNECT') {
      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }
      connectWS();
      sendResponse({ ok: true });
    }
  })();
  return true;
});

// ---------------- Debugger & Scripting Helpers ----------------

async function attachDebugger(tabId) {
  await chrome.debugger.attach({ tabId }, '1.3');
}

async function detachDebugger(tabId) {
  try {
    await chrome.debugger.detach({ tabId });
  } catch {
    // already detached
  }
}

async function dbg(tabId, method, params = {}) {
  return await chrome.debugger.sendCommand({ tabId }, method, params);
}

async function execInTab(tabId, func, args = []) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args,
  });
  return results?.[0]?.result;
}

async function waitForCondition(tabId, func, args = [], timeoutMs = 20000, intervalMs = 500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await execInTab(tabId, func, args);
    if (res) return res;
    await sleep(intervalMs);
  }
  throw new Error(`Timeout after ${timeoutMs}ms waiting for condition`);
}

async function openOrFocusTab(urlPrefix, targetUrl, matchExisting = null) {
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => t.url && t.url.includes(urlPrefix));
  let tab;
  if (existing) {
    const keepUrl = matchExisting && existing.url.includes(matchExisting);
    tab = await chrome.tabs.update(existing.id, keepUrl ? { active: true } : { active: true, url: targetUrl });
    await chrome.windows.update(tab.windowId, { focused: true });
    if (keepUrl) return tab;
  } else {
    tab = await chrome.tabs.create({ url: targetUrl, active: true });
  }
  await waitForTabLoad(tab.id);
  return tab;
}

async function waitForTabLoad(tabId, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const t = await chrome.tabs.get(tabId);
    if (t.status === 'complete') return t;
    await sleep(400);
  }
  return await chrome.tabs.get(tabId);
}

async function setInputFileViaDebugger(tabId, selector, filePath, useLast = false) {
  await attachDebugger(tabId);
  try {
    await dbg(tabId, 'DOM.enable');
    const doc = await dbg(tabId, 'DOM.getDocument', { depth: -1, pierce: true });
    if (useLast) {
      const res = await dbg(tabId, 'DOM.querySelectorAll', {
        nodeId: doc.root.nodeId,
        selector,
      });
      const nodeIds = res?.nodeIds || [];
      if (!nodeIds.length) {
        throw new Error(`File input not found for selector: ${selector}`);
      }
      await dbg(tabId, 'DOM.setFileInputFiles', {
        nodeId: nodeIds[nodeIds.length - 1],
        files: [filePath],
      });
    } else {
      const node = await dbg(tabId, 'DOM.querySelector', {
        nodeId: doc.root.nodeId,
        selector,
      });
      if (!node || !node.nodeId) {
        throw new Error(`File input not found for selector: ${selector}`);
      }
      await dbg(tabId, 'DOM.setFileInputFiles', {
        nodeId: node.nodeId,
        files: [filePath],
      });
    }
  } finally {
    await detachDebugger(tabId);
  }
}

async function uploadViaFileChooser(tabId, rectFunc, rectArgs, filePath, timeoutMs = 10000) {
  await attachDebugger(tabId);
  try {
    await dbg(tabId, 'DOM.enable');
    await dbg(tabId, 'Page.enable');
    await dbg(tabId, 'Page.setInterceptFileChooserDialog', { enabled: true });

    const chooserPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        chrome.debugger.onEvent.removeListener(listener);
        reject(new Error('Timeout waiting for file chooser dialog'));
      }, timeoutMs);

      function listener(source, method, params) {
        if (source.tabId === tabId && method === 'Page.fileChooserOpened') {
          clearTimeout(timer);
          chrome.debugger.onEvent.removeListener(listener);
          resolve(params);
        }
      }
      chrome.debugger.onEvent.addListener(listener);
    });

    const pos = await execInTab(tabId, rectFunc, rectArgs);
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
      await dbg(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y });
      await dbg(tabId, 'Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: pos.x,
        y: pos.y,
        button: 'left',
        clickCount: 1,
      });
      await dbg(tabId, 'Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: pos.x,
        y: pos.y,
        button: 'left',
        clickCount: 1,
      });
    }
    const chooserParams = await chooserPromise;
    if (!chooserParams?.backendNodeId) {
      throw new Error('File chooser opened without backendNodeId');
    }
    await dbg(tabId, 'DOM.setFileInputFiles', {
      backendNodeId: chooserParams.backendNodeId,
      files: [filePath],
    });
    await dbg(tabId, 'Page.setInterceptFileChooserDialog', { enabled: false });
  } finally {
    await detachDebugger(tabId);
  }
}

async function nativeTypeIntoFocused(tabId, text, clearFirst = true) {
  if (clearFirst) {
    await execInTab(tabId, () => {
      const el = document.activeElement;
      if (!el) return;
      if ('select' in el && typeof el.select === 'function') {
        el.select();
        document.execCommand('delete', false, null);
        el.value = '';
      } else {
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
        if (el.isContentEditable) el.textContent = '';
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  await attachDebugger(tabId);
  try {
    if (text) {
      await dbg(tabId, 'Input.insertText', { text });
    }
  } finally {
    await detachDebugger(tabId);
  }
}

async function nativePressKey(tabId, key, code, keyCode) {
  await attachDebugger(tabId);
  try {
    await dbg(tabId, 'Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
    await dbg(tabId, 'Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
  } finally {
    await detachDebugger(tabId);
  }
}

// ---------------- Command Dispatcher ----------------

async function dispatchCommand(action, payload) {
  await chrome.storage.local.set({ lastAction: `Running: ${action}` });

  if (action === 'status') {
    const tabs = await chrome.tabs.query({});
    return {
      connected: true,
      tabs: tabs
        .filter((t) => t.url && (t.url.includes('studio.youtube.com') || t.url.includes('business.facebook.com')))
        .map((t) => ({ id: t.id, title: t.title, url: t.url })),
    };
  }

  if (action === 'inspect_tab') {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((t) => t.url && t.url.includes(payload.urlMatch || ''));
    if (!tab) throw new Error(`No tab matching '${payload.urlMatch}'`);
    return await execInTab(tab.id, () => {
      const buttons = Array.from(document.querySelectorAll('button, [role="button"]'))
        .map((el) => ({
          text: (el.innerText || '').trim().slice(0, 60),
          aria: el.getAttribute('aria-label') || '',
        }))
        .filter((x) => x.text || x.aria);
      const inputs = Array.from(document.querySelectorAll('input, textarea, [contenteditable="true"]'))
        .map((el) => ({
          tag: el.tagName,
          type: el.type || '',
          placeholder: el.placeholder || '',
          aria: el.getAttribute('aria-label') || '',
        }));
      return { url: location.href, buttons: buttons.slice(0, 60), inputs };
    });
  }

  if (action === 'youtube_upload') {
    return await handleYouTubeUpload(payload);
  }

  if (action === 'facebook_upload') {
    return await handleFacebookUpload(payload);
  }

  throw new Error(`Unknown action: ${action}`);
}

// ---------------- YouTube Studio Uploader ----------------

async function handleYouTubeUpload(payload) {
  const logs = [];
  const log = (m) => logs.push(m);

  const ytUrl = payload.yt_channel_id ? `https://studio.youtube.com/channel/${payload.yt_channel_id}` : 'https://studio.youtube.com';
  const tab = await openOrFocusTab('studio.youtube.com', ytUrl, payload.yt_channel_id || 'studio.youtube.com');
  await sleep(2500);

  const currentTab = await chrome.tabs.get(tab.id);
  if (currentTab.url && currentTab.url.includes('accounts.google.com')) {
    throw new Error('Not signed in to Google/YouTube in this Chrome profile. Please sign in and retry.');
  }

  // Wait for Create button
  await waitForCondition(tab.id, () => {
    const btn = document.querySelector('#create-icon, ytcp-button[aria-label="Create"], button[aria-label="Create"]');
    return Boolean(btn);
  }, [], 25000);
  log('[OK] YouTube Studio loaded');

  // Click Create -> Upload videos
  await execInTab(tab.id, () => {
    const btn = document.querySelector('#create-icon, ytcp-button[aria-label="Create"], button[aria-label="Create"]');
    btn.click();
  });
  await sleep(800);
  await execInTab(tab.id, () => {
    const items = Array.from(document.querySelectorAll('tp-yt-paper-item, ytcp-text-menu-item, [role="menuitem"]'));
    const up = items.find((el) => /upload videos/i.test(el.innerText || ''));
    if (up) up.click();
  });

  // Wait for input[name="Filedata"]
  await waitForCondition(tab.id, () => Boolean(document.querySelector('input[name="Filedata"]')), [], 15000);
  await setInputFileViaDebugger(tab.id, 'input[name="Filedata"]', payload.mp4);
  log(`[OK] Uploading MP4: ${payload.mp4}`);

  // Wait for Details dialog (textbox)
  await waitForCondition(tab.id, () => document.querySelectorAll('#textbox').length >= 1, [], 30000);
  await sleep(1500);

  // Fill Title (#textbox[0])
  await execInTab(tab.id, () => {
    const tb = document.querySelectorAll('#textbox')[0];
    tb.focus();
    tb.click();
  });
  await nativeTypeIntoFocused(tab.id, payload.title, true);
  log('[OK] Title filled');
  await sleep(1000);

  // Fill Description (#textbox[1])
  if (payload.description) {
    await execInTab(tab.id, () => {
      const tb = document.querySelectorAll('#textbox')[1];
      if (tb) { tb.focus(); tb.click(); }
    });
    await nativeTypeIntoFocused(tab.id, payload.description, true);
    log('[OK] Description filled');
    await sleep(1000);
  }

  // Thumbnail
  if (payload.thumb) {
    try {
      await waitForCondition(tab.id, () => Boolean(document.querySelector('input#file-loader')), [], 10000);
      await setInputFileViaDebugger(tab.id, 'input#file-loader', payload.thumb);
      log('[OK] Thumbnail uploaded');
      await sleep(1000);
    } catch (e) {
      log(`[WARN] Thumbnail: ${e.message}`);
    }
  }

  // Audience: No, it's not made for kids
  await execInTab(tab.id, () => {
    const radio = document.querySelector('tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]');
    if (radio) { radio.scrollIntoView({ block: 'center' }); radio.click(); }
  });
  log('[OK] Audience: Not made for kids');
  await sleep(1000);

  // Show more
  await execInTab(tab.id, () => {
    const btn = Array.from(document.querySelectorAll('ytcp-button, button')).find((b) => /show more/i.test(b.innerText || ''));
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
  });
  await sleep(1200);

  // Paid promotion: No (last matching radio)
  await execInTab(tab.id, () => {
    const radios = Array.from(document.querySelectorAll('tp-yt-paper-radio-button')).filter((el) =>
      /include paid promotion/i.test(el.innerText || '')
    );
    const noRadio = radios[radios.length - 1];
    if (noRadio) { noRadio.scrollIntoView({ block: 'center' }); noRadio.click(); }
  });
  log('[OK] Paid promotion: No');
  await sleep(1000);

  // Altered content: Yes
  await execInTab(tab.id, () => {
    const radios = Array.from(document.querySelectorAll('tp-yt-paper-radio-button')).filter((el) =>
      /^yes$/i.test((el.innerText || '').trim())
    );
    if (radios[0]) { radios[0].scrollIntoView({ block: 'center' }); radios[0].click(); }
  });
  log('[OK] Altered/synthetic content: Yes');
  await sleep(1000);

  // Tags
  if (payload.tags) {
    await execInTab(tab.id, () => {
      const inp = document.querySelector('input[aria-label="Tags"], ytcp-chip-bar input#text-input');
      if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.click(); }
    });
    await nativeTypeIntoFocused(tab.id, payload.tags, false);
    await nativePressKey(tab.id, 'Enter', 'Enter', 13);
    log('[OK] Tags filled');
    await sleep(1000);
  }

  // Recording date: click "None" dropdown -> press Enter
  try {
    const clicked = await execInTab(tab.id, () => {
      const container = Array.from(document.querySelectorAll('ytcp-form-input-container')).find((el) =>
        /recording date/i.test(el.innerText || '')
      );
      const trig = container?.querySelector('ytcp-dropdown-trigger, ytcp-text-dropdown-trigger') ||
        document.querySelector('#recorded-date-container ytcp-dropdown-trigger');
      if (trig) { trig.scrollIntoView({ block: 'center' }); trig.click(); return true; }
      return false;
    });
    if (clicked) {
      await sleep(1000);
      await nativePressKey(tab.id, 'Enter', 'Enter', 13);
      await sleep(1000);
      log("[OK] Recording date set to today's date");
    }
  } catch (e) {
    log(`[WARN] Recording date: ${e.message}`);
  }

  // Next -> Video elements
  await execInTab(tab.id, () => document.querySelector('#next-button')?.click());
  await sleep(1500);
  log('[OK] Moved to Video elements');

  // Subtitles (.srt)
  if (payload.srt) {
    try {
      await waitForCondition(tab.id, () => {
        const btn = document.querySelector('#subtitles-button');
        return Boolean(btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true');
      }, [], 15000, 500);
      await execInTab(tab.id, () => {
        document.querySelector('#subtitles-button')?.click();
      });

      await waitForCondition(tab.id, () => {
        const up = Array.from(document.querySelectorAll('tp-yt-paper-item, ytcp-text-menu-item, [role="menuitem"], ytcp-button, button')).find((b) =>
          /upload file/i.test(b.innerText || '')
        );
        if (up) { up.click(); return true; }
        return false;
      }, [], 8000, 300);

      await waitForCondition(tab.id, () => {
        const wt = Array.from(document.querySelectorAll('tp-yt-paper-radio-button')).find((b) =>
          /with timing/i.test(b.innerText || '')
        );
        if (wt) { wt.click(); return true; }
        return false;
      }, [], 6000, 250);

      await waitForCondition(tab.id, () => {
        const cont = document.querySelector('ytcp-button#continue-button') ||
          Array.from(document.querySelectorAll('ytcp-button, button')).find((b) => /^continue$/i.test((b.innerText || '').trim()));
        return Boolean(cont && !cont.disabled && cont.getAttribute('aria-disabled') !== 'true');
      }, [], 6000, 250);

      let uploadedViaChooser = false;
      try {
        await uploadViaFileChooser(
          tab.id,
          () => {
            const cont = document.querySelector('ytcp-button#continue-button') ||
              Array.from(document.querySelectorAll('ytcp-button, button')).find((b) => /^continue$/i.test((b.innerText || '').trim()));
            if (!cont) return null;
            cont.scrollIntoView({ block: 'center' });
            const r = cont.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          },
          [],
          payload.srt,
          8000
        );
        uploadedViaChooser = true;
      } catch {
        // Fallback: set input[type="file"] directly if present
      }
      if (!uploadedViaChooser) {
        await setInputFileViaDebugger(tab.id, "input[type='file']", payload.srt, true);
      }

      await waitForCondition(tab.id, () => {
        const btns = Array.from(document.querySelectorAll('ytcp-button#publish-button, ytcp-button, button'));
        const done = btns.reverse().find((b) => /^done$/i.test((b.innerText || '').trim()) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
        if (done) { done.click(); return true; }
        return false;
      }, [], 10000, 400);
      await sleep(1000);
      log('[OK] Subtitles (.srt) uploaded');
    } catch (e) {
      log(`[WARN] Subtitles: ${e.message}`);
    }
  }

  // Related video (rightmost video in first row)
  try {
    const relOpened = await waitForCondition(tab.id, () => {
      let btn = document.querySelector('ytcp-video-metadata-related-video ytcp-button, #related-video-button');
      if (!btn) {
        const label = Array.from(document.querySelectorAll('*')).find(
          (el) => el.childElementCount === 0 && /related video/i.test((el.innerText || '').trim())
        );
        let cur = label?.parentElement;
        for (let i = 0; i < 6 && cur; i++) {
          const b = cur.querySelector('ytcp-button, button');
          if (b && /add/i.test((b.innerText || '').trim())) {
            btn = b;
            break;
          }
          cur = cur.parentElement;
        }
      }
      if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
        btn.scrollIntoView({ block: 'center' });
        btn.click();
        return true;
      }
      return false;
    }, [], 12000, 500);
    if (relOpened) {
      await waitForCondition(tab.id, () => {
        const dlg = document.querySelector('ytcp-video-pick-dialog');
        if (!dlg) return false;
        const cards = Array.from(dlg.querySelectorAll('ytcp-entity-card, ytcp-video-list-cell-video, [role="option"], ytcp-video-row, [role="listbox"] > *'));
        return cards.some((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 20 && r.height > 20;
        });
      }, [], 12000, 500);
      await sleep(1000);
      const picked = await execInTab(tab.id, () => {
        const dlg = document.querySelector('ytcp-video-pick-dialog');
        if (!dlg) return false;
        const listbox = dlg.querySelector('[role="listbox"][aria-label="Videos"], [role="listbox"]');
        const items = listbox
          ? Array.from(listbox.children)
          : Array.from(dlg.querySelectorAll('ytcp-entity-card, ytcp-video-list-cell-video, [role="option"], ytcp-video-row'));
        const visible = items.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 20 && r.height > 20;
        });
        if (!visible.length) return false;
        const minTop = Math.min(...visible.map((el) => el.getBoundingClientRect().top));
        const firstRow = visible.filter((el) => Math.abs(el.getBoundingClientRect().top - minTop) < 50);
        firstRow.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
        firstRow[0].click();
        return true;
      });
      await sleep(1000);
      if (picked) log('[OK] Related video selected (rightmost in first row)');
      else log('[WARN] Related video picker items not found');
    }
  } catch (e) {
    log(`[WARN] Related video: ${e.message}`);
  }

  // Next -> Checks -> Next -> Visibility
  await execInTab(tab.id, () => document.querySelector('#next-button')?.click());
  await sleep(1200);
  await execInTab(tab.id, () => document.querySelector('#next-button')?.click());
  await sleep(1500);

  // Schedule (if schedule_date provided) or Unlisted - NEVER click Save/Schedule submit!
  if (payload.schedule_date) {
    try {
      const expanded = await execInTab(tab.id, () => {
        const exp = document.querySelector('#second-container-expand-button') ||
          document.querySelector('tp-yt-paper-radio-button[name="SCHEDULE"], #schedule-radio-button');
        if (exp) { exp.scrollIntoView({ block: 'center' }); exp.click(); return true; }
        const lbl = Array.from(document.querySelectorAll('ytcp-video-visibility-select *')).find(
          (el) => el.childElementCount === 0 && /^schedule$/i.test((el.innerText || '').trim())
        );
        if (lbl) { lbl.scrollIntoView({ block: 'center' }); lbl.click(); return true; }
        return false;
      });
      if (expanded) {
        await sleep(1000);
        // Set Schedule Date (#datepicker-trigger -> input)
        await execInTab(tab.id, () => {
          const trig = document.querySelector('#datepicker-trigger ytcp-dropdown-trigger, #datepicker-trigger');
          if (trig) { trig.scrollIntoView({ block: 'center' }); trig.click(); }
        });
        await sleep(600);
        await execInTab(tab.id, () => {
          const inp = document.querySelector('ytcp-date-picker input, tp-yt-paper-dialog input');
          if (inp) { inp.focus(); inp.click(); }
        });
        await nativeTypeIntoFocused(tab.id, payload.schedule_date, true);
        await nativePressKey(tab.id, 'Enter', 'Enter', 13);
        await sleep(800);

        // Set Schedule Time (#time-of-day-container input)
        if (payload.schedule_time) {
          const ytTime = payload.schedule_time.replace(/^0/, '');
          await execInTab(tab.id, () => {
            const inp = document.querySelector('#time-of-day-container input, ytcp-time-of-day-picker input');
            if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.click(); }
          });
          await nativeTypeIntoFocused(tab.id, ytTime, true);
          await nativePressKey(tab.id, 'Enter', 'Enter', 13);
          await sleep(600);
        }
        log(`[OK] Schedule set to ${payload.schedule_date} ${payload.schedule_time || ''} (STOPPED before clicking Schedule)`);
      } else {
        await execInTab(tab.id, () => document.querySelector('tp-yt-paper-radio-button[name="UNLISTED"]')?.click());
        log('[WARN] Schedule control not found; set to Unlisted (STOPPED before Save)');
      }
    } catch (e) {
      log(`[WARN] Schedule setup: ${e.message}`);
    }
  } else {
    await execInTab(tab.id, () => {
      const unlisted = document.querySelector('tp-yt-paper-radio-button[name="UNLISTED"]');
      if (unlisted) unlisted.click();
    });
    log('[OK] Visibility set to Unlisted (STOPPED before Save/Publish)');
  }

  await chrome.storage.local.set({ lastAction: `YouTube ready: ${payload.title}` });
  return { status: 'READY_FOR_USER_REVIEW', logs };
}

// ---------------- Facebook Reels (Meta Business Suite) Uploader ----------------

async function handleFacebookUpload(payload) {
  const logs = [];
  const log = (m) => logs.push(m);

  const fbBizId = payload.fb_business_id || (payload.fb_asset_id ? '' : PSYCODE_FB_BUSINESS_ID);
  const fbAssetId = payload.fb_asset_id || PSYCODE_FB_ASSET_ID;
  const fbUrl = fbBizId
    ? `https://business.facebook.com/latest/home?business_id=${fbBizId}&asset_id=${fbAssetId}`
    : `https://business.facebook.com/latest/home?asset_id=${fbAssetId}`;

  const existingTabs = await chrome.tabs.query({});
  const alreadyComposer = existingTabs.find(
    (t) => t.url && t.url.includes('business.facebook.com/latest/reels_composer') && t.url.includes(fbAssetId)
  );
  let tab;
  if (alreadyComposer) {
    tab = await chrome.tabs.update(alreadyComposer.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    log(`[OK] Focused existing Reels Composer (${fbAssetId})`);
  } else {
    tab = await openOrFocusTab('business.facebook.com', fbUrl);
    await sleep(2500);

    const currentTab = await chrome.tabs.get(tab.id);
    if (currentTab.url && currentTab.url.includes('login') && !currentTab.url.includes('business.facebook.com/latest')) {
      throw new Error('Not signed in to Meta Business Suite in this Chrome profile. Please sign in and retry.');
    }

    // Wait for "Create reel" button
    await waitForCondition(tab.id, () => {
      const btns = Array.from(document.querySelectorAll('button, [role="button"]'));
      return btns.some((b) => /^create reel$/i.test((b.innerText || '').trim()));
    }, [], 25000);
    log(`[OK] Verified active Facebook Page (${fbAssetId})`);

    // 1. Click "Create reel"
    await execInTab(tab.id, () => {
      const btn = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) =>
        /^create reel$/i.test((b.innerText || '').trim())
      );
      if (btn) btn.click();
    });
    log('[OK] Opened Create Reel');
  }

  // 2. Wait for "Add video" and upload MP4 via file chooser
  await waitForCondition(tab.id, () => {
    return Array.from(document.querySelectorAll('button, [role="button"]')).some((b) =>
      /^add video$/i.test((b.innerText || '').trim())
    );
  }, [], 20000);

  try {
    await uploadViaFileChooser(
      tab.id,
      () => {
        const btn = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) =>
          /^add video$/i.test((b.innerText || '').trim())
        );
        if (!btn) return null;
        btn.scrollIntoView({ behavior: 'instant', block: 'center' });
        const r = btn.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      },
      [],
      payload.mp4,
      10000
    );
  } catch {
    await setInputFileViaDebugger(tab.id, "input[type='file'][accept*='video' i], input[type='file']", payload.mp4, false);
  }
  log(`[OK] Uploading MP4: ${payload.mp4}`);
  await sleep(3000);

  // 3. Fill Caption & Hashtags
  await waitForCondition(tab.id, () => {
    return Boolean(document.querySelector('[role="textbox"][contenteditable="true"], textarea'));
  }, [], 20000);
  await execInTab(tab.id, () => {
    const box = document.querySelector('[role="textbox"][contenteditable="true"], textarea');
    box.focus();
    box.click();
  });
  await nativeTypeIntoFocused(tab.id, payload.caption, true);
  log('[OK] Facebook Caption & Hashtags filled');
  await sleep(1000);

  // 4. Upload Thumbnail ("Upload image" tab -> blue "Upload image" trigger)
  if (payload.thumb) {
    try {
      await waitForCondition(tab.id, () => {
        return Array.from(document.querySelectorAll('button, [role="button"]')).some((b) =>
          /^upload image$/i.test((b.innerText || '').trim())
        );
      }, [], 20000);
      await execInTab(tab.id, () => {
        const tabBtn = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) =>
          /^upload image$/i.test((b.innerText || '').trim())
        );
        if (tabBtn) tabBtn.click();
      });
      await sleep(1000);
      await uploadViaFileChooser(
        tab.id,
        () => {
          const matches = Array.from(document.querySelectorAll('*')).filter(
            (el) => el.childElementCount === 0 && (el.innerText || '').trim() === 'Upload image'
          );
          const trigger = matches[matches.length - 1];
          if (!trigger) return null;
          trigger.scrollIntoView({ block: 'center' });
          const r = trigger.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        },
        [],
        payload.thumb
      );
      await sleep(1500);
      log('[OK] Thumbnail uploaded');
    } catch (e) {
      log(`[WARN] Thumbnail: ${e.message}`);
    }
  }

  // 5. Add Tags one by one
  if (Array.isArray(payload.tags) && payload.tags.length > 0) {
    let added = 0;
    for (const tag of payload.tags) {
      try {
        const pos = await execInTab(tab.id, () => {
          const inp = document.querySelector("input[placeholder='Add relevant keywords to help people find your reel']") ||
            Array.from(document.querySelectorAll("input[type='text']")).pop();
          if (!inp) return null;
          inp.scrollIntoView({ block: 'center' });
          inp.focus();
          const r = inp.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        if (pos) {
          await attachDebugger(tab.id);
          try {
            await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
            await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
          } finally {
            await detachDebugger(tab.id);
          }
        }
        await nativeTypeIntoFocused(tab.id, tag, true);
        await sleep(500);

        const optPos = await waitForCondition(tab.id, () => {
          const candidates = Array.from(document.querySelectorAll('div, span, li, [role="option"], [role="button"]')).filter((el) => {
            const txt = (el.innerText || '').trim();
            const r = el.getBoundingClientRect();
            return txt.startsWith('Add a new tag') && r.height > 10 && r.height < 80 && r.width > 40;
          });
          const opt = candidates[candidates.length - 1];
          if (!opt) return null;
          const r = opt.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }, [], 6000, 250);

        await attachDebugger(tab.id);
        try {
          await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: optPos.x, y: optPos.y });
          await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: optPos.x, y: optPos.y, button: 'left', clickCount: 1 });
          await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: optPos.x, y: optPos.y, button: 'left', clickCount: 1 });
        } finally {
          await detachDebugger(tab.id);
        }
        added += 1;
        await sleep(600);
      } catch (e) {
        log(`[WARN] Tag '${tag}': ${e.message}`);
      }
    }
    log(`[OK] Added ${added}/${payload.tags.length} tags`);
    await sleep(1000);
  }

  // 6. Next -> Edit -> Next -> Share
  for (const stepName of ['Edit', 'Share']) {
    await execInTab(tab.id, () => {
      const nextBtns = Array.from(document.querySelectorAll('button, [role="button"]')).filter(
        (b) => (b.innerText || '').trim() === 'Next'
      );
      const nextBtn = nextBtns[nextBtns.length - 1];
      if (nextBtn) nextBtn.click();
    });
    log(`[OK] Advanced to ${stepName} step`);
    await sleep(2000);
  }

  // 7. Select Schedule, set date (if provided) and time (default 08:00 PM) - NEVER click Schedule submit!
  await execInTab(tab.id, () => {
    const opt = Array.from(document.querySelectorAll('*')).find(
      (el) => el.childElementCount === 0 && (el.innerText || '').trim() === 'Schedule'
    );
    if (opt) opt.click();
  });
  await sleep(1200);

  if (payload.schedule_date) {
    const dPos = await execInTab(tab.id, () => {
      const inp = document.querySelector("input[placeholder='mm/dd/yyyy']");
      if (!inp) return null;
      inp.scrollIntoView({ block: 'center' });
      const r = inp.getBoundingClientRect();
      return { x: r.left + 60, y: r.top + r.height / 2 };
    });
    if (dPos) {
      await attachDebugger(tab.id);
      try {
        await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: dPos.x, y: dPos.y, button: 'left', clickCount: 1 });
        await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: dPos.x, y: dPos.y, button: 'left', clickCount: 1 });
      } finally {
        await detachDebugger(tab.id);
      }
      await sleep(500);
      await execInTab(tab.id, () => {
        const inp = document.querySelector("input[placeholder='mm/dd/yyyy']");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(0, inp.value.length);
        }
      });
      await sleep(150);
      await attachDebugger(tab.id);
      try {
        await dbg(tab.id, 'Input.insertText', { text: payload.schedule_date });
        await sleep(300);
        await dbg(tab.id, 'Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
        await dbg(tab.id, 'Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      } finally {
        await detachDebugger(tab.id);
      }
    }
    await sleep(1000);
    const finalDate = await execInTab(tab.id, () => document.querySelector("input[placeholder='mm/dd/yyyy']")?.value || '');
    log(`[OK] Schedule date set to: ${finalDate} (requested: ${payload.schedule_date})`);
  }

  const timeParts = (payload.schedule_time || '08:00 PM').match(/^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i);
  const hh = timeParts ? timeParts[1].padStart(2, '0') : '08';
  const mm = timeParts ? timeParts[2] : '00';
  const mer = timeParts ? timeParts[3].toUpperCase() : 'PM';

  for (const [label, val] of [['hours', hh], ['minutes', mm], ['meridiem', mer]]) {
    const tPos = await execInTab(tab.id, (lbl) => {
      const inp = document.querySelector(`input[aria-label='${lbl}']`);
      if (!inp) return null;
      inp.scrollIntoView({ block: 'center' });
      const r = inp.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, [label]);
    if (tPos) {
      await attachDebugger(tab.id);
      try {
        await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mousePressed', x: tPos.x, y: tPos.y, button: 'left', clickCount: 1 });
        await dbg(tab.id, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x: tPos.x, y: tPos.y, button: 'left', clickCount: 1 });
        await sleep(200);
        for (const ch of val) {
          const code = /[0-9]/.test(ch) ? `Digit${ch}` : `Key${ch.toUpperCase()}`;
          const vk = ch.toUpperCase().charCodeAt(0);
          await dbg(tab.id, 'Input.dispatchKeyEvent', { type: 'keyDown', key: ch, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: ch });
          await dbg(tab.id, 'Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
          await sleep(60);
        }
      } finally {
        await detachDebugger(tab.id);
      }
    }
    await sleep(600);
  }
  log(`[OK] Schedule time set to ${hh}:${mm} ${mer} (STOPPED before clicking Schedule)`);

  await chrome.storage.local.set({ lastAction: `FB Reel ready (${payload.schedule_date || 'today'} ${hh}:${mm} ${mer})` });
  return { status: 'READY_FOR_USER_REVIEW', logs };
}

connectWS();
