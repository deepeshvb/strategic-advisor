/**
 * CEO-facing briefing coverage: confirm a full check of enabled companies/mailboxes,
 * and only mention a mailbox count when some mailboxes could not be read.
 */

export function isNoMailboxGraphError(err) {
  const status = Number(err?.statusCode || err?.status || 0);
  const body = err?.body;
  const blob = [
    err?.code,
    err?.message,
    typeof body === 'string' ? body : '',
    body?.error?.code,
    body?.error?.message,
    body?.code,
    body?.message,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (
    /mailboxnotenabledforrestapi|mailboxnotenabled|erroritemnotfound|resourcenotfound|hosted on-premise|does not have an exchange|mailbox is either inactive|rest api is not yet supported|ErrorInvalidUser/i.test(
      blob
    )
  ) {
    return true;
  }
  return status === 404;
}

export function companyIsEnabled(company) {
  if (!company || company.active === false) return false;
  const ch = company.channels || {};
  if (ch.email?.enabled) return true;
  if (ch.teams?.enabled || ch.calendar?.enabled || ch.sharepoint?.enabled) return true;
  const extra = ch.additionalEmails?.mailboxes;
  return Array.isArray(extra) && extra.some((m) => m?.adminEmail);
}

export function listEnabledCompanies(companiesConfig) {
  return (companiesConfig?.companies || []).filter(companyIsEnabled);
}

function uniqueMailboxCount(channelData) {
  const seen = new Set();
  for (const c of channelData?.companies || []) {
    for (const u of c.channels?.email?.byUser || []) {
      const key = String(u.userPrincipalName || u.userEmail || u.user || '')
        .toLowerCase()
        .trim();
      if (key) seen.add(key);
    }
  }
  return seen.size;
}

function companyEmailLooksChecked(companyRow) {
  const email = companyRow?.channels?.email;
  if (!email) return false;
  if (email.sharedMonitorAll) return true;
  if (email.error && !(email.byUser || []).length) return false;
  if (Array.isArray(email.byUser) && email.byUser.length > 0) return true;
  if (Array.isArray(email.messages)) return true;
  return !email.error;
}

export function buildFetchCoverage({
  companiesExpected = [],
  companiesMissing = [],
  mailboxesUnread = 0,
  mailboxScanIncomplete = false,
} = {}) {
  const missing = [...new Set((companiesMissing || []).filter(Boolean))];
  const unread = Math.max(0, Number(mailboxesUnread) || 0);
  const incomplete = mailboxScanIncomplete === true || missing.length > 0 || unread > 0;
  return {
    complete: !incomplete,
    companiesExpected: [...new Set((companiesExpected || []).filter(Boolean))],
    companiesMissing: missing,
    mailboxesUnread: unread,
    mailboxScanIncomplete: incomplete,
  };
}

/**
 * Assess whether a briefing dataset covered every enabled company and mailbox.
 * Prefers fetch-time `_coverage` stats; falls back to a conservative snapshot heuristic.
 */
export function assessBriefingCoverage(channelData, opts = {}) {
  const minMailboxes = Math.max(1, Number(opts.minMailboxes) || 80);
  const enabled = listEnabledCompanies(opts.companiesConfig);
  const enabledNames = enabled.map((c) => c.name || c.id).filter(Boolean);
  const stored = channelData?._coverage && typeof channelData._coverage === 'object' ? channelData._coverage : null;

  if (!channelData?.companies?.length) {
    return {
      complete: false,
      companiesExpected: stored?.companiesExpected || enabledNames,
      companiesMissing: stored?.companiesMissing?.length ? stored.companiesMissing : enabledNames,
      mailboxesUnread: Number.isFinite(stored?.mailboxesUnread) ? stored.mailboxesUnread : null,
      mailboxScanIncomplete: true,
    };
  }

  if (stored) {
    const unread = Number(stored.mailboxesUnread);
    const missing = Array.isArray(stored.companiesMissing) ? stored.companiesMissing.filter(Boolean) : [];
    const incomplete = stored.mailboxScanIncomplete === true || stored.complete === false;
    const complete = stored.complete === true && missing.length === 0 && !(unread > 0) && !incomplete;
    return {
      complete,
      companiesExpected: stored.companiesExpected || enabledNames,
      companiesMissing: missing,
      mailboxesUnread: Number.isFinite(unread) && unread > 0 ? unread : complete ? 0 : Number.isFinite(unread) ? unread : null,
      mailboxScanIncomplete: !complete,
    };
  }

  const presentNames = new Set(
    (channelData.companies || []).map((c) => String(c.company || c.name || '').trim()).filter(Boolean)
  );
  const missing = enabledNames.filter((name) => !presentNames.has(name));
  const mailboxCompanies = enabled.filter((c) => c.channels?.email?.enabled || (c.channels?.additionalEmails?.mailboxes || []).length);
  for (const row of channelData.companies || []) {
    const cfg = enabled.find((c) => String(c.id) === String(row.companyId) || c.name === row.company);
    if (!cfg) continue;
    const wantsMail = cfg.channels?.email?.enabled || (cfg.channels?.additionalEmails?.mailboxes || []).length;
    if (wantsMail && !companyEmailLooksChecked(row) && !missing.includes(cfg.name)) {
      missing.push(cfg.name);
    }
  }

  const scanned = uniqueMailboxCount(channelData);
  // Older snapshots have no fetch-time stats. Treat a wide scan as complete, and a thin scan as incomplete.
  const thin = mailboxCompanies.length > 0 && scanned < minMailboxes;
  const complete = missing.length === 0 && !thin && scanned > 0;
  return {
    complete,
    companiesExpected: enabledNames,
    companiesMissing: missing,
    mailboxesUnread: complete ? 0 : null,
    mailboxScanIncomplete: !complete,
  };
}

export function formatBriefingCoverageNote(coverage) {
  if (!coverage || coverage.complete) {
    return 'Checked all enabled companies and mailboxes.';
  }
  const missing = (coverage.companiesMissing || []).filter(Boolean);
  const unread = Number(coverage.mailboxesUnread);
  const bits = [];
  if (missing.length === 1) bits.push(`Could not check ${missing[0]}.`);
  else if (missing.length > 1) bits.push(`Could not check ${missing.join(', ')}.`);
  if (Number.isFinite(unread) && unread > 0) {
    bits.push(`Could not read ${unread} mailbox${unread === 1 ? '' : 'es'}.`);
  } else if (!missing.length) {
    bits.push('Could not read all enabled mailboxes.');
  } else {
    bits.push('Could not read all enabled mailboxes.');
  }
  return bits.join(' ');
}

export function coveragePromptBlock(coverage) {
  if (!coverage || coverage.complete) {
    return (
      '[COVERAGE: all enabled companies and mailboxes were checked. ' +
      'Do NOT mention mailbox totals, email totals, Teams totals, or a Scope line. Coverage is added separately.]'
    );
  }
  const unread = Number(coverage.mailboxesUnread);
  const unreadBit = Number.isFinite(unread) && unread > 0 ? ` ${unread} mailbox${unread === 1 ? '' : 'es'} could not be read.` : '';
  const missing = (coverage.companiesMissing || []).filter(Boolean);
  const missingBit = missing.length ? ` Unchecked companies: ${missing.join(', ')}.` : '';
  return (
    `[COVERAGE WARNING: company-wide visibility is incomplete this run.${unreadBit}${missingBit} ` +
    'Do NOT invent missing mailboxes or threads. Lead with what is present. ' +
    'Do NOT report the total number of mailboxes checked. If you mention coverage, use only the unread mailbox count when one is given.]'
  );
}

const COUNT_LINE =
  /^\s*(scope\s*:|coverage\s*:|mailboxes scanned|scanned\s+\d+\s+mailbox|\d+\s+mailboxes?\s+(scanned|checked|read)|~\s*\d+\s+mailboxes)/i;

/** Drop model-written mailbox/email/Teams totals so the CEO only sees the coverage note we add. */
export function stripMailboxCountScope(text) {
  if (!text) return '';
  const raw = String(text);
  const looksHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (looksHtml) {
    return raw
      .replace(/<p[^>]*>\s*(?:<strong>)?\s*(?:Scope|Coverage)\s*:[\s\S]*?<\/p>/gi, '')
      .replace(/<(h[1-6]|p)[^>]*>\s*(?:<strong>)?[^<]*\b\d+\s+mailboxes?\b[^<]*(?:<\/strong>)?\s*<\/\1>/gi, (block) =>
        /could not read \d+ mailbox/i.test(block) ? block : ''
      )
      .trim();
  }
  return raw
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (!t) return true;
      if (/^checked all enabled companies and mailboxes\.?$/i.test(t)) return true;
      if (/^could not read \d+ mailboxes?\.?$/i.test(t)) return true;
      if (COUNT_LINE.test(t)) return false;
      if (/\b\d+\s+mailboxes?\b/i.test(t) && /\b(scanned|checked|scope|emails in pack|teams msgs)\b/i.test(t)) {
        return false;
      }
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function prependCoverageHtml(html, coverage) {
  const note = formatBriefingCoverageNote(coverage);
  const cleaned = stripMailboxCountScope(html);
  const safe = note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<p>${safe}</p>${cleaned}`;
}

export function prependCoverageText(text, coverage) {
  const note = formatBriefingCoverageNote(coverage);
  const cleaned = stripMailboxCountScope(text);
  return `${note}\n\n${cleaned}`.trim();
}
