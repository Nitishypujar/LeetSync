import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatDashboardRefreshTime,
  getSubmissionSyncSummary,
} from '../src/dashboard-display.mjs';

test('refresh label handles an unavailable timestamp', () => {
  assert.equal(formatDashboardRefreshTime(null), 'Waiting for an update');
  assert.equal(formatDashboardRefreshTime(Number.NaN), 'Waiting for an update');
});

test('refresh label says when a successful refresh happened today', () => {
  assert.equal(
    formatDashboardRefreshTime(
      Date.parse('2026-10-26T12:34:00Z'),
      'en-US',
      'UTC',
      Date.parse('2026-10-26T14:00:00Z'),
    ),
    'today at 12:34 PM',
  );
});

test('refresh label includes the full date when cached dashboard data is older', () => {
  assert.equal(
    formatDashboardRefreshTime(
      Date.parse('2026-10-25T12:34:00Z'),
      'en-US',
      'UTC',
      Date.parse('2026-10-26T14:00:00Z'),
    ),
    'Oct 25, 2026, 12:34 PM',
  );
});

test('refresh label compares dates in the viewer timezone', () => {
  assert.equal(
    formatDashboardRefreshTime(
      Date.parse('2026-10-26T22:00:00Z'),
      'en-US',
      'Asia/Kolkata',
      Date.parse('2026-10-26T18:00:00Z'),
    ),
    'Oct 27, 2026, 3:30 AM',
  );
});

test('empty history does not imply that the user never solved an accepted problem', () => {
  assert.deepEqual(getSubmissionSyncSummary(0, {}), {
    state: 'empty',
    label: 'Waiting for first submission',
    detail:
      'No submissions are recorded in LeetSync yet. An Accepted result captured by the extension will appear here.',
  });
});

test('failed submissions are highlighted even when other submissions synced', () => {
  const summary = getSubmissionSyncSummary(4, {
    synced: 3,
    failed: 1,
  });

  assert.equal(summary.state, 'attention');
  assert.equal(summary.label, 'Sync needs attention');
  assert.match(summary.detail, /3 of 4/);
  assert.match(summary.detail, /1 need a retry/);
});

test('queued work is distinguished from a completed sync', () => {
  const summary = getSubmissionSyncSummary(3, {
    synced: 1,
    pending: 1,
    running: 1,
  });

  assert.equal(summary.state, 'queued');
  assert.match(summary.detail, /2 are waiting for GitHub/);
});

test('missing job records are reported as incomplete instead of synced', () => {
  const summary = getSubmissionSyncSummary(2, { synced: 1 });

  assert.equal(summary.state, 'incomplete');
  assert.match(summary.detail, /1 of 2/);
});

test('fully synced submissions have a completed state', () => {
  const summary = getSubmissionSyncSummary(2, { synced: 2 });

  assert.equal(summary.state, 'synced');
  assert.equal(
    summary.detail,
    '2 recorded submissions committed to your repository.',
  );
});
