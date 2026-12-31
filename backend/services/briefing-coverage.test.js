import assert from 'assert';
import {
  assessBriefingCoverage,
  buildFetchCoverage,
  formatBriefingCoverageNote,
  isNoMailboxGraphError,
  prependCoverageHtml,
  prependCoverageText,
  stripMailboxCountScope,
} from './briefing-coverage.js';

assert.equal(isNoMailboxGraphError({ statusCode: 404, message: 'Not Found' }), true);
assert.equal(isNoMailboxGraphError({ statusCode: 403, message: 'Access denied' }), false);
assert.equal(
  isNoMailboxGraphError({ message: 'MailboxNotEnabledForRESTAPI' }),
  true
);

const complete = assessBriefingCoverage(
  {
    companies: [{ company: 'Othain Group', companyId: '1', channels: { email: { byUser: [{ userEmail: 'a@x.com' }] } } }],
    _coverage: {
      complete: true,
      companiesExpected: ['Othain Group'],
      companiesMissing: [],
      mailboxesUnread: 0,
      mailboxScanIncomplete: false,
    },
  },
  { companiesConfig: { companies: [{ id: '1', name: 'Othain Group', channels: { email: { enabled: true } } }] } }
);
assert.equal(complete.complete, true);
assert.equal(formatBriefingCoverageNote(complete), 'Checked all enabled companies and mailboxes.');
assert.ok(!/\d+/.test(formatBriefingCoverageNote(complete)));

const partial = assessBriefingCoverage(
  {
    companies: [{ company: 'Othain Group', companyId: '1', channels: { email: { byUser: [{ userEmail: 'a@x.com' }] } } }],
    _coverage: {
      complete: false,
      companiesExpected: ['Othain Group', 'Strivio LLC'],
      companiesMissing: ['Strivio LLC'],
      mailboxesUnread: 7,
      mailboxScanIncomplete: true,
    },
  },
  {
    companiesConfig: {
      companies: [
        { id: '1', name: 'Othain Group', channels: { email: { enabled: true } } },
        { id: '4', name: 'Strivio LLC', channels: { email: { enabled: true } } },
      ],
    },
  }
);
assert.equal(partial.complete, false);
assert.equal(
  formatBriefingCoverageNote(partial),
  'Could not check Strivio LLC. Could not read 7 mailboxes.'
);

const unreadOnly = formatBriefingCoverageNote({
  complete: false,
  companiesMissing: [],
  mailboxesUnread: 1,
  mailboxScanIncomplete: true,
});
assert.equal(unreadOnly, 'Could not read 1 mailbox.');

const unknownGap = formatBriefingCoverageNote({
  complete: false,
  companiesMissing: [],
  mailboxesUnread: null,
  mailboxScanIncomplete: true,
});
assert.equal(unknownGap, 'Could not read all enabled mailboxes.');
assert.ok(!/\d+/.test(unknownGap));

const strippedMd = stripMailboxCountScope(
  'Scope: ~247 mailboxes · 1800 emails in pack · 40 Teams msgs · source=live\n\nWeek in summary\nAll good.'
);
assert.equal(strippedMd, 'Week in summary\nAll good.');

const html = prependCoverageHtml(
  '<h3>Sentiment pulse</h3><p>Scope: 247 mailboxes scanned.</p><p>Calm.</p>',
  complete
);
assert.ok(html.startsWith('<p>Checked all enabled companies and mailboxes.</p>'));
assert.ok(!/247/.test(html));
assert.ok(/Calm/.test(html));

const text = prependCoverageText(
  'Scope: ~12 mailboxes · 3 emails · 1 Teams\n\nFollow up with legal.',
  partial
);
assert.ok(text.startsWith('Could not check Strivio LLC. Could not read 7 mailboxes.'));
assert.ok(!/12 mailboxes/.test(text));
assert.ok(/Follow up with legal/.test(text));

const builtComplete = buildFetchCoverage({
  companiesExpected: ['Othain Group'],
  companiesMissing: [],
  mailboxesUnread: 0,
  mailboxScanIncomplete: false,
});
assert.equal(builtComplete.complete, true);
assert.equal(formatBriefingCoverageNote(builtComplete), 'Checked all enabled companies and mailboxes.');

const builtPartial = buildFetchCoverage({
  companiesExpected: ['Othain Group'],
  companiesMissing: [],
  mailboxesUnread: 4,
  mailboxScanIncomplete: true,
});
assert.equal(builtPartial.complete, false);
assert.equal(formatBriefingCoverageNote(builtPartial), 'Could not read 4 mailboxes.');

console.log('briefing-coverage tests passed');
