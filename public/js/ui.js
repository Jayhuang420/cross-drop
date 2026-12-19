// ===== Room Page UI Logic =====

const params = new URLSearchParams(location.search);
const roomCode = params.get('room');
if (!roomCode) location.href = '/';

// ===== DOM =====
const statusDot = document.getElementById('status-dot');
const connectionText = document.getElementById('connection-text');
const roomCodeDisplay = document.getElementById('room-code-display');
const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.tab-panel');
const dropZoneFile = document.getElementById('drop-zone-file');
const inputFile = document.getElementById('input-file');
const inputCamera = document.getElementById('input-camera');
const inputGallery = document.getElementById('input-gallery');
const textInput = document.getElementById('text-input');
const btnSendText = document.getElementById('btn-send-text');
const transferItems = document.getElementById('transfer-items');
const receivedItems = document.getElementById('received-items');
const toastEl = document.getElementById('toast');

roomCodeDisplay.textContent = roomCode;

// ===== Invite QR (collapsible; shown until a peer connects) =====
const inviteCard = document.getElementById('invite-card');
const inviteCodeEl = document.getElementById('invite-code');
if (inviteCodeEl) inviteCodeEl.textContent = roomCode;
(function renderInviteQR() {
  const c = document.getElementById('qr-container');
  if (!c || typeof QRMini === 'undefined') return;
  try {
    // Dark modules on WHITE background → reliably scannable by phone cameras
    // (inverted/light-on-dark QR codes often fail to scan)
    const canvas = QRMini.toCanvas(`${location.origin}/room.html?room=${roomCode}`, { dark: '#11111B', light: '#FFFFFF', margin: 2 });
    canvas.style.borderRadius = '12px';
    canvas.style.background = '#FFFFFF';
    canvas.style.padding = '10px';
    c.innerHTML = '';
    c.appendChild(canvas);
  } catch (e) { /* QR is optional; ignore render errors */ }
})();
// Collapsible invite area (fold QR + code away)
const inviteToggle = document.getElementById('invite-toggle');
const inviteBody = document.getElementById('invite-body');
if (inviteToggle && inviteBody) {
  inviteToggle.addEventListener('click', () => {
    const collapsed = inviteBody.style.display === 'none';
    inviteBody.style.display = collapsed ? '' : 'none';
    inviteToggle.textContent = collapsed ? '收合 ▲' : '展開 QR ▼';
  });
}

function showToast(msg, type = '') {
  toastEl.textContent = msg;
  toastEl.className = `toast show ${type}`;
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => { toastEl.className = 'toast hidden'; }, 3000);
}

// ===== Shopee affiliate ad (every 20s + on transfer success; VIP code disables) =====
let _adInterval = null;
let _lastAdAt = 0;
// >0 while a file is being sent/received. We NEVER pop the ad mid-transfer — the
// 20s timer dimming the screen repeatedly during a long transfer was what made
// the phone feel "frozen / can't do anything" after receiving a big file.
let _activeTransfers = 0;
function isAdFree() { try { return localStorage.getItem('crossdrop_vip') === '1'; } catch (e) { return false; } }
function showAd() {
  if (isAdFree()) return;
  if (_activeTransfers > 0) return;       // don't interrupt an in-progress transfer
  const now = Date.now();
  if (now - _lastAdAt < 8000) return;     // de-dupe rapid back-to-back calls (multi-file)
  _lastAdAt = now;
  const m = document.getElementById('ad-modal');
  if (!m) return;
  m.classList.remove('hidden');
  // By design: no auto-dismiss and no close button. The ad closes ONLY when the
  // user taps the Shopee CTA (which opens it in a new tab) or enters the VIP code.
}
function hideAd() {
  const m = document.getElementById('ad-modal');
  if (m) m.classList.add('hidden');
}
function startAds() {
  if (isAdFree()) return;
  if (_adInterval) clearInterval(_adInterval);
  _adInterval = setInterval(showAd, 20000); // pop every 20 seconds (skipped while transferring)
}
(function setupAds() {
  const vipBtn = document.getElementById('ad-vip');
  const ctaBtn = document.getElementById('ad-cta');
  // Tapping the Shopee CTA is the (only) way to dismiss the ad — open the link
  // in a new tab AND close the modal so the user returns to a usable page.
  if (ctaBtn) ctaBtn.addEventListener('click', () => { hideAd(); });
  if (vipBtn) vipBtn.addEventListener('click', () => {
    const code = prompt('輸入 VIP 密碼以免除廣告：');
    if (code === null) return;            // user cancelled
    if (!tryActivateVip(code.trim())) showToast('密碼錯誤', 'error');
  });

  // Standalone VIP field at the bottom of the page
  const vipInput = document.getElementById('vip-input');
  const vipSubmit = document.getElementById('vip-submit');
  function submitVipField() {
    const code = (vipInput && vipInput.value || '').trim();
    if (!code) return;
    if (tryActivateVip(code)) { if (vipInput) vipInput.value = ''; }
    else showToast('密碼錯誤', 'error');
  }
  if (vipSubmit) vipSubmit.addEventListener('click', submitVipField);
  if (vipInput) vipInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitVipField(); });
  reflectVipBar(); // show "already VIP" state on load if applicable

  startAds();
})();

