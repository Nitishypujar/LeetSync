import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import vm from 'node:vm';
import { test } from 'node:test';

const popupSource = await readFile(
  new URL('../popup.js', import.meta.url),
  'utf8',
);
const popupMarkup = await readFile(
  new URL('../popup.html', import.meta.url),
  'utf8',
);
const popupStyles = await readFile(
  new URL('../popup.css', import.meta.url),
  'utf8',
);
const productionDashboard = 'https://leetsync-nitishypujar.onrender.com';

test('popup announces status and action feedback and supports reduced motion', () => {
  assert.match(
    popupMarkup,
    /id="status"[^>]*role="status"[^>]*aria-live="polite"/,
  );
  assert.match(
    popupMarkup,
    /id="notice"[^>]*role="status"[^>]*aria-live="polite"/,
  );
  assert.match(popupMarkup, /<dialog[\s\S]*id="confirmation-dialog"/);
  assert.doesNotMatch(popupSource, /window\.confirm/);
  assert.match(popupStyles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

function createPopupHarness(savedState = {}) {
  const elements = new Map();
  const openedTabs = [];
  const storageRemovals = [];
  const sentMessages = [];
  const networkRequests = [];
  const manifest = {
    host_permissions: [
      'http://localhost:3000/*',
      'http://127.0.0.1:3000/*',
      'https://api.leetsync.app/*',
      `${productionDashboard}/*`,
    ],
    externally_connectable: {
      matches: [
        'http://localhost:5173/*',
        'http://127.0.0.1:5173/*',
        `${productionDashboard}/*`,
        'https://app.leetsync.app/*',
      ],
    },
  };
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) {
        elements.set(selector, {
          textContent: '',
          hidden: false,
          disabled: false,
          open: false,
          classList: { toggle() {}, add() {}, remove() {} },
          handlers: new Map(),
          addEventListener(type, handler) {
            const listeners = this.handlers.get(type) ?? new Set();
            listeners.add(handler);
            this.handlers.set(type, listeners);
          },
          removeEventListener(type, handler) {
            this.handlers.get(type)?.delete(handler);
          },
          trigger(type, event = {}) {
            let result;
            for (const handler of [...(this.handlers.get(type) ?? [])]) {
              result ??= handler({ target: this, ...event });
            }
            return result;
          },
          focus() {},
          showModal() {
            this.open = true;
          },
          close() {
            this.open = false;
          },
        });
      }
      return elements.get(selector);
    },
  };
  const chrome = {
    runtime: {
      getManifest: () => manifest,
      sendMessage(message, callback) {
        sentMessages.push(message);
        callback({ discarded: true });
      },
    },
    storage: {
      local: {
        async get(defaults) {
          return {
            ...(Array.isArray(defaults)
              ? Object.fromEntries(defaults.map((key) => [key, undefined]))
              : defaults),
            ...savedState,
          };
        },
        async remove(key) {
          storageRemovals.push(key);
        },
      },
    },
    tabs: {
      create({ url }) {
        openedTabs.push(url);
      },
    },
  };
  vm.runInNewContext(popupSource, {
    chrome,
    document,
    URL,
    Intl,
    Date,
    AbortSignal: globalThis.AbortSignal,
    window: {},
    async fetch(url, options) {
      networkRequests.push({ url, options });
      return { ok: true, status: 204 };
    },
  });
  return {
    openedTabs,
    storageRemovals,
    sentMessages,
    networkRequests,
    async openDashboard() {
      await elements.get('#open-dashboard').trigger('click');
    },
    async respondToConfirmation(selector, accepted) {
      const pending = elements.get(selector).trigger('click');
      const dialog = elements.get('#confirmation-dialog');
      for (let attempt = 0; attempt < 5 && !dialog.open; attempt += 1) {
        await Promise.resolve();
      }
      assert.equal(dialog.open, true, 'confirmation dialog should be open');
      elements
        .get(accepted ? '#confirmation-accept' : '#confirmation-cancel')
        .trigger('click');
      await pending;
      return {
        title: elements.get('#confirmation-title').textContent,
        description: elements.get('#confirmation-description').textContent,
        acceptLabel: elements.get('#confirmation-accept').textContent,
      };
    },
  };
}

test('fresh extension popup opens the configured production dashboard', async () => {
  const harness = createPopupHarness();
  await harness.openDashboard();
  assert.deepEqual(harness.openedTabs, [productionDashboard]);
});

test('paired development and preview extensions open their matching dashboard', async () => {
  const local = createPopupHarness({ apiBase: 'http://localhost:3000' });
  await local.openDashboard();
  assert.deepEqual(local.openedTabs, ['http://localhost:5173']);

  const preview = createPopupHarness({ apiBase: productionDashboard });
  await preview.openDashboard();
  assert.deepEqual(preview.openedTabs, [productionDashboard]);
});

test('dashboard link falls back when extension storage contains an unapproved server origin', async () => {
  const harness = createPopupHarness({ apiBase: 'https://attacker.example' });
  await harness.openDashboard();
  assert.deepEqual(harness.openedTabs, [productionDashboard]);
});

test('disconnect requires an in-popup confirmation and preserves queued work', async () => {
  const harness = createPopupHarness({
    extensionToken: 'test-token',
    pendingSubmissions: [{ id: 'queued-submission' }],
  });
  const confirmation = await harness.respondToConfirmation(
    '#disconnect',
    false,
  );

  assert.equal(confirmation.title, 'Disconnect this browser?');
  assert.match(confirmation.description, /Saved submissions stay here/);
  assert.equal(confirmation.acceptLabel, 'Disconnect browser');
  assert.deepEqual(harness.storageRemovals, []);
});

test('disconnect sends its token only to an origin declared in host permissions', async () => {
  const harness = createPopupHarness({
    apiBase: 'https://api.leetsync.app',
    extensionToken: 'test-token',
  });
  await harness.respondToConfirmation('#disconnect', true);

  assert.equal(harness.networkRequests.length, 1);
  assert.equal(
    harness.networkRequests[0].url,
    'https://api.leetsync.app/api/extension/unpair',
  );
  assert.equal(
    harness.networkRequests[0].options.headers.Authorization,
    'Bearer test-token',
  );
  assert.deepEqual(harness.storageRemovals, ['extensionToken']);
});

test('disconnect never sends its token to an unapproved stored server origin', async () => {
  const harness = createPopupHarness({
    apiBase: 'https://attacker.example',
    extensionToken: 'test-token',
  });
  await harness.respondToConfirmation('#disconnect', true);

  assert.deepEqual(harness.networkRequests, []);
  assert.deepEqual(harness.storageRemovals, []);
});

test('discard confirmation states the exact count and cancel leaves the queue alone', async () => {
  const harness = createPopupHarness({
    pendingSubmissions: [{ id: 'one' }, { id: 'two' }],
  });
  const confirmation = await harness.respondToConfirmation('#discard', false);

  assert.equal(confirmation.title, 'Discard saved submissions?');
  assert.match(
    confirmation.description,
    /Permanently remove 2 unsent saved submissions/,
  );
  assert.match(confirmation.description, /cannot be undone/i);
  assert.equal(confirmation.acceptLabel, 'Discard submissions');
  assert.deepEqual(harness.sentMessages, []);
});
