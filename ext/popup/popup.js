const dotEl = document.getElementById('dot');
const statusTextEl = document.getElementById('statusText');
const lastActivityEl = document.getElementById('lastActivity');
const reconnectBtn = document.getElementById('reconnectBtn');

async function refreshStatus() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
    if (res?.connected) {
      dotEl.className = 'dot connected';
      statusTextEl.textContent = 'Connected';
      lastActivityEl.textContent = res.lastAction || 'Ready for YouTube & Facebook commands.';
    } else {
      dotEl.className = 'dot disconnected';
      statusTextEl.textContent = 'Disconnected';
      lastActivityEl.textContent = res?.lastError || 'Start Antigravity / MCP server, then click Reconnect.';
    }
  } catch (err) {
    dotEl.className = 'dot disconnected';
    statusTextEl.textContent = 'Error';
    lastActivityEl.textContent = String(err);
  }
}

reconnectBtn.addEventListener('click', async () => {
  statusTextEl.textContent = 'Connecting...';
  await chrome.runtime.sendMessage({ type: 'RECONNECT' });
  setTimeout(refreshStatus, 400);
});

refreshStatus();
