/**
 * Rank the company "not copied" mail backlog into an owner-tagged action list.
 * Uses the last full briefing snapshot so Console/WhatsApp can triage without a new Graph scan.
 */

const URGENCY_RE = /\b(urgent|asap|immediately|legal|deadline|overdue|past due|invoice|action required|time[- ]sensitive)\b/i;

function norm(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function mailboxKey(user) {
  return norm(user?.userPrincipalName || user?.userEmail || user?.user || user?.label);
}

function itemKey(item) {
  return `mail|${norm(item.subject).slice(0, 120)}|${norm(item.from).slice(0, 80)}|${norm(item.owner).slice(0, 80)}`;
}

function ceoCopied(message, ceoEmailsLower) {
  const to = [...(message?.toRecipients || []), ...(message?.ccRecipients || [])].map((x) => norm(x));
  return ceoEmailsLower.some((email) => to.some((addr) => addr.includes(email) || email.includes(addr)));
}

function statusFor(key, memory) {
  const covered = new Set((memory?.coveredKeys || []).map((k) => norm(k)));
  const open = new Set((memory?.openConcernKeys || []).map((k) => norm(k)));
  if (!covered.has(key)) return 'new';
  if (open.has(key)) return 'stillOpen';
  return 'repeat';
}

function scoreItem(item, now) {
  let score = 0;
  if (item.status === 'stillOpen') score += 100;
  else if (item.status === 'new') score += 60;
  else score += 8;
  if (item.unread) score += 20;
  const received = Date.parse(item.received || '');
  if (Number.isFinite(received)) {
    const ageHours = Math.max(0, (now - received) / 36e5);
    if (ageHours <= 6) score += 25;
    else if (ageHours <= 24) score += 16;
    else if (ageHours <= 72) score += 8;
  }
  if (URGENCY_RE.test(`${item.subject} ${item.preview}`)) score += 18;
  return score;
}

function actionFor(item) {
  const owner = item.owner || 'the mailbox owner';
  if (item.status === 'stillOpen') return `Ask ${owner} for a status update and next step.`;
  if (URGENCY_RE.test(`${item.subject} ${item.preview}`)) return `Have ${owner} confirm urgency and whether you need to step in.`;
  return `Have ${owner} confirm whether this needs your attention.`;
}

export function collectCeoEmails(cfg = {}, channelData = null, env = process.env) {
  const emails = [
    cfg?.ceo?.email,
    env.CEO_EMAIL,
    ...((channelData?.companies || []).map((c) => c.channels?.email?.adminEmail)),
  ]
    .map((e) => norm(e))
    .filter(Boolean);
  return [...new Set(emails)];
}

export function buildNotCopiedTriage(channelData, opts = {}) {
  const ceoEmailsLower = (opts.ceoEmails || []).map((e) => norm(e)).filter(Boolean);
  const memory = opts.memory || { coveredKeys: [], openConcernKeys: [] };
  const now = opts.now || Date.now();
  const includeRepeat = opts.includeRepeat === true;
  const limit = Math.max(1, Math.min(80, parseInt(opts.limit, 10) || 40));

  const byThread = new Map();
  let scannedMailboxes = 0;
  let notCopiedTotal = 0;

  for (const company of channelData?.companies || []) {
    const companyName = company.company || company.name || company.companyId || '';
    for (const user of company.channels?.email?.byUser || []) {
      const ownerEmail = mailboxKey(user);
      if (!ownerEmail) continue;
      const isCeo = ceoEmailsLower.some((email) => ownerEmail.includes(email) || email.includes(ownerEmail));
      if (isCeo) continue;
      scannedMailboxes += 1;
      const owner = String(user.user || user.userPrincipalName || user.userEmail || ownerEmail).trim();
      for (const message of user.messages || []) {
        if (ceoCopied(message, ceoEmailsLower)) continue;
        notCopiedTotal += 1;
        const subject = String(message.subject || '(no subject)').trim();
        const from = String(message.fromName || message.from || 'unknown').trim();
        const threadKey = `${norm(subject)}|${norm(from)}`;
        const draft = {
          subject,
          from,
          owner,
          ownerEmail,
          owners: [owner],
          company: companyName,
          received: message.received || null,
          unread: message.isRead === false,
          preview: String(message.preview || '').replace(/\s+/g, ' ').trim().slice(0, 180),
          folder: message.folder === 'sent' ? 'sent' : 'inbox',
        };
        const key = itemKey(draft);
        draft.key = key;
        draft.status = statusFor(key, memory);
        const existing = byThread.get(threadKey);
        if (!existing) {
          byThread.set(threadKey, draft);
          continue;
        }
        if (!existing.owners.includes(owner)) existing.owners.push(owner);
        const existingScore = scoreItem(existing, now);
        const nextScore = scoreItem(draft, now);
        if (nextScore > existingScore) {
          draft.owners = existing.owners;
          byThread.set(threadKey, draft);
        }
      }
    }
  }

  const ranked = [...byThread.values()]
    .filter((item) => includeRepeat || item.status !== 'repeat')
    .map((item) => {
      const score = scoreItem(item, now);
      return {
        ...item,
        owner: item.owners.join(', '),
        score,
        action: actionFor({ ...item, owner: item.owners[0] || item.owner }),
      };
    })
    .sort((a, b) => b.score - a.score || String(b.received || '').localeCompare(String(a.received || '')))
    .slice(0, limit)
    .map((item, index) => ({ rank: index + 1, ...item }));

  return {
    scannedMailboxes,
    notCopiedTotal,
    uniqueThreads: byThread.size,
    openCount: ranked.length,
    newCount: ranked.filter((i) => i.status === 'new').length,
    stillOpenCount: ranked.filter((i) => i.status === 'stillOpen').length,
    items: ranked,
  };
}

export function formatNotCopiedTriageWhatsApp(result, { limit = 8 } = {}) {
  if (!result?.ready) {
    return '📋 Not-copied triage is unavailable. Wait for the next full Chanakya scan, then reply "triage".';
  }
  const items = (result.items || []).slice(0, limit);
  const lines = [
    '📋 Not-copied triage',
    `${result.notCopiedTotal || 0} not-copied messages · ${result.uniqueThreads || 0} threads · showing top ${items.length}`,
    '',
  ];
  if (!items.length) {
    lines.push('No new or still-open not-copied items in the latest snapshot.');
    return lines.join('\n');
  }
  for (const item of items) {
    lines.push(`${item.rank}. [${item.status}] ${item.owner}`);
    lines.push(`   ${item.subject}`);
    lines.push(`   From ${item.from} · ${item.action}`);
  }
  lines.push('', 'Full ranked list: Console → Chanakya → Not-copied triage.');
  let text = lines.join('\n');
  if (text.length > 1400) text = text.slice(0, 1380) + '\n…';
  return text;
}