// Enable ad-free mode for a correct code. Returns true on success.
function tryActivateVip(code) {
  if (code !== 'oldjvip') return false;
  try { localStorage.setItem('crossdrop_vip', '1'); } catch (e) {}
  if (_adInterval) { clearInterval(_adInterval); _adInterval = null; }
  hideAd();
  reflectVipBar();
  showToast('已啟用 VIP，廣告已關閉', 'success');
  return true;
}

// Reflect VIP status in the bottom bar (greys/accents the button, updates text).
function reflectVipBar() {
  const bar = document.getElementById('vip-bar');
  const submit = document.getElementById('vip-submit');
  const input = document.getElementById('vip-input');
  if (!bar) return;
  if (isAdFree()) {
    bar.classList.add('vip-active');
    if (submit) submit.textContent = '✓ 已關閉廣告';
    if (input) input.placeholder = '已是 VIP，廣告已關閉';
  }
}

// Tabs
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`panel-${tab.dataset.tab}`).classList.add('active');
  });
});

// ===== Connection =====
const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
let ws = null;
let peerManager = null;
let localPeerId = null;
let wsKeepAlive = null;
let joinRetries = 0;
const MAX_RETRIES = 5;

// ===== Connection failure handling =====
// Before: when two devices could not reach each other (different networks and
// the TURN relay rejecting allocations) the page sat on「正在建立 P2P 連線...」
// forever with no explanation. Now: a watchdog + ICE-failure signal show a
// notice that says WHY (relay offline vs. generic) and offers a retry.
const CONNECT_TIMEOUT_MS = 20000;
let _connWatchdog = null;
const connNotice = document.getElementById('conn-notice');
const connNoticeText = document.getElementById('conn-notice-text');
const connRetry = document.getElementById('conn-retry');
const turnWarning = document.getElementById('turn-warning');
if (connRetry) connRetry.addEventListener('click', () => location.reload());

