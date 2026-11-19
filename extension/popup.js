const account = document.querySelector('#account');
const status = document.querySelector('#status');
const statusDot = document.querySelector('#status-dot');
const lastSync = document.querySelector('#last-sync');
const queueCount = document.querySelector('#queue-count');
const notice = document.querySelector('#notice');
const disconnect = document.querySelector('#disconnect');
const discard = document.querySelector('#discard');
const confirmationDialog = document.querySelector('#confirmation-dialog');
const confirmationTitle = document.querySelector('#confirmation-title');
const confirmationDescription = document.querySelector(
  '#confirmation-description',
);
const confirmationCancel = document.querySelector('#confirmation-cancel');
const confirmationAccept = document.querySelector('#confirmation-accept');

function confirmInPopup({ title, description, acceptLabel }) {
  if (
    typeof confirmationDialog.showModal !== 'function' ||
    confirmationDialog.open
  ) {
    return Promise.resolve(false);
  }

  confirmationTitle.textContent = title;
  confirmationDescription.textContent = description;
  confirmationAccept.textContent = acceptLabel;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (confirmed, closeDialog = true) => {
      if (settled) return;
      settled = true;
      confirmationAccept.removeEventListener('click', onAccept);
      confirmationCancel.removeEventListener('click', onCancel);
      confirmationDialog.removeEventListener('cancel', onEscape);
      confirmationDialog.removeEventListener('click', onBackdrop);
      if (closeDialog && confirmationDialog.open) confirmationDialog.close();
      resolve(confirmed);
    };
    const onAccept = () => finish(true);
    const onCancel = () => finish(false);
    const onEscape = () => finish(false, false);
    const onBackdrop = (event) => {
      if (event.target === confirmationDialog) finish(false);
    };

    confirmationAccept.addEventListener('click', onAccept);
    confirmationCancel.addEventListener('click', onCancel);
    confirmationDialog.addEventListener('cancel', onEscape);
    confirmationDialog.addEventListener('click', onBackdrop);
    confirmationDialog.showModal();
    confirmationCancel.focus();
  });
}

function formatDate(value) {
  if (value === null || value === undefined || value === '') return 'Not yet';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Unknown';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(timestamp);
}

function configuredDashboardUrl() {
  const matches =
    chrome.runtime.getManifest().externally_connectable?.matches ?? [];
  for (const pattern of matches) {
    try {
      const url = new URL(pattern.replace(/\/\*$/, ''));
      if (url.protocol === 'https:') return url.origin;
    } catch {
      // Ignore invalid manifest entries and try the next declared origin.
    }
  }
  return 'http://localhost:5173';
}

function allowedOrigin(value, patterns) {
  try {
    const candidate = new URL(value);
    if (
      !['http:', 'https:'].includes(candidate.protocol) ||
      candidate.username ||
      candidate.password ||
      candidate.pathname !== '/' ||
      candidate.search ||
      candidate.hash
    ) {
      return null;
    }
    const allowed = patterns.some((pattern) => {
      try {
        return (
          new URL(pattern.replace(/\/\*$/, '')).origin === candidate.origin
        );
      } catch {
        return false;
      }
    });
    return allowed ? candidate.origin : null;
  } catch {
    return null;
  }
}

function allowedApiOrigin(apiBase) {
  const patterns = chrome.runtime.getManifest().host_permissions ?? [];
  return allowedOrigin(apiBase, patterns);
}

function dashboardUrlForApi(apiBase) {
  const configured = configuredDashboardUrl();
  const apiOrigin = allowedApiOrigin(apiBase);
  if (!apiOrigin) return configured;

  const dashboardPatterns =
    chrome.runtime.getManifest().externally_connectable?.matches ?? [];
  if (apiOrigin === 'https://api.leetsync.app') {
    return (
      allowedOrigin('https://app.leetsync.app', dashboardPatterns) ?? configured
    );
  }
  const api = new URL(apiOrigin);
  if (api.hostname === 'localhost' || api.hostname === '127.0.0.1') {
    const localDashboard = `http://${api.hostname}:5173`;
    return allowedOrigin(localDashboard, dashboardPatterns) ?? configured;
  }
  return allowedOrigin(apiOrigin, dashboardPatterns) ?? configured;
}

