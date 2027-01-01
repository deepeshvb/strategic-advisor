/**
 * Microsoft Graph API service for Teams, Email, Calendar, SharePoint
 * Uses MSAL client credentials flow (app-only)
 */
import { ConfidentialClientApplication } from '@azure/msal-node';

/** Return ISO string for N days ago (UTC). Used for receivedDateTime ge filter. */
function getReceivedSinceISO(daysBack) {
  if (daysBack == null || typeof daysBack !== 'number' || daysBack <= 0) return null;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysBack);
  return d.toISOString();
}

/**
 * Graph $filter DateTimeOffset values must be unquoted and without milliseconds
 * (e.g. receivedDateTime ge 2026-11-27T00:00:00Z). Quoted / ms forms fail for many
 * mailboxes and were silently skipped → CEO-only packs.
 */
function toGraphDateTimeFilter(field, isoOrDate) {
  if (!isoOrDate) return null;
  const d = new Date(isoOrDate);
  if (!Number.isFinite(d.getTime())) return null;
  const iso = d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return `${field} ge ${iso}`;
}
import { Client } from '@microsoft/microsoft-graph-client';
import 'isomorphic-fetch';
import { isNoMailboxGraphError } from './briefing-coverage.js';

const IS_CLOUD_GRAPH =
  Boolean(process.env.RENDER || process.env.FLY_APP_NAME || process.env.RAILWAY_ENVIRONMENT) ||
  /^1|true|yes$/i.test(process.env.CLOUD_DEPLOY || '');
const PREVIEW_CHARS = IS_CLOUD_GRAPH
  ? Math.max(80, parseInt(process.env.CLOUD_PREVIEW_CHARS, 10) || 140)
  : 500;

function mapLeanMailMessage(m, folder) {
  const base = {
    subject: m.subject,
    from: m.from?.emailAddress?.address,
    fromName: m.from?.emailAddress?.name,
    toRecipients: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean).slice(0, IS_CLOUD_GRAPH ? 8 : 50),
    ccRecipients: (m.ccRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean).slice(0, IS_CLOUD_GRAPH ? 8 : 50),
    received: m.receivedDateTime,
    isRead: m.isRead,
    preview: m.bodyPreview?.substring(0, PREVIEW_CHARS),
    folder,
  };
  if (!IS_CLOUD_GRAPH) {
    base.toRecipientsNames = (m.toRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean);
    base.ccRecipientsNames = (m.ccRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean);
  }
  return base;
}

/**
 * Normalize Azure AD errors into user-friendly messages
 */
function normalizeAzureError(err) {
  const msg = err?.message || String(err);
  const lower = msg.toLowerCase();

  if (lower.includes('aadsts700016') || lower.includes('700016')) {
    return {
      error: 'App not found in tenant',
      errorHint: 'The Azure app is not registered in your company tenant. Create a new app in Azure Portal while signed into your company tenant (Othain Group), or use an app that was registered there. See ADMIN-CONFIG-REQUEST.md for steps.',
    };
  }
  if (lower.includes('aadsts7000215') || lower.includes('7000215')) {
    return {
      error: 'Invalid client secret',
      errorHint: 'The client secret may have expired or is incorrect. Create a new secret in Azure Portal → App registrations → Your app → Certificates & secrets.',
    };
  }
  if (lower.includes('aadsts7000222') || lower.includes('7000222')) {
    return {
      error: 'Client secret expired',
      errorHint: 'The client secret has expired. Create a new secret in Azure Portal and update your configuration.',
    };
  }
  if (lower.includes('aadsts70011') || lower.includes('70011')) {
    return {
      error: 'Invalid scope or permissions',
      errorHint: 'The app may lack required permissions. Add Microsoft Graph API permissions (Channel.ReadBasic.All, Mail.Read, etc.) and grant admin consent.',
    };
  }
  if (lower.includes('invalid_client') || lower.includes('unauthorized_client')) {
    return {
      error: 'Authentication failed',
      errorHint: 'Check App ID, Client Secret, and Tenant ID. Ensure the app is registered in the correct tenant (your company, not personal Microsoft account).',
    };
  }
  if (lower.includes('access is denied') || lower.includes('access_denied')) {
    return {
      error: 'Access is denied',
      errorHint: 'The app lacks permission to read mail. In Azure Portal → App registrations → Your app → API permissions: add Mail.Read (Application), then click Grant admin consent for [Organization].',
    };
  }

  return { error: msg, errorHint: null };
}

/**
 * Get access token using client credentials
 */
async function getAccessToken(tenantId, clientId, clientSecret) {
  const msalConfig = {
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      clientSecret,
    },
  };
  const cca = new ConfidentialClientApplication(msalConfig);
  const result = await cca.acquireTokenByClientCredential({
    scopes: ['https://graph.microsoft.com/.default'],
  });
  return result?.accessToken || null;
}

/**
 * Test Azure/M365 connectivity for briefing health check. Returns { ok: true } or { ok: false, error, errorHint }.
 */
export async function testAzureConnection(tenantId, clientId, clientSecret) {
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) return { ok: false, error: 'No access token', errorHint: 'Check App ID, Tenant ID, and Client Secret in Config.' };
    const client = createGraphClient(token);
    await client.api('/organization').top(1).get();
    return { ok: true };
  } catch (err) {
    const normalized = normalizeAzureError(err);
    return { ok: false, error: normalized.error, errorHint: normalized.errorHint };
  }
}

/**
 * Create authenticated Graph client
 */
function createGraphClient(accessToken) {
  return Client.init({
    authProvider: (done) => done(null, accessToken),
  });
}

/**
 * Fetch Teams data: joined team channels + 1:1 / group chats
 * userPrincipalName: required for app-only (e.g. strategic-monitor@company.com)
 * opts.includeChats: pull /users/{id}/chats (needs Chat.Read.All application + admin consent)
 */