function turnUnavailable() {
  const st = (typeof getTurnStatus === 'function') ? getTurnStatus() : null;
  return !!(st && st.checked && st.available === false);
}
function showConnNotice(text) {
  if (!connNotice) return;
  connNoticeText.textContent = text;
  connNotice.classList.remove('hidden');
}
function hideConnNotice() {
  if (connNotice) connNotice.classList.add('hidden');
}
function startConnWatchdog() {
  if (_connWatchdog) return;
  _connWatchdog = setTimeout(() => {
    _connWatchdog = null;
    if (peerManager && peerManager.totalPeers > 0 && peerManager.connectedCount === 0) showConnFailed();
  }, CONNECT_TIMEOUT_MS);
}
function stopConnWatchdog() {
  if (_connWatchdog) { clearTimeout(_connWatchdog); _connWatchdog = null; }
}
function showConnFailed() {
  if (turnUnavailable()) {
    connectionText.textContent = 'P2P 連線失敗（中繼伺服器離線）';
    showConnNotice('兩台裝置無法直連，而中繼伺服器（TURN）目前無法使用。請讓兩台裝置連上同一個 Wi-Fi 後按「重試連線」，或稍後再試。');
  } else {
    connectionText.textContent = 'P2P 連線失敗';
    showConnNotice('兩台裝置之間無法建立連線。請確認雙方網路正常後按「重試連線」（雙方都重新整理效果最好）。');
  }
}
// Relay health is reported by webrtc.js after it fetches ICE servers. Show a
// small heads-up on the invite card when no relay works, so users know that
// only same-network devices will connect right now.
document.addEventListener('turn-status', (e) => {
  if (!turnWarning) return;
  turnWarning.classList.toggle('hidden', !(e.detail && e.detail.checked && e.detail.available === false));
});

let _collapsedOnConnect = false;
function updateStatus(connectedCount, totalPeers, failedCount = 0) {
  const ok = connectedCount > 0;
  statusDot.classList.toggle('connected', ok);
  // Keep the invite card + QR available after a device connects (so more devices
  // can still scan to join the room). Just auto-collapse the QR body ONCE on the
  // first connection to keep the transfer UI clean — the user can re-expand it.
  if (ok && !_collapsedOnConnect && inviteBody && inviteToggle) {
    _collapsedOnConnect = true;
    inviteBody.style.display = 'none';
    inviteToggle.textContent = '展開 QR ▼';
  }
  if (ok) {
    connectionText.textContent = `已連線 - ${connectedCount} 台裝置 P2P 直連`;
    stopConnWatchdog();
    hideConnNotice();
  } else if (totalPeers > 0) {
    if (failedCount > 0 && failedCount >= totalPeers) {
      stopConnWatchdog();
      showConnFailed();
    } else {
      connectionText.textContent = '正在建立 P2P 連線...';
      startConnWatchdog();
    }
  } else {
    connectionText.textContent = '已加入房間，等待其他裝置...';
    stopConnWatchdog();
    hideConnNotice();
  }
}

function connectWS() {
  ws = new WebSocket(`${wsProtocol}//${location.host}`);

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'join-room', code: roomCode }));
    clearInterval(wsKeepAlive);
    wsKeepAlive = setInterval(() => {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }));
    }, 20000);
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    switch (msg.type) {
      case 'room-joined':
        joinRetries = 0;
        localPeerId = msg.peerId;
        // Create peer manager
        if (peerManager) peerManager.closeAll();
        peerManager = new PeerManager(ws, localPeerId, updateStatus, handleReceivedData);
        // Connect to existing peers in room (we are receiver for each)
        if (msg.peers && msg.peers.length > 0) {
          peerManager.connectToExisting(msg.peers);
        }
        updateStatus(0, msg.peers ? msg.peers.length : 0);
        break;

      case 'peer-joined':
        // A new device joined — we are initiator for this peer
        if (peerManager) {
          peerManager.addNewPeer(msg.peerId);
        }
        break;

      case 'signal':
        // Route signal to the correct peer connection
        if (peerManager) {
          peerManager.handleSignal(msg.from, msg.data);
        }
        break;

      case 'peer-left':
        if (peerManager) {
          peerManager.removePeer(msg.peerId);
        }
        break;

      case 'pong':
        break;

      case 'error':
        if (msg.message === '房間不存在' && joinRetries < MAX_RETRIES) {
          joinRetries++;
          connectionText.textContent = `重試連線 (${joinRetries}/${MAX_RETRIES})...`;
          setTimeout(() => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'join-room', code: roomCode }));
          }, 1000);
        } else if (msg.message === '房間不存在') {
          if (!peerManager || peerManager.connectedCount === 0) {
            showToast('房間不存在或已過期', 'error');
            setTimeout(() => { location.href = '/'; }, 2000);
          }
        } else {
          showToast(msg.message, 'error');
        }
        break;
    }
  };

  ws.onclose = () => {
    clearInterval(wsKeepAlive);
    if (!peerManager || peerManager.connectedCount === 0) {
      connectionText.textContent = '重新連線中...';
      statusDot.classList.remove('connected');
    }
    setTimeout(() => connectWS(), 2000);
  };
}

