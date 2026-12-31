import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNotCopiedTriage, formatNotCopiedTriageWhatsApp } from './not-copied-triage.js';

const snapshot = {
  companies: [
    {
      name: 'Jersey',
      channels: {
        email: {
          byUser: [
            {
              user: 'CEO',
              userEmail: 'ceo@example.com',
              messages: [
                {
                  subject: 'CEO inbox item',
                  from: 'a@example.com',
                  toRecipients: ['ceo@example.com'],
                  received: '2026-12-31T12:00:00.000Z',
                  isRead: false,
                },
              ],
            },
            {
              user: 'Priya Shah',
              userEmail: 'priya@example.com',
              messages: [
                {
                  subject: 'Urgent contract deadline',
                  from: 'Legal Team',
                  toRecipients: ['priya@example.com'],
                  ccRecipients: [],
                  received: '2026-12-31T15:00:00.000Z',
                  isRead: false,
                  preview: 'Need a decision today',
                },
                {
                  subject: 'Copied FYI',
                  from: 'Ops',
                  toRecipients: ['priya@example.com'],
                  ccRecipients: ['ceo@example.com'],
                  received: '2026-12-31T14:00:00.000Z',
                  isRead: true,
                },
              ],
            },
            {
              user: 'Marcus Lee',
              userEmail: 'marcus@example.com',
              messages: [
                {
                  subject: 'Vendor invoice overdue',
                  from: 'Billing',
                  toRecipients: ['marcus@example.com'],
                  received: '2026-12-30T10:00:00.000Z',
                  isRead: true,
                  preview: 'Invoice is past due',
                },
              ],
            },
          ],
        },
      },
    },
  ],
};

test('ranks not-copied mail and tags the mailbox owner', () => {
  const result = buildNotCopiedTriage(snapshot, {
    ceoEmails: ['ceo@example.com'],
    now: Date.parse('2026-12-31T16:00:00.000Z'),
  });
  assert.equal(result.notCopiedTotal, 2);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].owner, 'Priya Shah');
  assert.equal(result.items[0].subject, 'Urgent contract deadline');
  assert.equal(result.items[0].status, 'new');
  assert.match(result.items[0].action, /Priya Shah/);
  assert.equal(result.items[1].owner, 'Marcus Lee');
});

test('marks previously briefed open items as stillOpen and ranks them first', () => {
  const first = buildNotCopiedTriage(snapshot, {
    ceoEmails: ['ceo@example.com'],
    now: Date.parse('2026-12-31T16:00:00.000Z'),
  });
  const openKey = first.items.find((i) => i.owner === 'Marcus Lee').key;
  const result = buildNotCopiedTriage(snapshot, {
    ceoEmails: ['ceo@example.com'],
    now: Date.parse('2026-12-31T16:00:00.000Z'),
    memory: { coveredKeys: [openKey], openConcernKeys: [openKey] },
  });
  assert.equal(result.items[0].owner, 'Marcus Lee');
  assert.equal(result.items[0].status, 'stillOpen');
});

test('formats a short WhatsApp triage digest', () => {
  const result = buildNotCopiedTriage(snapshot, {
    ceoEmails: ['ceo@example.com'],
    now: Date.parse('2026-12-31T16:00:00.000Z'),
  });
  const text = formatNotCopiedTriageWhatsApp({ ready: true, ...result });
  assert.match(text, /Not-copied triage/);
  assert.match(text, /Priya Shah/);
});