export async function fetchTeamsData(tenantId, clientId, clientSecret, userPrincipalName = null, opts = {}) {
  const result = {
    teams: [],
    unreadMessages: 0,
    mentions: [],
    recentMessages: [],
    chats: [],
    error: null,
    sourceUser: userPrincipalName || null,
  };
  const maxTeams = Math.min(20, Math.max(1, parseInt(opts.maxTeams, 10) || 5));
  const maxChannels = Math.min(12, Math.max(1, parseInt(opts.maxChannels, 10) || 4));
  const maxMessages = Math.min(40, Math.max(5, parseInt(opts.maxMessages, 10) || 20));
  const includeChats = opts.includeChats !== false;
  const maxChats = Math.min(40, Math.max(0, parseInt(opts.maxChats, 10) || (includeChats ? 15 : 0)));
  const maxChatMessages = Math.min(30, Math.max(3, parseInt(opts.maxChatMessages, 10) || 10));
  const sourceUser = opts.sourceUser || userPrincipalName || null;
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    const userPath = userPrincipalName ? `/users/${encodeURIComponent(userPrincipalName)}` : '/me';

    // Get joined teams (app-only requires /users/{id})
    const teamsResponse = await client.api(`${userPath}/joinedTeams`).get();
    const teams = teamsResponse?.value || [];
    result.teams = teams.map((t) => ({ id: t.id, name: t.displayName }));

    // Sample joined teams/channels for this user (not a full tenant /teams scan)
    for (const team of teams.slice(0, maxTeams)) {
      try {
        const channelsRes = await client.api(`/teams/${team.id}/channels`).get();
        const channels = channelsRes?.value || [];
        for (const ch of channels.slice(0, maxChannels)) {
          try {
            const messagesRes = await client.api(
              `/teams/${team.id}/channels/${ch.id}/messages`
            ).top(maxMessages).get();
            const messages = messagesRes?.value || [];
            for (const msg of messages) {
              if (msg.lastModifiedDateTime) {
                result.unreadMessages++;
              }
              const preview = msg.body?.content?.replace(/<[^>]+>/g, ' ').substring(0, 300) || '';
              if (msg.mentions?.length) {
                result.mentions.push({
                  team: team.displayName,
                  channel: ch.displayName,
                  from: msg.from?.user?.displayName,
                  preview: preview || msg.body?.content?.substring(0, 100),
                  sourceUser,
                  kind: 'channel',
                });
              }
              // Include all messages for name search (e.g. "Vishnu" in body text, not just @mentions)
              result.recentMessages.push({
                team: team.displayName,
                channel: ch.displayName,
                from: msg.from?.user?.displayName,
                preview,
                created: msg.createdDateTime,
                sourceUser,
                kind: 'channel',
              });
            }
          } catch (_) {
            // Channel may not support messages
          }
        }
      } catch (_) {
        // Team may not have channels
      }
    }

    // 1:1 and group chats (requires Chat.Read.All application permission + admin consent)
    if (includeChats && maxChats > 0) {
      try {
        const chatsRes = await client
          .api(`${userPath}/chats`)
          .select('id,topic,chatType,lastUpdatedDateTime')
          .top(Math.min(50, maxChats * 2))
          .get();
        const chats = (chatsRes?.value || [])
          .filter((c) => c.chatType === 'oneOnOne' || c.chatType === 'group' || c.chatType === 'meeting')
          .slice(0, maxChats);
        result.chats = chats.map((c) => ({
          id: c.id,
          topic: c.topic || null,
          chatType: c.chatType,
          lastUpdated: c.lastUpdatedDateTime,
        }));

        for (const chat of chats) {
          try {
            let membersLabel = chat.topic || (chat.chatType === 'oneOnOne' ? '1:1 chat' : `${chat.chatType} chat`);
            try {
              const membersRes = await client.api(`/chats/${chat.id}/members`).top(8).get();
              const names = (membersRes?.value || [])
                .map((m) => m.displayName || m.email || m.userId)
                .filter(Boolean)
                .slice(0, 6);
              if (names.length) {
                membersLabel = chat.chatType === 'oneOnOne'
                  ? `1:1: ${names.filter((n) => String(n).toLowerCase() !== String(sourceUser || '').split('@')[0].toLowerCase()).join(', ') || names.join(', ')}`
                  : `${chat.chatType}: ${names.join(', ')}`;
              }
            } catch (_) { /* members optional */ }

            const msgRes = await client
              .api(`/chats/${chat.id}/messages`)
              .top(maxChatMessages)
              .get();
            for (const msg of (msgRes?.value || [])) {
              // Skip system / empty messages
              const preview = (msg.body?.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 300);
              if (!preview || msg.messageType === 'systemEventMessage') continue;
              result.recentMessages.push({
                team: 'Teams chat',
                channel: membersLabel,
                from: msg.from?.user?.displayName || msg.from?.application?.displayName || null,
                preview,
                created: msg.createdDateTime,
                sourceUser,
                kind: chat.chatType === 'oneOnOne' ? 'chat1to1' : 'chatGroup',
                chatType: chat.chatType,
              });
            }
          } catch (_) {
            // Chat messages may be inaccessible for this user
          }
        }
      } catch (chatErr) {
        // Don't fail the whole Teams pull if Chat.Read.All is missing — keep channel messages
        const hint = String(chatErr?.message || chatErr || '');
        if (/Forbidden|Authorization_RequestDenied|AccessDenied|401|403/i.test(hint)) {
          result.chatError = 'Chat.Read.All missing or not consented — 1:1 chats skipped; channel messages still included.';
        } else {
          result.chatError = hint.slice(0, 180);
        }
      }
    }

    // Prefer newest across channels + chats
    if (result.recentMessages.length) {
      result.recentMessages.sort((a, b) => new Date(b.created || 0) - new Date(a.created || 0));
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Fetch mail data: unread count, recent messages
 * userPrincipalName: required for app-only (e.g. strategic-monitor@company.com)
 */
export async function fetchMailData(tenantId, clientId, clientSecret, userPrincipalName = null) {
  const result = { unreadCount: 0, messages: [], error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    const userPath = userPrincipalName ? `/users/${encodeURIComponent(userPrincipalName)}` : '/me';

    const inboxRes = await client.api(`${userPath}/mailFolders/inbox/messages`).top(20).get();
    const messages = inboxRes?.value || [];
    result.unreadCount = messages.filter((m) => !m.isRead).length;
    result.messages = messages.slice(0, 10).map((m) => ({
      subject: m.subject,
      from: m.from?.emailAddress?.address,
      received: m.receivedDateTime,
      isRead: m.isRead,
      preview: m.bodyPreview?.substring(0, 80),
    }));

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Fetch inbox + sent for a SINGLE user by email/UPN - used to guarantee CEO mailbox is included for employee insights
 * options: { receivedSince } - optional ISO date string; only messages received on or after this date (UTC)
 */
export async function fetchMailInboxAndSentForUser(tenantId, clientId, clientSecret, userPrincipalName, messagesPerFolder = 60, options = {}) {
  const result = { byUser: [], error: null };
  if (!userPrincipalName) return result;
  const receivedSince = options?.receivedSince || null;
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userRes = await client.api(`/users/${encodeURIComponent(userPrincipalName)}`).select('id,displayName,mail,userPrincipalName').get();
    const user = userRes;
    const mapMsg = (m, folder) => ({
      ...mapLeanMailMessage(m, folder),
      user: user.displayName || user.mail || user.userPrincipalName,
      userEmail: user.mail || user.userPrincipalName,
    });
    const dateFilter = toGraphDateTimeFilter('receivedDateTime', receivedSince);
    const inboxReq = client.api(`/users/${user.id}/mailFolders/inbox/messages`)
      .select('subject,from,toRecipients,ccRecipients,receivedDateTime,isRead,bodyPreview')
      .top(messagesPerFolder);
    const sentReq = client.api(`/users/${user.id}/mailFolders/sentitems/messages`)
      .select('subject,from,toRecipients,ccRecipients,receivedDateTime,isRead,bodyPreview')
      .top(messagesPerFolder);
    if (dateFilter) {
      inboxReq.filter(dateFilter);
      sentReq.filter(dateFilter);
    }
    const [inboxRes, sentRes] = await Promise.all([inboxReq.get(), sentReq.get()]);
    const inboxMsgs = (inboxRes?.value || []).map((m) => mapMsg(m, 'inbox'));
    const sentMsgs = (sentRes?.value || []).map((m) => mapMsg(m, 'sent'));
    const messages = [...inboxMsgs, ...sentMsgs].sort((a, b) => new Date(b.received || 0) - new Date(a.received || 0));
    result.byUser.push({ user: user.displayName || user.mail, userPrincipalName: user.userPrincipalName, messages });
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Fetch lean inbox+sent for one Graph user object. Includes BOTH read and unread (no isRead filter).
 */
async function fetchLeanMailboxForUser(client, user, messagesPerUser, receivedSince = null) {
  const perUser = messagesPerUser;
  const dateFilter = toGraphDateTimeFilter('receivedDateTime', receivedSince);
  const inboxReq = client.api(`/users/${user.id}/mailFolders/inbox/messages`)
    .select('subject,from,toRecipients,ccRecipients,receivedDateTime,isRead,bodyPreview')
    .top(perUser);
  const sentReq = client.api(`/users/${user.id}/mailFolders/sentitems/messages`)
    .select('subject,from,toRecipients,ccRecipients,receivedDateTime,isRead,bodyPreview')
    .top(perUser);
  if (dateFilter) {
    inboxReq.filter(dateFilter);
    sentReq.filter(dateFilter);
  }
  const [inboxRes, sentRes] = await Promise.all([inboxReq.get(), sentReq.get()]);
  const inboxMsgs = (inboxRes?.value || []).map((m) => ({
    ...mapLeanMailMessage(m, 'inbox'),
    user: user.displayName || user.mail || user.userPrincipalName,
    userEmail: user.mail || user.userPrincipalName,
  }));
  const sentMsgs = (sentRes?.value || []).map((m) => ({
    ...mapLeanMailMessage(m, 'sent'),
    user: user.displayName || user.mail || user.userPrincipalName,
    userEmail: user.mail || user.userPrincipalName,
  }));
  const messages = [...inboxMsgs, ...sentMsgs].sort((a, b) => new Date(b.received || 0) - new Date(a.received || 0));
  return {
    user: user.displayName || user.mail,
    userPrincipalName: user.userPrincipalName,
    userEmail: user.mail || user.userPrincipalName,
    messages,
  };
}

/**
 * Fetch mail from ALL users in the tenant (requires Mail.Read + User.ReadBasic.All application permissions)
 * Returns combined inbox data with user attribution for CEO "what do I need to know where I'm not copied" queries
 * prioritizeUserEmails: optional array of emails/UPNs to fetch first (e.g. CEO, requested employee)
 * receivedSince: optional ISO date string; only messages received on or after this date (UTC)
 * options.restrictToUserEmails: when set, ONLY fetch these mailboxes (stable briefing roster) — both read + unread
 */
export async function fetchMailFromAllUsers(tenantId, clientId, clientSecret, maxUsers = 15, messagesPerUser = 5, prioritizeUserEmails = [], receivedSince = null, options = {}) {
  const result = {
    byUser: [],
    error: null,
    rosterMode: false,
    failedReads: 0,
    skippedNoMailbox: 0,
    directoryUsers: 0,
    attempted: 0,
    hitUserCap: false,
    scanIncomplete: false,
  };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    const restrictTo = [...new Set(
      (options.restrictToUserEmails || [])
        .map((e) => String(e || '').toLowerCase().trim())
        .filter((e) => e.includes('@'))
    )];

    // Stable roster mode: fetch exactly the previously successful mailboxes (read + unread).
    if (restrictTo.length) {
      result.rosterMode = true;
      const targetLimit = Math.min(maxUsers, restrictTo.length);
      let attempted = 0;
      result.directoryUsers = restrictTo.length;
      for (const upn of restrictTo) {
        if (result.byUser.length >= targetLimit) break;
        attempted++;
        try {
          const user = await client.api(`/users/${encodeURIComponent(upn)}`)
            .select('id,displayName,mail,userPrincipalName')
            .get();
          if (!user?.id) continue;
          const entry = await fetchLeanMailboxForUser(client, user, messagesPerUser, receivedSince);
          result.byUser.push(entry);
        } catch (err) {
          if (isNoMailboxGraphError(err)) result.skippedNoMailbox += 1;
          else result.failedReads += 1;
        }
      }
      result.attempted = attempted;
      result.hitUserCap = result.byUser.length >= maxUsers && attempted < restrictTo.length;
      result.scanIncomplete = result.failedReads > 0 || result.hitUserCap;
      if (IS_CLOUD_GRAPH) {
        console.log(`☁️ Graph roster mailboxes: ${result.byUser.length}/${targetLimit} succeeded (attempted ${attempted}, unread failures ${result.failedReads}, read+unread, since=${receivedSince || 'none'})`);
      }
      return result;
    }

    // List users (exclude guests). Page the directory so briefing coverage is not stuck at the first ~100 AAD users.
    const pageSize = 100;
    const userCap = IS_CLOUD_GRAPH ? Math.min(999, Math.max(maxUsers * 4, 200)) : 999;
    let users = [];
    let usersReq = client.api('/users').select('id,displayName,mail,userPrincipalName').top(pageSize);
    while (users.length < userCap) {
      const usersRes = await usersReq.get();
      const batch = (usersRes?.value || []).filter((u) => {
        const upn = (u.userPrincipalName || '').toLowerCase();
        return !upn.includes('#ext#'); // Exclude guest accounts
      });
      users.push(...batch);
      const next = usersRes?.['@odata.nextLink'];
      if (!next || batch.length === 0) break;
      usersReq = client.api(next.replace('https://graph.microsoft.com/v1.0', ''));
      if (users.length >= userCap) break;
    }
    if (users.length > userCap) users = users.slice(0, userCap);
    result.directoryUsers = users.length;
    const directoryTruncated = users.length >= userCap;

    // Prioritize CEO and requested employee so they're fetched first (critical for employee insights)
    const prioSet = new Set(prioritizeUserEmails.map((e) => (e || '').toLowerCase()).filter(Boolean));
    if (prioSet.size > 0) {
      const priority = [];
      const rest = [];
      for (const u of users) {
        const key = (u.mail || u.userPrincipalName || '').toLowerCase();
        const dn = (u.displayName || '').toLowerCase();
        let match = key && prioSet.has(key) || prioritizeUserEmails.some((p) => dn.includes((p || '').toLowerCase()));
        // Also prioritize when query is "Manpreet Kaur" and display is "Manpreet K." (first name + last initial)
        if (!match && prioritizeUserEmails.some((p) => {
          const q = (p || '').toLowerCase().trim();
          if (!q.includes('@') && q.includes(' ')) {
            const [first, ...restParts] = q.split(/\s+/).filter(Boolean);
            const last = restParts.join(' ');
            return dn.startsWith(first + ' ') && (dn.includes(last) || (last.length >= 1 && dn.includes(last[0] + '.')));
          }
          return false;
        })) match = true;
        if (match) priority.push(u);
        else rest.push(u);
      }
      users = [...priority, ...rest];
    }

    // Keep scanning the directory until we collect maxUsers SUCCESSFUL mailboxes.
    // Many AAD users have no Exchange mailbox; slicing first N alone often left briefings
    // with only the CEO + 1 shared mailbox on cloud.
    const candidateLimit = Math.min(users.length, Math.max(maxUsers * 5, maxUsers + 20));
    let attempted = 0;
    for (const user of users.slice(0, candidateLimit)) {
      if (result.byUser.length >= maxUsers) break;
      attempted++;
      try {
        const entry = await fetchLeanMailboxForUser(client, user, messagesPerUser, receivedSince);
        result.byUser.push(entry);
      } catch (err) {
        // No Exchange mailbox is expected for some directory users; real read failures count as unread.
        if (isNoMailboxGraphError(err)) result.skippedNoMailbox += 1;
        else result.failedReads += 1;
      }
    }
    result.attempted = attempted;
    const untried = Math.max(0, users.length - attempted);
    result.hitUserCap = directoryTruncated || (untried > 0 && (result.byUser.length >= maxUsers || attempted >= candidateLimit));
    result.scanIncomplete = !!result.error || result.failedReads > 0 || result.hitUserCap;
    if (IS_CLOUD_GRAPH) {
      console.log(`☁️ Graph mailboxes: ${result.byUser.length}/${maxUsers} succeeded after trying ${attempted} directory users (unread failures ${result.failedReads}, read+unread)`);
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    result.scanIncomplete = true;
    return result;
  }
}

/**
 * Fetch emails FROM a specific sender across multiple mailboxes.
 * Also fetches emails TO the employee (from SENT folders).
 * Searches by: (1) all known email addresses, (2) sender display name ($search).
 * prioritizeUserEmails: CEO/admin email to search first (critical - their inbox has the most relevant emails).
 * receivedSince: optional ISO date string; only messages received on or after this date (UTC).
 */
export async function fetchEmailsFromSenderAcrossMailboxes(tenantId, clientId, clientSecret, senderEmailsOrSingle, senderDisplayName = null, maxUsers = 25, messagesPerMailbox = 50, prioritizeUserEmails = [], receivedSince = null) {
  const result = { byUser: [], error: null };
  const emails = Array.isArray(senderEmailsOrSingle)
    ? senderEmailsOrSingle
    : senderEmailsOrSingle ? [senderEmailsOrSingle] : [];
  const senderEmails = [...new Set(emails.map((e) => (e || '').trim().toLowerCase()).filter((e) => e && e.includes('@')))];
  const hasEmails = senderEmails.length > 0;
  const displayName = (senderDisplayName || '').trim();
  const hasName = displayName.length >= 2;

  if (!hasEmails && !hasName) return result;
  const dateFilterOnly = toGraphDateTimeFilter('receivedDateTime', receivedSince);
  const dateClause = dateFilterOnly ? ` and ${dateFilterOnly}` : '';

  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);

    const usersRes = await client.api('/users').select('id,displayName,mail,userPrincipalName').top(500).get();
    let users = (usersRes?.value || []).filter((u) => {
      const upn = (u.userPrincipalName || '').toLowerCase();
      return !upn.includes('#ext#');
    });

    // Prioritize CEO/admin mailbox first - their inbox has emails from the employee
    const prioSet = new Set((prioritizeUserEmails || []).map((e) => (e || '').toLowerCase()).filter(Boolean));
    if (prioSet.size > 0) {
      const priority = [];
      const rest = [];
      for (const u of users) {
        const key = (u.mail || u.userPrincipalName || '').toLowerCase();
        if (key && prioSet.has(key)) priority.push(u);
        else rest.push(u);
      }
      users = [...priority, ...rest];
    }

    const mapMsg = (m, folder) => ({
      user: null,
      userEmail: null,
      subject: m.subject,
      from: m.from?.emailAddress?.address,
      fromName: m.from?.emailAddress?.name,
      toRecipients: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean),
      ccRecipients: (m.ccRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean),
      toRecipientsNames: (m.toRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean),
      ccRecipientsNames: (m.ccRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean),
      received: m.receivedDateTime,
      isRead: m.isRead,
      preview: m.bodyPreview?.substring(0, 500),
      folder,
    });

    const seen = new Set();
    const addToResult = (user, messages) => {
      if (!messages?.length) return;
      const deduped = messages.filter((m) => {
        const key = `${m.from}|${m.subject}|${m.received}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (deduped.length === 0) return;
      const existing = result.byUser.find((u) => (u.userPrincipalName || u.user || '').toLowerCase() === (user.userPrincipalName || '').toLowerCase());
      if (existing) {
        existing.messages = [...(existing.messages || []), ...deduped].sort((a, b) => new Date(b.received || 0) - new Date(a.received || 0));
      } else {
        result.byUser.push({ user: user.displayName || user.mail, userPrincipalName: user.userPrincipalName, messages: deduped });
      }
    };

    const namePartsForFilter = hasName ? displayName.toLowerCase().split(/\s+/).filter((p) => p.length >= 2) : [];
    const userList = users.slice(0, maxUsers);
    for (let uIdx = 0; uIdx < userList.length; uIdx++) {
      const user = userList[uIdx];
      try {
        // INBOX: emails FROM the employee
        if (hasEmails) {
          for (const email of senderEmails) {
            const filter = `from/emailAddress/address eq '${email.replace(/'/g, "''")}'${dateClause}`;
            const inboxRes = await client.api(`/users/${user.id}/mailFolders/inbox/messages`).filter(filter).top(messagesPerMailbox).get();
            let messages = (inboxRes?.value || []).map((m) => ({ ...mapMsg(m, 'inbox'), user: user.displayName || user.mail || user.userPrincipalName, userEmail: user.mail || user.userPrincipalName }));
            if (receivedSince) {
              const since = new Date(receivedSince).getTime();
              messages = messages.filter((m) => new Date(m.received || 0).getTime() >= since);
            }
            addToResult(user, messages);
          }
        }
        if (hasName) {
          const searchTerms = [displayName];
          const firstName = displayName.split(/\s+/)[0];
          if (firstName && firstName.length >= 2 && displayName.includes(' ')) searchTerms.push(firstName);
          for (const term of searchTerms) {
            const searchStr = `"from:${term.replace(/"/g, '')}"`;
            let searchMessages = (await client.api(`/users/${user.id}/mailFolders/inbox/messages`).search(searchStr).top(messagesPerMailbox).get())?.value || [];
            if (receivedSince) {
              const since = new Date(receivedSince).getTime();
              searchMessages = searchMessages.filter((m) => new Date(m.receivedDateTime || 0).getTime() >= since);
            }
            const messages = searchMessages.map((m) => ({ ...mapMsg(m, 'inbox'), user: user.displayName || user.mail || user.userPrincipalName, userEmail: user.mail || user.userPrincipalName }));
            addToResult(user, messages);
          }
          // Fallback: employee may send from client/external address (e.g. manpreet@client.com). Match by display name (fromName) only - no domain filter.
          if (namePartsForFilter.length > 0) {
            try {
              const recentLimit = uIdx < 5 ? 250 : 120;
              const recentReq = client.api(`/users/${user.id}/mailFolders/inbox/messages`).top(recentLimit);
              if (dateFilterOnly) recentReq.filter(dateFilterOnly);
              const recentRes = await recentReq.get();
              const recent = (recentRes?.value || []).filter((m) => {
                const fromName = (m.from?.emailAddress?.name || '').toLowerCase();
                const fromAddr = (m.from?.emailAddress?.address || '').toLowerCase();
                const localPart = fromAddr.split('@')[0] || '';
                return namePartsForFilter.some((p) => fromName.includes(p) || localPart.includes(p));
              });
              if (recent.length > 0) {
                const since = receivedSince ? new Date(receivedSince).getTime() : 0;
                const filtered = recent.filter((m) => !since || new Date(m.receivedDateTime || 0).getTime() >= since);
                const messages = filtered.map((m) => ({ ...mapMsg(m, 'inbox'), user: user.displayName || user.mail || user.userPrincipalName, userEmail: user.mail || user.userPrincipalName }));
                addToResult(user, messages);
                if (filtered.length > 0 && typeof process !== 'undefined' && process.env?.NODE_ENV !== 'test') {
                  const ex = filtered[0]?.from?.emailAddress;
                  const addr = (ex?.address || '').toString();
                  const name = (ex?.name || '').toString();
                  console.log(`📌 From-name fallback (client/external): ${filtered.length} msgs in ${user.displayName || user.mail} | sample from: "${name}" <${addr}>`);
                }
              }
            } catch (_) { /* skip fallback on error */ }
          }
        }
        // SENT: emails TO the employee (e.g. CEO's emails to Rahul)
        if (hasEmails) {
          for (const email of senderEmails) {
            const filter = `toRecipients/any(r: r/emailAddress/address eq '${email.replace(/'/g, "''")}')${dateClause}`;
            const sentRes = await client.api(`/users/${user.id}/mailFolders/sentitems/messages`).filter(filter).top(messagesPerMailbox).get();
            let messages = (sentRes?.value || []).map((m) => ({ ...mapMsg(m, 'sent'), user: user.displayName || user.mail || user.userPrincipalName, userEmail: user.mail || user.userPrincipalName }));
            if (receivedSince) {
              const since = new Date(receivedSince).getTime();
              messages = messages.filter((m) => new Date(m.received || 0).getTime() >= since);
            }
            addToResult(user, messages);
          }
        }
        if (hasName) {
          const toSearchTerms = [displayName];
          const toFirstName = displayName.split(/\s+/)[0];
          if (toFirstName && toFirstName.length >= 2 && displayName.includes(' ')) toSearchTerms.push(toFirstName);
          for (const term of toSearchTerms) {
            const searchStr = `"to:${term.replace(/"/g, '')}"`;
            let sentSearchMessages = (await client.api(`/users/${user.id}/mailFolders/sentitems/messages`).search(searchStr).top(messagesPerMailbox).get())?.value || [];
            if (receivedSince) {
              const since = new Date(receivedSince).getTime();
              sentSearchMessages = sentSearchMessages.filter((m) => new Date(m.receivedDateTime || 0).getTime() >= since);
            }
            const messages = sentSearchMessages.map((m) => ({ ...mapMsg(m, 'sent'), user: user.displayName || user.mail || user.userPrincipalName, userEmail: user.mail || user.userPrincipalName }));
            addToResult(user, messages);
          }
        }
      } catch (_) { /* User may not have mailbox or search not supported */ }
    }
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    return result;
  }
}