connectWS();
// Warm up ICE servers now (faster first connection) and learn relay health
// early so the invite card can warn before anyone tries to join.
if (typeof getIceServers === 'function') getIceServers();

// ===== Send Files =====
// One file on the wire at a time, across ALL callers. The data channel is a
// single ordered stream and the receiver assembles one file at a time, so two
// overlapping sends (a second paste while the first is still going, a drop
// during an upload…) interleave their chunks and the receiver loses a file.
let _sendChain = Promise.resolve();
function sendFiles(files, opts = {}) {
  if (!peerManager || peerManager.connectedCount === 0) {
    showToast('尚未連線，無法傳送', 'error');
    return Promise.resolve();
  }
  // Snapshot now (the <input> may be cleared right after this call) and list
  // every file in the log immediately, so a queued file is visibly waiting.
  const jobs = Array.from(files).map((file) => {
    const itemId = 'send-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    // Pasted images get a thumbnail in the log: the user never saw the
    // clipboard's content, so this is the only confirmation of WHAT was sent.
    const thumb = (opts.preview && file.type && file.type.startsWith('image/')) ? URL.createObjectURL(file) : null;
    addTransferItem(itemId, file.name, file.size, thumb, '等待中');
    return { file, itemId };
  });
  _activeTransfers++; // suppress ad pops until this batch finishes
  const run = async () => {
    try {
      for (const { file, itemId } of jobs) {
        setTransferStatus(itemId, '傳送中');
        try {
          const ok = await peerManager.sendFileToAll(file, (loaded, total) => {
            updateTransferProgress(itemId, loaded, total);
          });
          if (!ok) throw new Error('no connected peer'); // peer left while this file was queued
          markTransferDone(itemId);
          showToast(`${file.name} 傳送完成`, 'success');
        } catch (e) {
          markTransferFailed(itemId);
          showToast(`${file.name} 傳送失敗`, 'error');
        }
      }
    } finally {
      _activeTransfers = Math.max(0, _activeTransfers - 1);
    }
    showAd(); // ad once, after the batch finishes (never mid-transfer)
  };
  _sendChain = _sendChain.then(run, run);
  return _sendChain;
}

inputFile.addEventListener('change', (e) => { if (e.target.files.length) { sendFiles(e.target.files); e.target.value = ''; } });
inputCamera.addEventListener('change', (e) => { if (e.target.files.length) { sendFiles(e.target.files); e.target.value = ''; } });
inputGallery.addEventListener('change', (e) => { if (e.target.files.length) { sendFiles(e.target.files); e.target.value = ''; } });

// Drag & Drop
dropZoneFile.addEventListener('dragover', (e) => { e.preventDefault(); dropZoneFile.classList.add('dragover'); });
dropZoneFile.addEventListener('dragleave', () => { dropZoneFile.classList.remove('dragover'); });
dropZoneFile.addEventListener('drop', (e) => { e.preventDefault(); dropZoneFile.classList.remove('dragover'); if (e.dataTransfer.files.length) sendFiles(e.dataTransfer.files); });

