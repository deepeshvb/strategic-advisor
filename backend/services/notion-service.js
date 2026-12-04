/**
 * Notion API helpers — create meeting-minutes pages under a parent page or database.
 * Uses REST only (no SDK). Requires an internal integration token shared with the parent.
 */

const NOTION_VERSION = process.env.NOTION_VERSION || '2022-06-28';
const NOTION_API = 'https://api.notion.com/v1';

function notionHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'Notion-Version': NOTION_VERSION,
  };
}

function richText(content, extras = {}) {
  const text = String(content || '').slice(0, 2000);
  if (!text) return [];
  return [{ type: 'text', text: { content: text }, ...extras }];
}

function paragraphBlock(text) {
  return { object: 'block', type: 'paragraph', paragraph: { rich_text: richText(text) } };
}

function headingBlock(level, text) {
  const key = level === 1 ? 'heading_1' : level === 2 ? 'heading_2' : 'heading_3';
  return { object: 'block', type: key, [key]: { rich_text: richText(text) } };
}

function bulletBlock(text) {
  return { object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: richText(text) } };
}

/** Convert simple markdown (headings, bullets, paragraphs) into Notion block objects. */
export function markdownToNotionBlocks(md, { maxBlocks = 90 } = {}) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  for (const raw of lines) {
    if (blocks.length >= maxBlocks) break;
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (/^###\s+/.test(line)) {
      blocks.push(headingBlock(3, line.replace(/^###\s+/, '')));
      continue;
    }
    if (/^##\s+/.test(line)) {
      blocks.push(headingBlock(2, line.replace(/^##\s+/, '')));
      continue;
    }
    if (/^#\s+/.test(line)) {
      blocks.push(headingBlock(1, line.replace(/^#\s+/, '')));
      continue;
    }
    if (/^\*\*[^*]+\*\*\s*$/.test(line.trim()) || /^\*\*[^*]+\*\*\s*[—–-]/.test(line)) {
      const text = line.replace(/\*\*/g, '').trim();
      blocks.push(headingBlock(3, text));
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      blocks.push(bulletBlock(line.replace(/^\s*[-*•]\s+/, '')));
      continue;
    }
    blocks.push(paragraphBlock(line));
  }
  if (!blocks.length) blocks.push(paragraphBlock('(No content)'));
  return blocks;
}

/**
 * Create a Notion page with meeting minutes.
 * @param {{ token: string, parentPageId?: string, parentDatabaseId?: string, title: string, markdown: string, dateIso?: string }} opts
 * @returns {Promise<{ ok: boolean, pageId?: string, url?: string, error?: string }>}
 */
export async function createMeetingMinutesPage(opts) {
  const token = String(opts.token || '').trim();
  const title = String(opts.title || 'Meeting minutes').slice(0, 200);
  const parentPageId = String(opts.parentPageId || '').replace(/-/g, '').trim();
  const parentDatabaseId = String(opts.parentDatabaseId || '').replace(/-/g, '').trim();
  if (!token) return { ok: false, error: 'Notion token missing' };
  if (!parentPageId && !parentDatabaseId) {
    return { ok: false, error: 'Set a Notion parent page ID or database ID' };
  }

  const children = markdownToNotionBlocks(opts.markdown || '');
  const parent = parentDatabaseId
    ? { database_id: parentDatabaseId }
    : { page_id: parentPageId };

  // Database parents need properties matching schema — use common "Name"/"Title" title prop.
  const properties = parentDatabaseId
    ? {
        Name: { title: richText(title) },
      }
    : {
        title: { title: richText(title) },
      };

  // If database uses "Title" instead of "Name", retry once on property error.
  const body = {
    parent,
    properties,
    children: children.slice(0, 100),
  };

  try {
    let res = await fetch(`${NOTION_API}/pages`, {
      method: 'POST',
      headers: notionHeaders(token),
      body: JSON.stringify(body),
    });
    let data = await res.json().catch(() => ({}));
    if (!res.ok && parentDatabaseId && /Name|title|property/i.test(JSON.stringify(data))) {
      body.properties = { Title: { title: richText(title) } };
      res = await fetch(`${NOTION_API}/pages`, {
        method: 'POST',
        headers: notionHeaders(token),
        body: JSON.stringify(body),
      });
      data = await res.json().catch(() => ({}));
    }
    if (!res.ok) {
      const msg = data?.message || data?.code || `Notion HTTP ${res.status}`;
      return { ok: false, error: String(msg) };
    }
    return {
      ok: true,
      pageId: data.id,
      url: data.url || null,
    };
  } catch (e) {
    return { ok: false, error: e.message || 'Notion request failed' };
  }
}

/** Quick token + parent probe (does not create a page). */
export async function probeNotionAccess(token, parentPageId, parentDatabaseId) {
  const t = String(token || '').trim();
  if (!t) return { ok: false, error: 'Missing Notion token' };
  try {
    const me = await fetch(`${NOTION_API}/users/me`, { headers: notionHeaders(t) });
    if (!me.ok) {
      const err = await me.json().catch(() => ({}));
      return { ok: false, error: err?.message || `Notion auth failed (${me.status})` };
    }
    const id = String(parentDatabaseId || parentPageId || '').replace(/-/g, '');
    if (!id) return { ok: true, note: 'Token valid; add a parent page or database ID to write minutes' };
    const path = parentDatabaseId ? `databases/${id}` : `pages/${id}`;
    const r = await fetch(`${NOTION_API}/${path}`, { headers: notionHeaders(t) });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      return {
        ok: false,
        error: err?.message || `Cannot read Notion parent (${r.status}). Share the page/database with your integration.`,
      };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message || 'Notion probe failed' };
  }
}