/**
 * Fetch mail for a SPECIFIC employee by name (e.g. "Paul Suresh", "Mohammed Abdul Ghani")
 * Used when CEO asks: "review Paul Suresh's emails and summarize items where I'm not copied"
 * Returns same byUser format with more messages per user (default 25)
 * options: { receivedSince } - optional ISO date string; only messages received on or after this date (UTC)
 */
export async function fetchMailForSpecificUser(tenantId, clientId, clientSecret, employeeName, messagesPerUser = 25, options = {}) {
  const result = { byUser: [], error: null };
  if (!employeeName || typeof employeeName !== 'string') return result;
  const searchName = employeeName.trim().toLowerCase();
  if (!searchName) return result;
  const receivedSince = options?.receivedSince || null;

  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    const usersRes = await client.api('/users').select('id,displayName,mail,userPrincipalName').top(500).get();
    const users = (usersRes?.value || []).filter((u) => {
      const upn = (u.userPrincipalName || '').toLowerCase();
      return !upn.includes('#ext#'); // Exclude guest accounts
    });

    // Build name parts and email prefixes: "Paul Suresh" -> ps@, paul@, suresh, etc.
    const nameParts = searchName.split(/\s+/).filter(Boolean);
    const emailPrefixes = [];
    if (nameParts.length >= 2) {
      emailPrefixes.push(nameParts[0], nameParts[1]); // paul, suresh
      emailPrefixes.push(nameParts[0][0] + nameParts[1]); // psuresh
      emailPrefixes.push(nameParts[0][0] + nameParts[1][0]); // ps
    } else {
      emailPrefixes.push(searchName);
    }

    // Common spelling variants so "Shurti" still matches "Shruti"
    const spellingVariants = { shurti: 'shruti', shruti: 'shurti' };
    const namesToTry = [searchName];
    if (nameParts.length >= 1 && spellingVariants[nameParts[0]]) {
      const alt = nameParts.slice();
      alt[0] = spellingVariants[nameParts[0]];
      namesToTry.push(alt.join(' '));
    }

    function userMatches(sn, parts, prefixes) {
      const p = (sn || '').split(/\s+/).filter(Boolean);
      const prefs = p.length >= 2 ? [p[0], p[1], p[0][0] + p[1], p[0][0] + p[1][0]] : [sn];
      return (u) => {
        const dn = (u.displayName || '').toLowerCase();
        const mail = (u.mail || '').toLowerCase();
        const upn = (u.userPrincipalName || '').toLowerCase();
        const localPart = (mail || upn).split('@')[0] || '';
        if (dn === sn || dn.startsWith(sn + ' ')) return true;
        if (dn.includes(sn)) return true;
        if (p.length >= 2 && p.every((part) => dn.includes(part))) return true;
        // "Manpreet Kaur" matches "Manpreet K." or "Manpreet K" (last name as initial)
        if (p.length >= 2 && dn.startsWith(p[0] + ' ') && (dn.includes(p[1]) || dn.includes(p[1][0] + '.') || dn.endsWith(' ' + p[1][0]))) return true;
        // "LastName, FirstName" (e.g. "Kaur, Manpreet")
        if (p.length >= 2 && dn.includes(',') && p.every((part) => dn.includes(part))) return true;
        if (prefs.some((pf) => localPart.startsWith(pf) || localPart === pf || localPart.startsWith(pf + '.'))) return true;
        return false;
      };
    }

    // Find user - try primary name then spelling variants (handles "Shurti" -> "Shruti")
    let match = null;
    for (const tryName of namesToTry) {
      const tryParts = tryName.split(/\s+/).filter(Boolean);
      const tryPrefixes = tryParts.length >= 2 ? [tryParts[0], tryParts[1], tryParts[0][0] + tryParts[1], tryParts[0][0] + tryParts[1][0]] : [tryName];
      match = users.find(userMatches(tryName, tryParts, tryPrefixes));
      if (match) break;
    }

    if (!match) {
      result.error = `No employee found matching "${employeeName}"`;
      return result;
    }

    // Fetch alternate emails (otherMails, proxyAddresses) so we can search across ALL of employee's addresses
    const allEmails = new Set();
    [match.mail, match.userPrincipalName].filter(Boolean).forEach((e) => allEmails.add((e || '').trim().toLowerCase()));
    try {
      const fullUser = await client.api(`/users/${match.id}`).select('mail,userPrincipalName,otherMails,proxyAddresses').get();
      [fullUser.mail, fullUser.userPrincipalName].filter(Boolean).forEach((e) => allEmails.add((e || '').trim().toLowerCase()));
      (fullUser.otherMails || []).forEach((e) => allEmails.add((e || '').trim().toLowerCase()));
      (fullUser.proxyAddresses || []).forEach((addr) => {
        const m = (addr || '').match(/^(?:smtp|SMTP):(.+)$/i);
        if (m) allEmails.add(m[1].trim().toLowerCase());
      });
    } catch (_) { /* otherMails/proxyAddresses may require extra permissions */ }

    result._matchedUser = {
      userPrincipalName: match.userPrincipalName,
      displayName: match.displayName,
      allEmails: [...allEmails].filter((e) => e && e.includes('@')),
    };

    try {
      const perUser = Math.min(500, messagesPerUser);
      const dateFilter = toGraphDateTimeFilter('receivedDateTime', receivedSince);
      const inboxReq = client.api(`/users/${match.id}/mailFolders/inbox/messages`).top(perUser);
      const sentReq = client.api(`/users/${match.id}/mailFolders/sentitems/messages`).top(perUser);
      if (dateFilter) {
        inboxReq.filter(dateFilter);
        sentReq.filter(dateFilter);
      }
      const [inboxRes, sentRes] = await Promise.all([inboxReq.get(), sentReq.get()]);
      const mapMsg = (m, folder) => ({
        user: match.displayName || match.mail || match.userPrincipalName,
        userEmail: match.mail || match.userPrincipalName,
        subject: m.subject,
        from: m.from?.emailAddress?.address,
        fromName: m.from?.emailAddress?.name,
        toRecipients: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean),
        ccRecipients: (m.ccRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean),
        toRecipientsNames: (m.toRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean),
        ccRecipientsNames: (m.ccRecipients || []).map((r) => r.emailAddress?.name).filter(Boolean),
        received: m.receivedDateTime,
        isRead: m.isRead,
        preview: m.bodyPreview?.substring(0, 300),
        folder,
      });
      const inboxMsgs = (inboxRes?.value || []).map((m) => mapMsg(m, 'inbox'));
      const sentMsgs = (sentRes?.value || []).map((m) => mapMsg(m, 'sent'));
      const messages = [...inboxMsgs, ...sentMsgs].sort((a, b) => new Date(b.received || 0) - new Date(a.received || 0));
      result.byUser.push({ user: match.displayName || match.mail, userPrincipalName: match.userPrincipalName, messages });
    } catch (_) {
      result.error = `Could not read mailbox for ${match.displayName || match.mail}`;
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Fetch Calendar data: optional past lookback, today's events, upcoming (next 7 days)
 * opts.lookbackDays: include past N days (for weekly review); default 0 (today onward)
 */
export async function fetchCalendarData(tenantId, clientId, clientSecret, userPrincipalName = null, opts = {}) {
  const result = {
    todayEvents: [],
    upcoming: [],
    pastEvents: [],
    error: null,
    sourceUser: userPrincipalName || opts.sourceUser || null,
  };
  const maxEvents = Math.min(80, Math.max(10, parseInt(opts.maxEvents, 10) || 25));
  const lookbackDays = Math.max(0, Math.min(30, parseInt(opts.lookbackDays, 10) || 0));
  const sourceUser = opts.sourceUser || userPrincipalName || null;
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    if (!userPrincipalName) {
      result.error = 'Calendar user (userPrincipalName) is required for application (client credentials) flow.';
      return result;
    }
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const start = new Date(todayStart);
    if (lookbackDays > 0) start.setDate(start.getDate() - lookbackDays);
    const end = new Date(now);
    end.setDate(end.getDate() + 7);

    // calendarView is more reliable than $filter on events for range queries
    const eventsRes = await client
      .api(`${userPath}/calendar/calendarView`)
      .query({ startDateTime: start.toISOString(), endDateTime: end.toISOString() })
      .top(maxEvents)
      .get();
    const events = eventsRes?.value || [];

    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);
    const formatEvent = (e) => ({
      id: e.id || null,
      subject: e.subject,
      start: e.start?.dateTime || e.start?.date,
      end: e.end?.dateTime || e.end?.date,
      location: e.location?.displayName,
      organizer: e.organizer?.emailAddress?.name || e.organizer?.emailAddress?.address || null,
      attendees: (e.attendees || []).map((a) => a.emailAddress?.name || a.emailAddress?.address).filter(Boolean),
      bodyPreview: (e.bodyPreview && String(e.bodyPreview).trim()) ? String(e.bodyPreview).trim().slice(0, 200) : null,
      sourceUser,
      sourceUsers: sourceUser ? [sourceUser] : [],
    });
    result.pastEvents = events.filter((e) => {
      const startDt = new Date(e.start?.dateTime || e.start?.date);
      return startDt < todayStart;
    }).map(formatEvent);
    result.todayEvents = events.filter((e) => {
      const startDt = new Date(e.start?.dateTime || e.start?.date);
      return startDt >= todayStart && startDt <= todayEnd;
    }).map(formatEvent);

    result.upcoming = events
      .filter((e) => {
        const startDt = new Date(e.start?.dateTime || e.start?.date);
        return startDt > todayEnd;
      })
      .slice(0, 20)
      .map(formatEvent);
    // Backward-compatible: if nothing classified as upcoming, keep a short forward window sample
    if (!result.upcoming.length) {
      result.upcoming = events.filter((e) => {
        const startDt = new Date(e.start?.dateTime || e.start?.date);
        return startDt >= todayStart;
      }).slice(0, 20).map(formatEvent);
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/** Strip HTML calendar/email bodies to readable plain text for meeting prep. */
function graphBodyToPlain(body) {
  if (!body) return '';
  const content = typeof body === 'string' ? body : (body.content || '');
  const contentType = typeof body === 'object' ? (body.contentType || '') : '';
  let text = String(content || '');
  if (/html/i.test(contentType) || /<[a-z][\s\S]*>/i.test(text)) {
    text = text
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/gi, '"');
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Map Outlook Windows timezone names (Prefer: outlook.timezone) to IANA. */
export function outlookWindowsTzToIana(windowsTz) {
  const raw = String(windowsTz || '').trim();
  const map = {
    'Eastern Standard Time': 'America/New_York',
    'Central Standard Time': 'America/Chicago',
    'Mountain Standard Time': 'America/Denver',
    'Pacific Standard Time': 'America/Los_Angeles',
    'UTC': 'UTC',
    'GMT Standard Time': 'Europe/London',
  };
  if (map[raw]) return map[raw];
  if (/America\/|Europe\/|Asia\/|UTC/i.test(raw)) return raw;
  return 'America/New_York';
}

/**
 * Convert a Graph calendar dateTime to UTC ms.
 * When Prefer: outlook.timezone is set, Graph returns wall-clock strings WITHOUT Z/offset.
 * Parsing those with `new Date(naive)` on a UTC host (Render) treats them as UTC and breaks
 * the 15-minute meeting-prep window.
 */
export function parseGraphDateTimeToUtcMs(dateTimeStr, outlookTimezone = 'Eastern Standard Time') {
  if (!dateTimeStr) return NaN;
  const raw = String(dateTimeStr).trim();
  if (!raw) return NaN;
  if (/Z$/i.test(raw) || /[+-]\d{2}:\d{2}$/.test(raw)) {
    const t = new Date(raw).getTime();
    return Number.isFinite(t) ? t : NaN;
  }
  const cleaned = raw.replace(/\.\d+$/, '');
  const m = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) {
    const t = new Date(raw).getTime();
    return Number.isFinite(t) ? t : NaN;
  }
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  const hh = +m[4];
  const mm = +m[5];
  const ss = +(m[6] || 0);
  const timeZone = outlookWindowsTzToIana(outlookTimezone);
  // Iteratively find the UTC instant whose wall time in `timeZone` equals the Graph wall clock.
  let guess = Date.UTC(y, mo - 1, d, hh, mm, ss);
  for (let i = 0; i < 4; i++) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(guess));
    const get = (type) => parts.find((p) => p.type === type)?.value;
    let hour = parseInt(get('hour'), 10);
    if (!Number.isFinite(hour) || hour === 24) hour = 0;
    const asWallUtc = Date.UTC(
      parseInt(get('year'), 10),
      parseInt(get('month'), 10) - 1,
      parseInt(get('day'), 10),
      hour,
      parseInt(get('minute'), 10),
      parseInt(get('second'), 10) || 0
    );
    const wanted = Date.UTC(y, mo - 1, d, hh, mm, ss);
    const delta = wanted - asWallUtc;
    if (delta === 0) break;
    guess += delta;
  }
  return guess;
}

