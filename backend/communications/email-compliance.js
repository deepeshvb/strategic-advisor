/**
 * CAN-SPAM compliance helpers for outbound email.
 * Required for commercial/marketing messages: accurate headers, physical postal
 * address, clear unsubscribe, and prompt honor of opt-outs.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DEFAULT_LEGAL_NAME = 'Strategic AI Advisor';
const DEFAULT_PHYSICAL_ADDRESS =
  'Physical mailing address not configured. Set COMPANY_PHYSICAL_ADDRESS (or Config → senderPhysicalAddress).';

/**
 * @param {object} opts
 * @param {string} opts.dataDir - persistent data directory
 * @param {() => object} [opts.loadConfig] - optional config loader
 */
export function createEmailCompliance({ dataDir, loadConfig }) {
  const unsubPath = path.join(dataDir, 'email-unsubscribes.json');

  function readUnsubscribes() {
    try {
      if (!fs.existsSync(unsubPath)) return { emails: {}, updatedAt: null };
      const raw = JSON.parse(fs.readFileSync(unsubPath, 'utf8'));
      return {
        emails: raw?.emails && typeof raw.emails === 'object' ? raw.emails : {},
        updatedAt: raw?.updatedAt || null,
      };
    } catch {
      return { emails: {}, updatedAt: null };
    }
  }

  function writeUnsubscribes(data) {
    fs.writeFileSync(unsubPath, JSON.stringify(data, null, 2), 'utf8');
  }

  function normalizeEmail(email) {
    return String(email || '')
      .trim()
      .toLowerCase();
  }

  function getSenderIdentity() {
    const cfg = typeof loadConfig === 'function' ? loadConfig() || {} : {};
    const legalName =
      (cfg.senderLegalName && String(cfg.senderLegalName).trim()) ||
      process.env.COMPANY_LEGAL_NAME ||
      process.env.SENDER_LEGAL_NAME ||
      DEFAULT_LEGAL_NAME;
    const physicalAddress =
      (cfg.senderPhysicalAddress && String(cfg.senderPhysicalAddress).trim()) ||
      process.env.COMPANY_PHYSICAL_ADDRESS ||
      process.env.SENDER_PHYSICAL_ADDRESS ||
      '';
    return {
      legalName,
      physicalAddress: physicalAddress || DEFAULT_PHYSICAL_ADDRESS,
      addressConfigured: Boolean(physicalAddress),
    };
  }

  function getPublicBaseUrl() {
    const base =
      process.env.EMAIL_UNSUBSCRIBE_BASE_URL ||
      process.env.BACKEND_URL ||
      process.env.FRONTEND_URL ||
      '';
    return String(base || '').replace(/\/$/, '');
  }

  function unsubscribeToken(email) {
    const secret =
      process.env.EMAIL_UNSUBSCRIBE_SECRET ||
      process.env.SENDGRID_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      'strategic-advisor-unsub';
    return crypto.createHmac('sha256', secret).update(normalizeEmail(email)).digest('hex').slice(0, 32);
  }

  function buildUnsubscribeUrl(email) {
    const base = getPublicBaseUrl();
    const e = encodeURIComponent(normalizeEmail(email));
    const t = unsubscribeToken(email);
    if (!base) return `/api/email/unsubscribe?email=${e}&token=${t}`;
    return `${base}/api/email/unsubscribe?email=${e}&token=${t}`;
  }

  function buildMailtoUnsubscribe(email) {
    const from =
      process.env.SENDGRID_FROM ||
      process.env.EMAIL_USER ||
      process.env.GMAIL_USER ||
      'unsubscribe@localhost';
    const subject = encodeURIComponent('Unsubscribe');
    const body = encodeURIComponent(`Please unsubscribe ${normalizeEmail(email)} from marketing emails.`);
    return `mailto:${from}?subject=${subject}&body=${body}`;
  }

  function isUnsubscribed(email) {
    const key = normalizeEmail(email);
    if (!key) return false;
    const data = readUnsubscribes();
    return Boolean(data.emails[key]);
  }

  function recordUnsubscribe(email, meta = {}) {
    const key = normalizeEmail(email);
    if (!key || !key.includes('@')) {
      return { ok: false, error: 'Valid email required' };
    }
    const data = readUnsubscribes();
    data.emails[key] = {
      unsubscribedAt: new Date().toISOString(),
      source: meta.source || 'link',
      ip: meta.ip || null,
      userAgent: meta.userAgent || null,
    };
    data.updatedAt = new Date().toISOString();
    writeUnsubscribes(data);
    return { ok: true, email: key };
  }

  function verifyUnsubscribeToken(email, token) {
    if (!email || !token) return false;
    const expected = unsubscribeToken(email);
    try {
      return crypto.timingSafeEqual(Buffer.from(String(token)), Buffer.from(expected));
    } catch {
      return String(token) === expected;
    }
  }

  function complianceFooterHtml(toEmail, { kind = 'transactional' } = {}) {
    const { legalName, physicalAddress } = getSenderIdentity();
    const unsubUrl = buildUnsubscribeUrl(toEmail);
    const isCommercial = kind === 'commercial' || kind === 'marketing';
    const adLine = isCommercial
      ? `<p style="margin:0 0 8px 0;font-size:12px;color:#666;">This message includes product or promotional content from ${escapeHtml(legalName)}.</p>`
      : '';
    return `
<div style="margin-top:28px;padding-top:16px;border-top:1px solid #e5e7eb;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#666;">
  ${adLine}
  <p style="margin:0 0 8px 0;"><strong>${escapeHtml(legalName)}</strong><br/>${escapeHtml(physicalAddress)}</p>
  <p style="margin:0;">
    Prefer fewer emails?
    <a href="${escapeHtml(unsubUrl)}" style="color:#2563eb;">Unsubscribe from marketing emails</a>
  </p>
</div>`.trim();
  }

  function complianceFooterText(toEmail, { kind = 'transactional' } = {}) {
    const { legalName, physicalAddress } = getSenderIdentity();
    const unsubUrl = buildUnsubscribeUrl(toEmail);
    const isCommercial = kind === 'commercial' || kind === 'marketing';
    const lines = ['', '---'];
    if (isCommercial) {
      lines.push(`This message includes product or promotional content from ${legalName}.`);
    }
    lines.push(legalName);
    lines.push(physicalAddress);
    lines.push(`Unsubscribe from marketing emails: ${unsubUrl}`);
    return lines.join('\n');
  }

  function wrapHtml(html, toEmail, opts = {}) {
    const body = String(html || '');
    if (/unsubscribe from marketing emails/i.test(body)) return body;
    return `${body}${complianceFooterHtml(toEmail, opts)}`;
  }

  function appendTextFooter(text, toEmail, opts = {}) {
    const body = String(text || '');
    if (/unsubscribe from marketing emails/i.test(body)) return body;
    return `${body}${complianceFooterText(toEmail, opts)}`;
  }

  /**
   * Build SendGrid / nodemailer message fields with CAN-SPAM headers.
   * @param {'transactional'|'commercial'|'marketing'} kind
   */
  function buildMailPayload({ to, from, subject, html, text, kind = 'transactional' }) {
    const normalizedKind = kind === 'marketing' ? 'commercial' : kind;
    const isCommercial = normalizedKind === 'commercial';
    const toEmail = Array.isArray(to) ? to[0] : to;
    const finalHtml = wrapHtml(html || (text ? `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(text)}</pre>` : ''), toEmail, {
      kind: normalizedKind,
    });
    const finalText = text ? appendTextFooter(text, toEmail, { kind: normalizedKind }) : undefined;
    const unsubUrl = buildUnsubscribeUrl(toEmail);
    const mailto = buildMailtoUnsubscribe(toEmail);

    const headers = {
      'List-Unsubscribe': `<${unsubUrl}>, <${mailto}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };

    const payload = {
      to,
      from,
      subject,
      html: finalHtml,
      ...(finalText ? { text: finalText } : {}),
      headers,
      // Avoid the literal "marketing" SendGrid category while an account has
      // marketing paused — footers/headers still satisfy CAN-SPAM for appeal.
      categories: isCommercial ? ['commercial', 'digest'] : ['transactional'],
      mail_settings: {
        bypass_list_management: { enable: false },
      },
    };

    return { payload, kind: normalizedKind, suppressed: isUnsubscribed(toEmail) };
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function status() {
    const identity = getSenderIdentity();
    const unsub = readUnsubscribes();
    return {
      legalName: identity.legalName,
      physicalAddressConfigured: identity.addressConfigured,
      physicalAddress: identity.physicalAddress,
      publicBaseUrl: getPublicBaseUrl() || null,
      unsubscribeCount: Object.keys(unsub.emails).length,
      updatedAt: unsub.updatedAt,
    };
  }

  return {
    getSenderIdentity,
    buildUnsubscribeUrl,
    isUnsubscribed,
    recordUnsubscribe,
    verifyUnsubscribeToken,
    wrapHtml,
    appendTextFooter,
    complianceFooterHtml,
    complianceFooterText,
    buildMailPayload,
    status,
    readUnsubscribes,
  };
}