// ===== Paste a screenshot / drop anywhere =====
// Desktop flow: take a screenshot (Win+Shift+S, PrtSc, macOS Ctrl+Shift+Cmd+4…)
// → it lands in the clipboard → Ctrl+V anywhere on this page sends it.
let _lastPasteStamp = '', _pasteStampCount = 0;
function clipboardImageName(mime) {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp' })[mime] || 'png';
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  // Two pastes in the same second must not share a name (the receiver keys
  // in-progress files by name).
  if (stamp === _lastPasteStamp) _pasteStampCount++; else { _lastPasteStamp = stamp; _pasteStampCount = 0; }
  return `截圖_${stamp}${_pasteStampCount ? '-' + (_pasteStampCount + 1) : ''}.${ext}`;
}
// Browsers hand clipboard bitmaps over as a nameless-looking "image.png".
function isGenericClipboardImage(f) {
  return !!f && !!f.type && f.type.startsWith('image/') && (!f.name || /^image\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name));
}
function filesFromDataTransfer(dt) {
  const out = [];
  if (!dt) return out;
  if (dt.items && dt.items.length) {
    for (const it of dt.items) {
      if (it.kind === 'file') { const f = it.getAsFile(); if (f) out.push(f); }
    }
  }
  if (!out.length && dt.files && dt.files.length) out.push(...dt.files);
  return out;
}
// Give clipboard bitmaps a readable, unique name; real files keep their own.
function sendPastedFiles(files) {
  const list = files.map((f) => isGenericClipboardImage(f)
    ? new File([f], clipboardImageName(f.type), { type: f.type, lastModified: Date.now() })
    : f);
  if (!peerManager || peerManager.connectedCount === 0) {
    showToast('尚未連線，連上另一台裝置後再貼一次', 'error');
    return;
  }
  const images = list.filter((f) => f.type && f.type.startsWith('image/')).length;
  showToast(images === list.length ? `已貼上 ${list.length} 張圖片，傳送中…` : `已貼上 ${list.length} 個檔案，傳送中…`);
  sendFiles(list, { preview: true });
}

document.addEventListener('paste', (e) => {
  const dt = e.clipboardData;
  const files = filesFromDataTransfer(dt);
  if (!files.length) return; // plain text etc. → normal paste
  // Text copied from Excel / Word also carries a bitmap of itself. A real
  // screenshot (or "Copy image") has no text/plain, so text + only generic
  // bitmaps = the user is pasting text: leave it to the browser.
  if (dt.getData('text/plain') && files.every(isGenericClipboardImage)) return;
  e.preventDefault();
  sendPastedFiles(files);
});

// Whole-page drop. Before this, a file dropped outside the drop zone made the
// browser OPEN it — navigating away from the room and dropping the connection.
function dragHasFiles(e) {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
}
let _dragDepth = 0;
document.addEventListener('dragenter', (e) => {
  if (!dragHasFiles(e)) return;
  _dragDepth++;
  document.body.classList.add('dragging-files');
});
document.addEventListener('dragleave', (e) => {
  if (!dragHasFiles(e)) return;
  _dragDepth = Math.max(0, _dragDepth - 1);
  if (!_dragDepth) document.body.classList.remove('dragging-files');
});
document.addEventListener('dragover', (e) => { if (dragHasFiles(e)) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  _dragDepth = 0;
  document.body.classList.remove('dragging-files');
  if (e.defaultPrevented) return; // the file drop zone already took it
  if (!dragHasFiles(e)) return;
  e.preventDefault();
  const files = filesFromDataTransfer(e.dataTransfer);
  if (files.length) sendFiles(files);
});

// "貼上剪貼簿的圖片" button: same result as Ctrl+V, for people who prefer a
// click (and for phones). Needs the async Clipboard API; hidden where missing.
const btnPasteImage = document.getElementById('btn-paste-image');
if (btnPasteImage) {
  if (!(navigator.clipboard && navigator.clipboard.read)) {
    btnPasteImage.classList.add('hidden');
  } else {
    btnPasteImage.addEventListener('click', async () => {
      if (!peerManager || peerManager.connectedCount === 0) { showToast('尚未連線，無法傳送', 'error'); return; }
      let items;
      try {
        items = await navigator.clipboard.read();
      } catch (e) {
        showToast('瀏覽器不允許讀取剪貼簿，請直接按 Ctrl+V 貼上', 'error');
        return;
      }
      const files = [];
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        try {
          const blob = await item.getType(type);
          files.push(new File([blob], '', { type })); // nameless → sendPastedFiles names it
        } catch (e) { /* skip unreadable item */ }
      }
      if (!files.length) { showToast('剪貼簿裡沒有圖片，請先截圖或複製圖片', 'error'); return; }
      sendPastedFiles(files);
    });
  }
}