const REMINDER_OFF_PATCH = { isReminderOn: false, reminderMinutesBeforeStart: 0 };

/**
 * Turn off Outlook/Teams popup + email reminders for one event (and its series master when recurring).
 * Requires Calendars.ReadWrite (fails soft if app only has Calendars.Read).
 */
export async function disableCalendarEventReminder(tenantId, clientId, clientSecret, userPrincipalName, eventId, opts = {}) {
  if (!eventId || !userPrincipalName) return { ok: false, error: 'missing eventId or user' };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) return { ok: false, error: 'no token' };
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    await client.api(`${userPath}/events/${encodeURIComponent(eventId)}`).patch(REMINDER_OFF_PATCH);
    // Recurring huddles regenerate reminders from the series master — clear that too.
    const seriesMasterId = opts.seriesMasterId || null;
    if (seriesMasterId && seriesMasterId !== eventId) {
      try {
        await client.api(`${userPath}/events/${encodeURIComponent(seriesMasterId)}`).patch(REMINDER_OFF_PATCH);
      } catch (seriesErr) {
        console.warn('disableCalendarEventReminder series master failed:', seriesErr?.message || seriesErr);
      }
    }
    return { ok: true };
  } catch (err) {
    const msg = err?.message || String(err);
    console.warn('disableCalendarEventReminder failed:', msg);
    return { ok: false, error: msg };
  }
}