async function refresh() {
  const state = await chrome.storage.local.get({
    apiBase: 'http://localhost:3000',
    extensionToken: '',
    pendingSubmissions: [],
    detectedUsername: '',
    extensionStatus: 'not-linked',
    lastSyncAt: null,
    lastError: '',
  });
  account.textContent = state.detectedUsername || 'Not detected';
  lastSync.textContent = formatDate(state.lastSyncAt);
  const pendingSubmissions = Array.isArray(state.pendingSubmissions)
    ? state.pendingSubmissions
    : [];
  queueCount.textContent = String(pendingSubmissions.length);
  discard.hidden = pendingSubmissions.length === 0;
  statusDot.classList.toggle('active', state.extensionStatus === 'connected');
  disconnect.hidden =
    typeof state.extensionToken !== 'string' || !state.extensionToken;
  const labels = {
    connected: 'Connected. Accepted submissions sync automatically.',
    mismatch:
      state.lastError || 'The LeetCode username does not match the dashboard.',
    offline:
      state.lastError ||
      'Server unavailable. Submissions are buffered for retry.',
    'waiting-username':
      state.lastError || 'Save your LeetCode username in the dashboard.',
    'waiting-dashboard':
      state.lastError || 'Open the dashboard to finish linking this account.',
    'not-linked':
      state.lastError ||
      'Open the dashboard to link this extension automatically.',
    'capture-error': state.lastError || 'Submission details were incomplete.',
    'buffer-full':
      state.lastError ||
      'Offline storage is full. Reconnect to send saved work.',
  };
  status.textContent =
    labels[state.extensionStatus] || 'Open LeetCode to detect your account.';
}

document
  .querySelector('#open-dashboard')
  .addEventListener('click', async () => {
    const state = await chrome.storage.local.get(['apiBase']);
    const dashboardUrl = state.apiBase
      ? dashboardUrlForApi(state.apiBase)
      : configuredDashboardUrl();
    chrome.tabs.create({ url: dashboardUrl });
  });

disconnect.addEventListener('click', async () => {
  if (
    !(await confirmInPopup({
      title: 'Disconnect this browser?',
      description:
        'LeetSync will stop sending from this browser. Saved submissions stay here and may be sent if you reconnect later.',
      acceptLabel: 'Disconnect browser',
    }))
  )
    return;
  disconnect.disabled = true;
  try {
    const state = await chrome.storage.local.get(['apiBase', 'extensionToken']);
    const apiBase = allowedApiOrigin(state.apiBase);
    const extensionToken =
      typeof state.extensionToken === 'string' ? state.extensionToken : '';
    if (extensionToken && !apiBase) {
      throw new Error('The saved server address is not permitted.');
    }
    if (extensionToken) {
      const response = await fetch(`${apiBase}/api/extension/unpair`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${extensionToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok && response.status !== 401) {
        throw new Error('The server did not confirm the disconnect.');
      }
    }
    await chrome.storage.local.remove('extensionToken');
    notice.textContent = 'This browser is disconnected.';
    await refresh();
  } catch {
    notice.textContent =
      'Could not reach LeetSync. Keep this popup open and try again.';
  } finally {
    disconnect.disabled = false;
  }
});

discard.addEventListener('click', async () => {
  const state = await chrome.storage.local.get({ pendingSubmissions: [] });
  const pendingSubmissions = Array.isArray(state.pendingSubmissions)
    ? state.pendingSubmissions
    : [];
  const count = pendingSubmissions.length;
  if (!count) return refresh();
  if (
    !(await confirmInPopup({
      title: 'Discard saved submissions?',
      description: `Permanently remove ${count} unsent saved submission${count === 1 ? '' : 's'} from this browser. A submission already being sent may still sync. This cannot be undone.`,
      acceptLabel: 'Discard submissions',
    }))
  )
    return;
  chrome.runtime.sendMessage({ type: 'discard-pending' }, async (response) => {
    if (chrome.runtime.lastError || !response?.discarded) {
      notice.textContent =
        'Could not discard the saved submissions. Try again.';
      return;
    }
    notice.textContent = 'Saved submissions were discarded from this browser.';
    await refresh();
  });
});

void refresh();