// Send Text
btnSendText.addEventListener('click', () => {
  const text = textInput.value.trim();
  if (!text) { showToast('請輸入文字', 'error'); return; }
  if (!peerManager || peerManager.connectedCount === 0) { showToast('尚未連線，無法傳送', 'error'); return; }
  if (peerManager.sendTextToAll(text)) {
    addSentTextItem(text);
    textInput.value = '';
    showToast('文字已傳送', 'success');
  }
});

textInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') btnSendText.click();
});

// ===== Transfer UI =====
function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function getFileIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  const icons = {
    jpg: '\u{1F5BC}\uFE0F', jpeg: '\u{1F5BC}\uFE0F', png: '\u{1F5BC}\uFE0F', gif: '\u{1F5BC}\uFE0F', webp: '\u{1F5BC}\uFE0F', svg: '\u{1F5BC}\uFE0F',
    mp4: '\u{1F3AC}', mov: '\u{1F3AC}', avi: '\u{1F3AC}', mkv: '\u{1F3AC}',
    mp3: '\u{1F3B5}', wav: '\u{1F3B5}', flac: '\u{1F3B5}', aac: '\u{1F3B5}',
    pdf: '\u{1F4C4}', doc: '\u{1F4C4}', docx: '\u{1F4C4}', txt: '\u{1F4C4}',
    zip: '\u{1F4E6}', rar: '\u{1F4E6}', '7z': '\u{1F4E6}',
  };
  return icons[ext] || '\u{1F4CE}';
}

function addTransferItem(id, name, size, thumbUrl, statusText = '傳送中') {
  const div = document.createElement('div');
  div.className = 'transfer-item';
  div.id = id;
  div.innerHTML = `
    <span class="transfer-icon">${getFileIcon(name)}</span>
    <div class="transfer-info">
      <div class="transfer-name">${escapeHtml(name)}</div>
      <div class="transfer-meta"><span>${formatSize(size)}</span></div>
      <div class="transfer-progress"><div class="transfer-progress-bar"></div></div>
    </div>
    <span class="transfer-status sending"></span>`;
  div.querySelector('.transfer-status').textContent = statusText;
  if (thumbUrl) {
    // Built with the DOM (not an inline style / innerHTML attribute) so the
    // page's strict CSP has nothing to block.
    const img = document.createElement('img');
    img.className = 'transfer-thumb';
    img.alt = '';
    img.src = thumbUrl;
    div.querySelector('.transfer-icon').replaceWith(img);
  }
  transferItems.prepend(div);
}

function updateTransferProgress(id, loaded, total) {
  const item = document.getElementById(id);
  if (!item) return;
  const pct = Math.round((loaded / total) * 100);
  item.querySelector('.transfer-progress-bar').style.width = pct + '%';
  item.querySelector('.transfer-status').textContent = pct + '%';
}

function setTransferStatus(id, text) {
  const item = document.getElementById(id);
  if (item) item.querySelector('.transfer-status').textContent = text;
}

function markTransferFailed(id) {
  const item = document.getElementById(id);
  if (!item) return;
  const s = item.querySelector('.transfer-status');
  s.textContent = '失敗';
  s.className = 'transfer-status failed';
}

function markTransferDone(id) {
  const item = document.getElementById(id);
  if (!item) return;
  item.querySelector('.transfer-progress-bar').style.width = '100%';
  const s = item.querySelector('.transfer-status');
  s.textContent = '完成';
  s.className = 'transfer-status done';
}