/**
 * Zero the user's default calendar reminder so NEW meetings don't keep emailing/buzzing.
 * Requires Calendars.ReadWrite.
 */
export async function disableUserCalendarDefaultReminder(tenantId, clientId, clientSecret, userPrincipalName) {
  if (!userPrincipalName) return { ok: false, error: 'missing user' };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) return { ok: false, error: 'no token' };
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    // Default calendar: new events inherit reminderMinutesBeforeStart.
    await client.api(`${userPath}/calendar`).patch({ reminderMinutesBeforeStart: 0 });
    return { ok: true };
  } catch (err) {
    const msg = err?.message || String(err);
    console.warn('disableUserCalendarDefaultReminder failed:', msg);
    return { ok: false, error: msg };
  }
}

/**
 * Fetch series-master events (recurring meetings) so we can clear reminders at the source.
 */
export async function fetchSeriesMasterEvents(tenantId, clientId, clientSecret, userPrincipalName, { maxEvents = 50, outlookTimezone = 'Eastern Standard Time' } = {}) {
  const result = { events: [], error: null };
  if (!userPrincipalName) {
    result.error = 'userPrincipalName required';
    return result;
  }
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const preferParts = ['outlook.body-content-type="text"'];
    if (outlookTimezone) preferParts.unshift(`outlook.timezone="${outlookTimezone}"`);
    const res = await client
      .api(`${userPath}/events`)
      .filter("type eq 'seriesMaster'")
      .select('id,subject,type,seriesMasterId,isReminderOn,reminderMinutesBeforeStart,start,end')
      .top(Math.min(maxEvents, 100))
      .header('Prefer', preferParts.join(', '))
      .get();
    result.events = (res?.value || []).map((e) => ({
      id: e.id || null,
      subject: e.subject || '(No subject)',
      type: e.type || 'seriesMaster',
      seriesMasterId: e.seriesMasterId || e.id || null,
      isReminderOn: e.isReminderOn === true,
      reminderMinutesBeforeStart: e.reminderMinutesBeforeStart ?? null,
      start: e.start?.dateTime || e.start?.date,
      end: e.end?.dateTime || e.end?.date,
    }));
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    return result;
  }
}

/** Map a raw Graph calendar event into the meeting-prep shape. */
function mapGraphCalendarEvent(e) {
  const bodyText = graphBodyToPlain(e.body);
  const preview = (e.bodyPreview && String(e.bodyPreview).trim())
    ? String(e.bodyPreview).trim()
    : (bodyText ? bodyText.slice(0, 400) : null);
  const org = e.organizer?.emailAddress || {};
  return {
    id: e.id || null,
    subject: e.subject || '(No subject)',
    start: e.start?.dateTime || e.start?.date,
    end: e.end?.dateTime || e.end?.date,
    location: e.location?.displayName || null,
    organizer: {
      name: org.name || null,
      address: org.address || null,
    },
    attendees: (e.attendees || []).map((a) => ({
      name: a.emailAddress?.name || null,
      address: a.emailAddress?.address || null,
      type: a.type || null, // required | optional | resource
      response: a.status?.response || null,
    })).filter((a) => a.name || a.address),
    bodyPreview: preview,
    bodyText: bodyText ? bodyText.slice(0, 4000) : null,
    isOnlineMeeting: !!e.isOnlineMeeting,
    joinUrl: e.onlineMeeting?.joinUrl || e.onlineMeetingUrl || null,
    categories: Array.isArray(e.categories) ? e.categories : [],
    importance: e.importance || null,
    webLink: e.webLink || null,
    isAllDay: !!e.isAllDay,
    type: e.type || null, // singleInstance | occurrence | exception | seriesMaster
    seriesMasterId: e.seriesMasterId || null,
    isReminderOn: e.isReminderOn !== false,
    reminderMinutesBeforeStart: e.reminderMinutesBeforeStart ?? null,
  };
}

const CALENDAR_EVENT_SELECT = 'id,subject,start,end,location,organizer,attendees,bodyPreview,body,isOnlineMeeting,onlineMeeting,onlineMeetingUrl,categories,importance,webLink,isAllDay,type,seriesMasterId,isReminderOn,reminderMinutesBeforeStart';

/**
 * Fetch a single calendar event by id (full body + attendees). Used when calendarView returns a thin event.
 */
export async function fetchCalendarEventById(tenantId, clientId, clientSecret, userPrincipalName, eventId, { outlookTimezone = 'Eastern Standard Time' } = {}) {
  if (!eventId || !userPrincipalName) return null;
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) return null;
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const preferParts = ['outlook.body-content-type="text"'];
    if (outlookTimezone) preferParts.unshift(`outlook.timezone="${outlookTimezone}"`);
    const request = client
      .api(`${userPath}/events/${encodeURIComponent(eventId)}`)
      .select(CALENDAR_EVENT_SELECT)
      .header('Prefer', preferParts.join(', '));
    const raw = await request.get();
    return raw ? mapGraphCalendarEvent(raw) : null;
  } catch (err) {
    console.warn('fetchCalendarEventById failed:', err?.message || err);
    return null;
  }
}

/**
 * Fetch upcoming calendar events (meetings) in a time range. Uses calendarView for reliable range queries.
 * Includes organizer, location, full body text, online join URL, and typed attendees for meeting prep.
 * @param {number} [nextHours=24] - window in hours from now
 * @param {number} [maxEvents=50] - max events to return
 * @param {string} [outlookTimezone] - e.g. "Eastern Standard Time" so response start/end are in that timezone
 * @returns {Promise<{ events: Array<{ id, subject, start, end, attendees, bodyPreview, bodyText, organizer, location, joinUrl }>, error?: string }>}
 */
export async function fetchUpcomingCalendarEvents(tenantId, clientId, clientSecret, userPrincipalName = null, { nextHours = 24, maxEvents = 50, outlookTimezone = 'Eastern Standard Time' } = {}) {
  const result = { events: [], error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);
    if (!userPrincipalName) {
      result.error = 'Calendar user (userPrincipalName) is required for application (client credentials) flow. Set it in Config → Companies → Teams or Calendar channel, or set Contact email in General.';
      return result;
    }
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;

    const now = new Date();
    const end = new Date(now.getTime() + nextHours * 60 * 60 * 1000);
    const startIso = now.toISOString();
    const endIso = end.toISOString();

    // Explicit $select so body/organizer/onlineMeeting are present (default views often omit body).
    // Prefer text body so invite agendas are readable without HTML stripping gaps.
    const preferParts = ['outlook.body-content-type="text"'];
    if (outlookTimezone) preferParts.unshift(`outlook.timezone="${outlookTimezone}"`);
    const request = client
      .api(`${userPath}/calendar/calendarView`)
      .query({ startDateTime: startIso, endDateTime: endIso })
      .select(CALENDAR_EVENT_SELECT)
      .top(Math.min(maxEvents, 100))
      .header('Prefer', preferParts.join(', '));
    const eventsRes = await request.get();
    const raw = eventsRes?.value || [];

    let mapped = raw.map(mapGraphCalendarEvent);

    // calendarView sometimes returns empty attendees/body for series instances — refill from /events/{id}.
    const thin = mapped.filter((ev) => ev.id && (!(ev.attendees || []).length || !(ev.bodyText || ev.bodyPreview)));
    if (thin.length > 0) {
      const refreshed = await Promise.all(
        thin.slice(0, 8).map((ev) =>
          fetchCalendarEventById(tenantId, clientId, clientSecret, userPrincipalName, ev.id, { outlookTimezone })
        )
      );
      const byId = new Map(refreshed.filter(Boolean).map((ev) => [ev.id, ev]));
      mapped = mapped.map((ev) => {
        const full = ev.id ? byId.get(ev.id) : null;
        if (!full) return ev;
        return {
          ...ev,
          attendees: (ev.attendees && ev.attendees.length) ? ev.attendees : full.attendees,
          bodyText: ev.bodyText || full.bodyText,
          bodyPreview: ev.bodyPreview || full.bodyPreview,
          organizer: (ev.organizer?.name || ev.organizer?.address) ? ev.organizer : full.organizer,
          location: ev.location || full.location,
          joinUrl: ev.joinUrl || full.joinUrl,
          isOnlineMeeting: ev.isOnlineMeeting || full.isOnlineMeeting,
        };
      });
    }

    result.events = mapped.sort(
      (a, b) => parseGraphDateTimeToUtcMs(a.start, outlookTimezone) - parseGraphDateTimeToUtcMs(b.start, outlookTimezone)
    );
    // Stash the timezone used so callers can convert wall times correctly.
    result.outlookTimezone = outlookTimezone;

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Fetch calendar events that ended in the last N hours and have a Teams join URL (for transcript fetch).
 * Requires OnlineMeetingTranscript.Read.All for transcript APIs; calendarView uses existing Calendar.Read.
 * Includes organizer + attendees (with response status) so minutes can filter accepted meetings.
 * @param {number} [hoursAgo=4] - look back window
 * @param {boolean} [acceptedOnly=true] - only meetings the calendar owner organized or accepted/tentative
 * @returns {Promise<{ events: Array<{ id, subject, start, end, joinWebUrl, organizer, attendees, responseStatus }>, error?: string }>}
 */
export async function fetchPastCalendarEventsWithOnlineMeeting(tenantId, clientId, clientSecret, userPrincipalName, { hoursAgo = 4, acceptedOnly = true } = {}) {
  const result = { events: [], error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    if (!userPrincipalName) {
      result.error = 'userPrincipalName is required';
      return result;
    }
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const now = new Date();
    const start = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000);
    const ceo = String(userPrincipalName || '').toLowerCase();
    const request = client
      .api(`${userPath}/calendar/calendarView`)
      .query({ startDateTime: start.toISOString(), endDateTime: now.toISOString() })
      .select('id,subject,start,end,organizer,attendees,isOnlineMeeting,onlineMeeting,onlineMeetingUrl,bodyPreview,responseStatus')
      .top(50);
    const eventsRes = await request.get();
    const raw = eventsRes?.value || [];
    const nowMs = now.getTime();
    for (const e of raw) {
      const endStr = e.end?.dateTime || e.end?.date;
      if (!endStr || new Date(endStr).getTime() > nowMs) continue;
      const joinUrl = e.onlineMeeting?.joinUrl || e.onlineMeetingUrl;
      if (!joinUrl || typeof joinUrl !== 'string') continue;

      const org = e.organizer?.emailAddress || {};
      const attendees = (e.attendees || []).map((a) => ({
        name: a.emailAddress?.name || null,
        address: a.emailAddress?.address || null,
        type: a.type || null,
        response: a.status?.response || null,
      })).filter((a) => a.name || a.address);

      const selfResponse = String(e.responseStatus?.response || '').toLowerCase();
      const orgAddr = String(org.address || '').toLowerCase();
      const selfAttendee = attendees.find((a) => String(a.address || '').toLowerCase() === ceo);
      const selfAttendeeResponse = String(selfAttendee?.response || '').toLowerCase();
      const isOrganizer = orgAddr === ceo || selfResponse === 'organizer' || selfAttendeeResponse === 'organizer';
      const accepted =
        isOrganizer ||
        ['accepted', 'tentativelyaccepted'].includes(selfResponse) ||
        ['accepted', 'tentativelyaccepted'].includes(selfAttendeeResponse);

      if (acceptedOnly && !accepted) continue;

      result.events.push({
        id: e.id,
        subject: e.subject || '(No subject)',
        start: e.start?.dateTime || e.start?.date,
        end: endStr,
        joinWebUrl: joinUrl.trim(),
        organizer: { name: org.name || null, address: org.address || null },
        attendees,
        responseStatus: e.responseStatus?.response || selfAttendeeResponse || (isOrganizer ? 'organizer' : null),
        bodyPreview: e.bodyPreview ? String(e.bodyPreview).trim().slice(0, 500) : null,
        accepted: !!accepted,
      });
    }
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Resolve onlineMeetingId from join URL. Requires OnlineMeetingTranscript.Read.All / application access policy.
 */
export async function getOnlineMeetingIdByJoinWebUrl(tenantId, clientId, clientSecret, userPrincipalName, joinWebUrl) {
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const escaped = String(joinWebUrl).replace(/'/g, "''");
    const res = await client
      .api(`${userPath}/onlineMeetings`)
      .filter(`joinWebUrl eq '${escaped}'`)
      .top(1)
      .get();
    const value = res?.value?.[0];
    return value?.id || null;
  } catch (err) {
    return null;
  }
}

/**
 * List call transcripts for an online meeting. Requires OnlineMeetingTranscript.Read.All.
 */
export async function listMeetingTranscripts(tenantId, clientId, clientSecret, userPrincipalName, onlineMeetingId) {
  const result = { transcripts: [], error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const res = await client
      .api(`${userPath}/onlineMeetings/${encodeURIComponent(onlineMeetingId)}/transcripts`)
      .get();
    result.transcripts = (res?.value || []).map((t) => ({ id: t.id, createdDateTime: t.createdDateTime, endDateTime: t.endDateTime }));
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    return result;
  }
}

/**
 * Get transcript content (VTT text). Requires OnlineMeetingTranscript.Read.All.
 */
export async function getTranscriptContent(tenantId, clientId, clientSecret, userPrincipalName, onlineMeetingId, transcriptId) {
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const url = `${userPath}/onlineMeetings/${encodeURIComponent(onlineMeetingId)}/transcripts/${encodeURIComponent(transcriptId)}/content`;
    const stream = await client.api(url).getStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const buf = Buffer.concat(chunks);
    return buf.toString('utf8');
  } catch (err) {
    return null;
  }
}

/**
 * Fetch SharePoint sites / recent files
 */
export async function fetchSharePointData(tenantId, clientId, clientSecret, sharePointUrl = null) {
  const result = { sites: [], recentFiles: [], error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);

    // Get root site
    const siteRes = await client.api('/sites/root').get();
    result.sites.push({ name: siteRes?.displayName || 'Root', url: siteRes?.webUrl });

    // Get recent files (drive items) - use root if no user
    try {
      const drivePath = sharePointUrl ? '/sites/root/drive' : '/sites/root/drive';
      const driveRes = await client.api(`${drivePath}/recent`).get();
      const items = driveRes?.value || [];
      result.recentFiles = items.slice(0, 10).map((i) => ({
        name: i.name,
        lastModified: i.lastModifiedDateTime,
        webUrl: i.webUrl,
      }));
    } catch (_) {
      // Drive may not be available
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Get tenant monitoring scope counts for Config Dashboard - total users (emails) and Teams channels.
 * Used to cross-check with network admin's M365 counts.
 * userPrincipalName: required for Teams (gets teams/channels this user can access)
 */
export async function getTenantMonitoringCounts(tenantId, clientId, clientSecret, userPrincipalName, maxUsersFromConfig = 100) {
  const result = { userCount: 0, monitoredUserCount: 0, teamsCount: 0, channelsCount: 0, error: null };
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');

    const client = createGraphClient(token);

    // Total users in tenant (exclude guests)
    const usersRes = await client.api('/users').select('id,userPrincipalName').top(999).get();
    const users = usersRes?.value || [];
    const userCount = users.filter((u) => !(u.userPrincipalName || '').toLowerCase().includes('#ext#')).length;
    result.userCount = userCount;
    result._hasMoreUsers = users.length >= 999;
    result.monitoredUserCount = Math.min(userCount, maxUsersFromConfig);

    // Teams and channels (from configured user's perspective)
    if (userPrincipalName) {
      try {
        const teamsRes = await client.api(`/users/${encodeURIComponent(userPrincipalName)}/joinedTeams`).get();
        const teams = teamsRes?.value || [];
        result.teamsCount = teams.length;
        let channelsTotal = 0;
        for (const team of teams.slice(0, 50)) {
          try {
            const chRes = await client.api(`/teams/${team.id}/channels`).get();
            channelsTotal += (chRes?.value || []).length;
          } catch (_) {}
        }
        result.channelsCount = channelsTotal;
      } catch (_) {
        result.teamsCount = 0;
        result.channelsCount = 0;
      }
    }

    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (normalized.errorHint) result.errorHint = normalized.errorHint;
    return result;
  }
}

/**
 * Junk From-you mail we delete without touching Outlook calendar pop-ups:
 * 1) Thin calendar Reminder one-liners (Power Automate / mobile)
 *    Subject: "Reminder: … at 11:00 AM ET"
 * 2) Duplicate morning/evening briefs sent as you→you by an external Graph agent
 *    Subject: "Morning brief — Thu Dec 10" / "Evening summary — …"
 *    Body:    "MORNING BRIEF … BOTTOM LINE / ACT TODAY …"
 * Chanakya SendGrid digests ("☀️ Briefing (Morning)", "Strategic AI Advisor Briefing") are kept.
 */
const THIN_SELF_REMINDER_SUBJECT_RE =
  /^Reminder:\s+.+\bat\s+\d{1,2}:\d{2}\s*(AM|PM)(\s*(ET|EST|EDT))?\s*\.?$/i;
const THIN_SELF_REMINDER_BODY_RE =
  /Reminder:\s+.+\s+(starts\s+)?at\s+\d{1,2}:\d{2}\s*(AM|PM)(\s*(ET|EST|EDT))?/i;
const SELF_DUPLICATE_BRIEF_SUBJECT_RE =
  /^(Morning\s+brief|Evening\s+summary)\s*[—\-–:]\s*.+/i;
const SELF_DUPLICATE_BRIEF_BODY_RE =
  /\b(MORNING\s+BRIEF|EVENING\s+SUMMARY)\b[\s\S]{0,400}\bBOTTOM\s+LINE\b/i;
const THIN_SELF_REMINDER_KEEP_RE =
  /Chanakya|Strategic AI Advisor Briefing|☀️\s*Briefing|What you should ask|Prepare\s*\/\s*bring|\bParticipants\b|\bAttendees:\b|Henry reminder|call reminder \(no call\)/i;
const THIN_SELF_REMINDER_INBOX_RULE_NAME = 'Strategic Advisor — delete thin Reminder emails';
const SELF_DUPLICATE_BRIEF_INBOX_RULE_NAME = 'Strategic Advisor — delete From-you Morning/Evening briefs';

function normalizeEmailAddr(addr) {
  return String(addr || '').trim().toLowerCase();
}

function selfAddressSet(userPrincipalName, extraAddresses = []) {
  const set = new Set();
  for (const a of [userPrincipalName, ...(extraAddresses || [])]) {
    const n = normalizeEmailAddr(a);
    if (n) set.add(n);
  }
  return set;
}

function isFromSelf(msg, selfAddresses) {
  const fromAddr = normalizeEmailAddr(msg?.from?.emailAddress?.address || msg?.fromAddress || msg?.from);
  return !!(fromAddr && selfAddresses.has(fromAddr));
}

export function isThinSelfReminderEmail(msg, selfAddresses) {
  const subject = String(msg?.subject || '').trim();
  if (!THIN_SELF_REMINDER_SUBJECT_RE.test(subject)) return false;
  if (!isFromSelf(msg, selfAddresses)) return false;
  const preview = String(msg?.bodyPreview || '').trim();
  const bodyText = String(msg?.bodyText || graphBodyToPlain(msg?.body) || preview).trim();
  const combined = `${subject}\n${bodyText}`;
  if (THIN_SELF_REMINDER_KEEP_RE.test(combined)) return false;
  const lines = bodyText.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const thin =
    bodyText.length < 280 ||
    lines.length <= 3 ||
    THIN_SELF_REMINDER_BODY_RE.test(bodyText) ||
    THIN_SELF_REMINDER_SUBJECT_RE.test(bodyText);
  return thin;
}

/** From-you Morning brief / Evening summary (BOTTOM LINE) — not Chanakya SendGrid digests. */
export function isSelfDuplicateBriefEmail(msg, selfAddresses) {
  const subject = String(msg?.subject || '').trim();
  if (!SELF_DUPLICATE_BRIEF_SUBJECT_RE.test(subject)) return false;
  if (!isFromSelf(msg, selfAddresses)) return false;
  const preview = String(msg?.bodyPreview || '').trim();
  const bodyText = String(msg?.bodyText || graphBodyToPlain(msg?.body) || preview).trim();
  const combined = `${subject}\n${bodyText}`;
  // Keep real Chanakya digests if somehow From-you (SendGrid branded).
  if (/Strategic AI Advisor Briefing|☀️\s*Briefing|Chanakya —/i.test(combined)) return false;
  // Require the external agent's section markers so we don't delete unrelated "Morning brief" mail.
  if (SELF_DUPLICATE_BRIEF_BODY_RE.test(combined)) return true;
  if (/\bBOTTOM\s+LINE\b/i.test(combined) && /\bACT\s+TODAY\b/i.test(combined)) return true;
  // Subject-only match with short/medium preview that already looks like the brief header.
  if (/^(MORNING\s+BRIEF|EVENING\s+SUMMARY)\b/i.test(bodyText || preview)) return true;
  return false;
}

export function isJunkSelfMail(msg, selfAddresses) {
  return isThinSelfReminderEmail(msg, selfAddresses) || isSelfDuplicateBriefEmail(msg, selfAddresses);
}

async function listFolderMessagesBySearchOrFilter(client, userPath, folder, { search, filterStartsWith, top = 40 }) {
  try {
    const prefer = 'outlook.body-content-type="text"';
    const res = await client
      .api(`${userPath}/mailFolders/${folder}/messages`)
      .search(search)
      .select('id,subject,bodyPreview,body,from,toRecipients,receivedDateTime,sentDateTime,isRead,internetMessageId')
      .top(Math.min(Math.max(top, 1), 50))
      .header('Prefer', prefer)
      .get();
    return res?.value || [];
  } catch (searchErr) {
    if (!filterStartsWith) {
      console.warn(
        `listFolderMessagesBySearchOrFilter(${folder}, ${search}) failed:`,
        searchErr?.message || searchErr
      );
      return [];
    }
    try {
      const res = await client
        .api(`${userPath}/mailFolders/${folder}/messages`)
        .filter(`startswith(subject,'${filterStartsWith.replace(/'/g, "''")}')`)
        .select('id,subject,bodyPreview,body,from,toRecipients,receivedDateTime,sentDateTime,isRead,internetMessageId')
        .top(Math.min(Math.max(top, 1), 50))
        .orderby('receivedDateTime desc')
        .header('Prefer', 'outlook.body-content-type="text"')
        .get();
      return res?.value || [];
    } catch (filterErr) {
      console.warn(
        `listFolderMessagesBySearchOrFilter(${folder}) failed:`,
        searchErr?.message || searchErr,
        '/',
        filterErr?.message || filterErr
      );
      return [];
    }
  }
}

async function listJunkSelfCandidateMessages(client, userPath, folder, top = 40) {
  const queries = [
    { search: '"subject:Reminder:"', filterStartsWith: 'Reminder:' },
    { search: '"subject:Morning brief"', filterStartsWith: 'Morning brief' },
    { search: '"subject:Evening summary"', filterStartsWith: 'Evening summary' },
  ];
  const byId = new Map();
  for (const q of queries) {
    const batch = await listFolderMessagesBySearchOrFilter(client, userPath, folder, {
      ...q,
      top,
    });
    for (const m of batch) {
      if (m?.id) byId.set(m.id, m);
    }
  }
  return [...byId.values()];
}

/** @deprecated use listJunkSelfCandidateMessages */
async function listReminderCandidateMessages(client, userPath, folder, top = 40) {
  return listJunkSelfCandidateMessages(client, userPath, folder, top);
}

function mapThinReminderHit(m, folder, kind = 'thin_reminder') {
  const bodyText = graphBodyToPlain(m.body) || String(m.bodyPreview || '').trim();
  return {
    id: m.id,
    folder,
    kind,
    subject: m.subject || '',
    from: m.from?.emailAddress?.address || null,
    fromName: m.from?.emailAddress?.name || null,
    to: (m.toRecipients || []).map((r) => r.emailAddress?.address).filter(Boolean),
    receivedDateTime: m.receivedDateTime || m.sentDateTime || null,
    isRead: !!m.isRead,
    internetMessageId: m.internetMessageId || null,
    bodyPreview: String(m.bodyPreview || bodyText).slice(0, 240),
    bodyChars: bodyText.length,
  };
}

/**
 * Find From-you junk mail in Inbox + Sent Items:
 * thin Reminder one-liners + Morning brief / Evening summary (BOTTOM LINE) duplicates.
 * Does not modify calendar reminders / laptop pop-ups.
 */
export async function findThinSelfReminderEmails(
  tenantId,
  clientId,
  clientSecret,
  userPrincipalName,
  { extraSelfAddresses = [], topPerFolder = 40, includeHeaders = false } = {}
) {
  const result = {
    matches: [],
    scanned: 0,
    folders: {},
    error: null,
    permissionHint: null,
    byKind: { thin_reminder: 0, duplicate_brief: 0 },
  };
  if (!userPrincipalName) {
    result.error = 'userPrincipalName required';
    return result;
  }
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const selfs = selfAddressSet(userPrincipalName, extraSelfAddresses);
    const folders = ['inbox', 'sentitems'];
    for (const folder of folders) {
      const raw = await listJunkSelfCandidateMessages(client, userPath, folder, topPerFolder);
      result.folders[folder] = { scanned: raw.length, matched: 0 };
      result.scanned += raw.length;
      for (const m of raw) {
        const mapped = {
          ...m,
          bodyText: graphBodyToPlain(m.body) || String(m.bodyPreview || ''),
          fromAddress: m.from?.emailAddress?.address,
        };
        const isReminder = isThinSelfReminderEmail(mapped, selfs);
        const isBrief = !isReminder && isSelfDuplicateBriefEmail(mapped, selfs);
        if (!isReminder && !isBrief) continue;
        const kind = isReminder ? 'thin_reminder' : 'duplicate_brief';
        const hit = mapThinReminderHit(m, folder, kind);
        if (includeHeaders && m.id) {
          try {
            const full = await client
              .api(`${userPath}/messages/${encodeURIComponent(m.id)}`)
              .select('id,internetMessageHeaders,internetMessageId')
              .get();
            hit.internetMessageId = full?.internetMessageId || hit.internetMessageId;
            hit.headers = (full?.internetMessageHeaders || [])
              .filter((h) => h?.name && /^(from|to|subject|x-|authentication-results|received|message-id|user-agent|x-mailer|x-ms-|reply-to)/i.test(h.name))
              .slice(0, 40)
              .map((h) => ({ name: h.name, value: String(h.value || '').slice(0, 300) }));
          } catch (_) {
            hit.headers = [];
          }
        }
        result.matches.push(hit);
        result.folders[folder].matched += 1;
        result.byKind[kind] = (result.byKind[kind] || 0) + 1;
      }
    }
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (/access is denied|mail\.readwrite|forbidden/i.test(String(normalized.error || ''))) {
      result.permissionHint =
        'Azure app needs Mail.Read (to find) and Mail.ReadWrite (to delete) application permissions + admin consent.';
    } else if (normalized.errorHint) {
      result.permissionHint = normalized.errorHint;
    }
    return result;
  }
}

/**
 * Soft-delete From-you junk mail (thin Reminder + Morning/Evening brief duplicates).
 * Requires Mail.ReadWrite. Leaves Outlook calendar pop-ups untouched.
 * Does not delete Chanakya SendGrid digests.
 */
export async function purgeThinSelfReminderEmails(
  tenantId,
  clientId,
  clientSecret,
  userPrincipalName,
  { extraSelfAddresses = [], topPerFolder = 40, dryRun = false } = {}
) {
  const found = await findThinSelfReminderEmails(tenantId, clientId, clientSecret, userPrincipalName, {
    extraSelfAddresses,
    topPerFolder,
    includeHeaders: false,
  });
  const result = {
    dryRun: !!dryRun,
    scanned: found.scanned,
    matched: found.matches.length,
    deleted: 0,
    failed: 0,
    matches: found.matches,
    folders: found.folders,
    byKind: found.byKind || { thin_reminder: 0, duplicate_brief: 0 },
    error: found.error || null,
    permissionHint: found.permissionHint || null,
    errors: [],
  };
  if (found.error) return result;
  if (dryRun || !found.matches.length) return result;

  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    for (const hit of found.matches) {
      if (!hit?.id) continue;
      try {
        await client.api(`${userPath}/messages/${encodeURIComponent(hit.id)}`).delete();
        result.deleted += 1;
      } catch (err) {
        result.failed += 1;
        const msg = err?.message || String(err);
        if (result.errors.length < 5) result.errors.push(`${hit.subject}: ${msg}`);
        if (/access is denied|forbidden|mail\.readwrite/i.test(msg)) {
          result.permissionHint =
            'Azure app needs Mail.ReadWrite (Application) + admin consent to delete these From-you Reminder/brief emails.';
        }
      }
    }
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    result.permissionHint =
      result.permissionHint ||
      'Azure app needs Mail.ReadWrite (Application) + admin consent to delete these From-you Reminder/brief emails.';
  }
  return result;
}