function addSentTextItem(text) {
  const div = document.createElement('div');
  div.className = 'transfer-item';
  div.innerHTML = `
    <span class="transfer-icon">\u{1F4AC}</span>
    <div class="transfer-info">
      <div class="transfer-name">${escapeHtml(text.slice(0, 50))}${text.length > 50 ? '...' : ''}</div>
      <div class="transfer-meta"><span>文字訊息</span></div>
    </div>
    <span class="transfer-status done">已送出</span>`;
  transferItems.prepend(div);
}

// ===== Receive =====
const receivingFiles = {};

function handleReceivedData(data) {
  switch (data.type) {
    case 'text':
      addReceivedText(data.data);
      showToast('收到文字訊息', 'success');
      break;
    case 'file-start':
      _activeTransfers++; // suppress ad pops while this file is downloading
      receivingFiles[data.name] = { name: data.name, size: data.size, mimeType: data.mimeType };
      const recvId = 'recv-' + Date.now();
      receivingFiles[data.name]._id = recvId;
      addTransferItem(recvId, data.name, data.size);
      const el = document.getElementById(recvId)?.querySelector('.transfer-status');
      if (el) { el.textContent = '接收中'; el.className = 'transfer-status sending'; }
      break;
    case 'file-progress':
      const rf = receivingFiles[data.name];
      if (rf) updateTransferProgress(rf._id, data.loaded, data.total);
      break;
    case 'file-complete':
      addReceivedFile(data);
      const done = receivingFiles[data.name];
      if (done) markTransferDone(done._id);
      delete receivingFiles[data.name];
      showToast(`收到檔案: ${data.name}`, 'success');
      _activeTransfers = Math.max(0, _activeTransfers - 1);
      showAd(); // ad once, after the file is fully received (never mid-transfer)
      break;
  }
}

function addReceivedText(text) {
  const div = document.createElement('div');
  div.className = 'received-item';
  div.innerHTML = `
    <div class="received-text">${escapeHtml(text)}</div>
    <div class="received-text-actions">
      <button class="btn btn-secondary btn-small btn-copy" data-text="${escapeAttr(text)}">複製</button>
    </div>`;
  div.querySelector('.btn-copy').addEventListener('click', (e) => {
    navigator.clipboard.writeText(e.target.dataset.text).then(() => showToast('已複製到剪貼簿', 'success'));
  });
  receivedItems.prepend(div);
}

function addReceivedFile(data) {
  const url = URL.createObjectURL(data.blob);
  const mime = data.mimeType || '';
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  const div = document.createElement('div');
  div.className = 'received-item';
  div.innerHTML = `
    ${isImage ? `<img src="${url}" class="received-image-preview" alt="${escapeAttr(data.name)}">` : ''}
    <div class="received-file-row">
      <span class="received-file-name">${getFileIcon(data.name)} ${escapeHtml(data.name)} (${formatSize(data.size)})</span>
      <span class="received-file-actions">
        ${(isImage || isVideo) ? `<button class="btn-save-album" type="button">&#x1F4F2; 存到相簿</button>` : ''}
        <a href="${url}" download="${escapeAttr(data.name)}" class="btn-download">&#x2B07;&#xFE0F; 下載</a>
      </span>
    </div>`;
  // Save photo/video into the phone's album via the Web Share sheet (iOS: 儲存影像/影片).
  const saveBtn = div.querySelector('.btn-save-album');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      try {
        const file = new File([data.blob], data.name, { type: mime || 'application/octet-stream' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] }); // share sheet → save to Photos/相簿
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return; // user cancelled the share sheet
      }
      // Fallback (older iOS / no file-share): open media so user can long-press → 加入照片
      window.open(url, '_blank');
    });
  }
  receivedItems.prepend(div);
}

function escapeHtml(str) { const d = document.createElement('div'); d.textContent = str; return d.innerHTML; }
function escapeAttr(str) { return str.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