/** Classify junk From-you mail headers into a likely source for Config diagnose. */
function classifyThinReminderSource(headers = {}, fromAddr = '', toAddrs = [], subject = '', preview = '') {
  const blob = `${JSON.stringify(headers)} ${preview} ${subject}`.toLowerCase();
  if (/sendgrid|x-sg-|x-smtpapi/i.test(blob)) return 'sendgrid_or_strategic_advisor';
  if (/^(morning\s+brief|evening\s+summary)\b/i.test(subject) || /\bbottom\s+line\b/i.test(preview)) {
    return 'external_graph_self_brief';
  }
  if (/powerautomate|power-automate|microsoft power automate|flow\.microsoft|x-ms-workflow/i.test(blob)) {
    return 'power_automate';
  }
  if (/twilio/i.test(blob)) return 'twilio';
  if (/x-ms-exchange|outlook\.office|protection\.outlook/i.test(blob)) return 'microsoft_365_exchange';
  if (fromAddr && toAddrs.includes(fromAddr)) return 'self_mail_likely_outlook_or_automate';
  return 'unknown';
}

/**
 * Diagnose From-yourself "Reminder: … at … ET" emails in Inbox + Sent Items.
 * Returns header fingerprints so we can tell Exchange / Power Automate / SendGrid apart.
 */
export async function diagnoseSelfReminderEmails(
  tenantId,
  clientId,
  clientSecret,
  userPrincipalName,
  { hoursBack = 48, maxMessages = 25, extraSelfAddresses = [] } = {}
) {
  const found = await findThinSelfReminderEmails(tenantId, clientId, clientSecret, userPrincipalName, {
    extraSelfAddresses,
    topPerFolder: Math.min(50, Math.max(10, maxMessages)),
    includeHeaders: true,
  });
  const result = {
    messages: [],
    error: found.error || null,
    permissionHint: found.permissionHint || null,
    userPrincipalName,
  };
  if (found.error) return result;

  const sinceMs = Date.now() - Math.max(1, hoursBack) * 60 * 60 * 1000;
  const msgs = (found.matches || [])
    .filter((m) => {
      const t = new Date(m.receivedDateTime || 0).getTime();
      return !Number.isFinite(t) || t >= sinceMs;
    })
    .map((m) => {
      const fromAddr = normalizeEmailAddr(m.from);
      const toAddrs = (m.to || []).map(normalizeEmailAddr).filter(Boolean);
      const headerMap = {};
      for (const h of m.headers || []) {
        const name = String(h.name || '').toLowerCase();
        if (!name) continue;
        const val = String(h.value || '').slice(0, 400);
        if (!headerMap[name]) headerMap[name] = val;
        else if (name === 'received' && !headerMap[`${name}_2`]) headerMap[`${name}_2`] = val;
      }
      const likelySource = classifyThinReminderSource(
        headerMap,
        fromAddr,
        toAddrs,
        m.subject || '',
        m.bodyPreview || ''
      );
      return {
        folder: m.folder,
        subject: m.subject,
        bodyPreview: String(m.bodyPreview || '').slice(0, 280),
        from: m.from ? { address: m.from, name: m.fromName || null } : null,
        to: toAddrs,
        receivedDateTime: m.receivedDateTime || null,
        internetMessageId: m.internetMessageId || null,
        headers: headerMap,
        likelySource,
        bodyChars: m.bodyChars,
      };
    })
    .sort((a, b) => {
      const ta = new Date(a.receivedDateTime || 0).getTime();
      const tb = new Date(b.receivedDateTime || 0).getTime();
      return tb - ta;
    })
    .slice(0, maxMessages);

  result.messages = msgs;
  result.summary = {
    count: msgs.length,
    bySource: msgs.reduce((acc, m) => {
      if (m.likelySource) acc[m.likelySource] = (acc[m.likelySource] || 0) + 1;
      return acc;
    }, {}),
    hoursBack,
    scanned: found.scanned,
  };
  return result;
}

async function upsertInboxDeleteRule(client, userPath, existing, { displayName, subjectContains, fromAddresses, sequenceHint, dryRun }) {
  const prior = existing.find((r) => String(r.displayName || '').trim() === displayName);
  const desired = {
    displayName,
    sequence: prior?.sequence || sequenceHint || 1,
    isEnabled: true,
    conditions: {
      subjectContains,
      fromAddresses,
      sentOnlyToMe: true,
    },
    actions: {
      delete: true,
      stopProcessingRules: true,
    },
  };
  const out = {
    ruleName: displayName,
    created: false,
    updated: false,
    alreadyPresent: !!prior,
    ruleId: prior?.id || null,
    preview: dryRun ? desired : undefined,
  };
  if (dryRun) return out;
  if (prior?.id) {
    await client.api(`${userPath}/mailFolders/inbox/messageRules/${encodeURIComponent(prior.id)}`).patch({
      isEnabled: true,
      conditions: desired.conditions,
      actions: desired.actions,
    });
    out.updated = true;
    out.ruleId = prior.id;
    return out;
  }
  const created = await client.api(`${userPath}/mailFolders/inbox/messageRules`).post(desired);
  out.created = true;
  out.ruleId = created?.id || null;
  return out;
}

/**
 * Install (or verify) Exchange inbox rules that delete From-you junk on arrival:
 * - subject contains "Reminder:" (thin calendar one-liners)
 * - subject contains "Morning brief" / "Evening summary" (external Graph agent duplicates)
 * Does not clear calendar pop-ups. Requires MailboxSettings.ReadWrite (Application) + admin consent.
 */
export async function ensureThinSelfReminderInboxRule(
  tenantId,
  clientId,
  clientSecret,
  userPrincipalName,
  { extraSelfAddresses = [], dryRun = false } = {}
) {
  const result = {
    dryRun: !!dryRun,
    ruleName: THIN_SELF_REMINDER_INBOX_RULE_NAME,
    created: false,
    updated: false,
    alreadyPresent: false,
    ruleId: null,
    briefRule: null,
    error: null,
    permissionHint: null,
  };
  if (!userPrincipalName) {
    result.error = 'userPrincipalName required';
    return result;
  }
  try {
    const token = await getAccessToken(tenantId, clientId, clientSecret);
    if (!token) throw new Error('Failed to get access token');
    const client = createGraphClient(token);
    const userPath = `/users/${encodeURIComponent(userPrincipalName)}`;
    const selfs = [...selfAddressSet(userPrincipalName, extraSelfAddresses)];
    if (!selfs.length) {
      result.error = 'No self email addresses available for inbox rule';
      return result;
    }

    let existing = [];
    try {
      const res = await client.api(`${userPath}/mailFolders/inbox/messageRules`).top(100).get();
      existing = res?.value || [];
    } catch (err) {
      const normalized = normalizeAzureError(err);
      result.error = normalized.error;
      if (/access is denied|forbidden|mailboxsettings/i.test(String(normalized.error || ''))) {
        result.permissionHint =
          'Azure app needs MailboxSettings.ReadWrite (Application) + admin consent to install the inbox rule.';
      } else if (normalized.errorHint) {
        result.permissionHint = normalized.errorHint;
      }
      return result;
    }

    const fromAddresses = selfs.slice(0, 8).map((address) => ({
      emailAddress: { address },
    }));

    const reminder = await upsertInboxDeleteRule(client, userPath, existing, {
      displayName: THIN_SELF_REMINDER_INBOX_RULE_NAME,
      subjectContains: ['Reminder:'],
      fromAddresses,
      sequenceHint: 1,
      dryRun: !!dryRun,
    });
    result.created = reminder.created;
    result.updated = reminder.updated;
    result.alreadyPresent = reminder.alreadyPresent && !reminder.updated && !reminder.created;
    result.ruleId = reminder.ruleId;
    if (reminder.preview) result.preview = reminder.preview;

    // Refresh rule list after first upsert so we don't duplicate on second create in same call.
    if (!dryRun && (reminder.created || reminder.updated)) {
      try {
        const res = await client.api(`${userPath}/mailFolders/inbox/messageRules`).top(100).get();
        existing = res?.value || existing;
      } catch (_) {
        /* keep prior list */
      }
    }

    const brief = await upsertInboxDeleteRule(client, userPath, existing, {
      displayName: SELF_DUPLICATE_BRIEF_INBOX_RULE_NAME,
      // Graph subjectContains matches if ANY listed string appears in the subject.
      subjectContains: ['Morning brief', 'Evening summary'],
      fromAddresses,
      sequenceHint: 2,
      dryRun: !!dryRun,
    });
    result.briefRule = brief;
    return result;
  } catch (err) {
    const normalized = normalizeAzureError(err);
    result.error = normalized.error;
    if (/access is denied|forbidden|mailboxsettings/i.test(String(normalized.error || ''))) {
      result.permissionHint =
        'Azure app needs MailboxSettings.ReadWrite (Application) + admin consent to install the inbox rule.';
    } else if (normalized.errorHint) {
      result.permissionHint = normalized.errorHint;
    }
    return result;
  }
}
