/**
 * Chief of Staff — capability improvement loop.
 * Audits agent functionality, reviews org signals + public best practices,
 * proposes ranked improvements, and applies safe config upgrades.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const AGENT_CAPABILITY_CATALOG = [
  {
    id: 'chanakya',
    name: 'Chanakya',
    role: 'CEO chief-of-staff / executive briefing agent',
    capabilities: [
      'Morning and evening company-wide briefings (email + WhatsApp)',
      'Meeting prep reminders ~15 min before with attendees, purpose, prep notes',
      'Meeting minutes from Teams transcripts → Claude → email / optional Notion',
      'Urgent-only monitoring alerts',
      'WhatsApp commands: brief, meeting prep, critical',
      'Weekly review (optional)',
    ],
    researchQueries: [
      'executive assistant AI agent briefing calendar meeting prep best practices',
      'CEO chief of staff AI agent features email Teams calendar',
    ],
  },
  {
    id: 'henry',
    name: 'Henry',
    role: 'Travel and dining concierge agent',
    capabilities: [
      'Travel plan generation',
      'Restaurant search and reservation links',
      'Hard-to-get reservation window alerts',
      'Flight price monitoring (Amadeus)',
      'Voice reminder calls for trips/reservations',
    ],
    researchQueries: [
      'AI travel agent features flight hotel restaurant booking alerts',
      'personal travel concierge bot WhatsApp best practices',
    ],
  },
  {
    id: 'stark',
    name: 'StarkNavigator',
    role: 'Investment and big-purchase advisor',
    capabilities: [
      'Stock recommendations vs written criteria',
      'Morning digest schedule',
      'Hot buy WhatsApp + email alerts',
      'Big purchase advice',
    ],
    researchQueries: [
      'AI investment advisor agent features portfolio alerts criteria',
      'personal finance AI agent WhatsApp alerts best practices',
    ],
  },
  {
    id: 'beer-mule',
    name: 'Beer Mule',
    role: 'Scarce beer release tracker',
    capabilities: [
      'Hunt tracking',
      'Untappd / Apify spotting',
      'WhatsApp sighting alerts',
    ],
    researchQueries: [
      'product drop alert bot WhatsApp best practices',
      'limited release tracker agent features',
    ],
  },
  {
    id: 'kandidly',
    name: 'Kandidly',
    role: 'Hiring screener',
    capabilities: [
      'Score candidates vs job description',
      'WhatsApp and email screening workflows',
      'Saved JD / candidate library',
    ],
    researchQueries: [
      'AI recruiting screener agent features resume JD scoring',
      'hiring assistant WhatsApp email workflow best practices',
    ],
  },
  {
    id: 'chief-of-staff',
    name: 'Chief of Staff',
    role: 'Meta-agent overseeing the fleet',
    capabilities: [
      'Health checks across agents',
      'Safe remediations (e.g. cache refresh)',
      'WhatsApp status reports',
      'Capability improvement suggestions (this module)',
    ],
    researchQueries: [
      'multi agent orchestration supervisor agent best practices',
      'AI agent fleet monitoring continuous improvement',
    ],
  },
];

function fingerprint(agentId, title) {
  return crypto
    .createHash('sha1')
    .update(`${agentId}::${String(title || '').toLowerCase().trim()}`)
    .digest('hex')
    .slice(0, 16);
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createChiefOfStaffImprove(deps) {
  const {
    dataDir,
    loadConfig,
    saveConfig,
    askAI,
    getCachedChannelData,
    loadBriefingMemory,
    loadCompaniesConfig,
    getAdminEmail,
    sendEmailReply,
    sendWhatsApp,
    twilioReady,
  } = deps;

  const STORE_PATH = path.join(dataDir, 'chief-of-staff-improvements.json');

  function loadStore() {
    try {
      if (!fs.existsSync(STORE_PATH)) {
        return { proposals: [], lastRunAt: null, lastDigestAt: null, appliedConfigPatches: [] };
      }
      return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    } catch {
      return { proposals: [], lastRunAt: null, lastDigestAt: null, appliedConfigPatches: [] };
    }
  }

  function saveStore(store) {
    try {
      fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
    } catch (e) {
      console.warn('CoS improve store save failed:', e.message);
    }
  }

  function buildCapabilityInventory(cfg) {
    return AGENT_CAPABILITY_CATALOG.map((a) => {
      let enabled = true;
      if (a.id === 'chanakya') enabled = (cfg?.briefings?.frequency || 'daily') !== 'off';
      if (a.id === 'henry') enabled = cfg?.travelAgent?.enabled === true;
      if (a.id === 'stark') enabled = cfg?.starkNavigator?.enabled === true;
      if (a.id === 'beer-mule') enabled = true; // hunts optional
      if (a.id === 'kandidly') enabled = cfg?.kandidly?.enabled === true;
      if (a.id === 'chief-of-staff') enabled = cfg?.chiefOfStaff?.enabled !== false;
      const flags = {};
      if (a.id === 'chanakya') {
        flags.meetingPrepEnabled = cfg?.briefings?.meetingPrepEnabled !== false;
        flags.meetingTranscriptionEnabled = cfg?.briefings?.meetingTranscriptionEnabled === true;
        flags.weeklyReviewEnabled = cfg?.briefings?.weeklyReviewEnabled === true;
        flags.notionMinutes = cfg?.notion?.enabled === true;
      }
      if (a.id === 'henry') {
        flags.reminderCallsEnabled = cfg?.travelAgent?.reminderCallsEnabled !== false;
        flags.priceMonitorEnabled = cfg?.travelAgent?.priceMonitorEnabled === true;
      }
      if (a.id === 'stark') {
        flags.dailyScheduleEnabled = cfg?.starkNavigator?.dailyScheduleEnabled === true;
        flags.hotAlertEnabled = cfg?.starkNavigator?.hotAlertEnabled === true;
      }
      return {
        id: a.id,
        name: a.name,
        role: a.role,
        enabled,
        capabilities: a.capabilities,
        flags,
        researchQueries: a.researchQueries,
      };
    });
  }

  function collectOrgSignals(cfg) {
    const signals = {
      briefing: null,
      cache: null,
      companies: [],
      gaps: [],
    };
    try {
      const mem = typeof loadBriefingMemory === 'function' ? loadBriefingMemory() : null;
      if (mem) {
        signals.briefing = {
          lastBriefingAt: mem.lastBriefingAt || null,
          lastScope: mem.lastScope || null,
        };
      }
    } catch (_) {}
    try {
      const cache = typeof getCachedChannelData === 'function' ? getCachedChannelData() : null;
      if (cache?.companies?.length) {
        signals.cache = {
          companies: cache.companies.length,
          // Keep tiny previews only — no bodies
          sampleSubjects: (cache.companies || [])
            .flatMap((c) => (c.channels?.email?.byUser || []).flatMap((u) => (u.messages || []).slice(0, 2).map((m) => m.subject)))
            .filter(Boolean)
            .slice(0, 12),
        };
      }
    } catch (_) {}
    try {
      const companiesCfg = typeof loadCompaniesConfig === 'function' ? loadCompaniesConfig({ silent: true }) : null;
      signals.companies = (companiesCfg?.companies || []).map((c) => ({
        name: c.name,
        channels: Object.keys(c.channels || {}),
      }));
    } catch (_) {}

    // Deterministic capability gaps from config vs catalog
    const hasCalendar = (signals.companies || []).some((c) => (c.channels || []).includes('calendar') || (c.channels || []).includes('teams'));
    if (hasCalendar && cfg?.briefings?.meetingPrepEnabled === false) {
      signals.gaps.push({
        agentId: 'chanakya',
        title: 'Enable automatic meeting prep reminders',
        rationale: 'Calendar/Teams is configured but meeting prep is off — executives usually want pre-meeting briefs.',
        priority: 'high',
        actionType: 'config',
        configPatch: { briefings: { meetingPrepEnabled: true } },
        source: 'gap',
      });
    }
    if (hasCalendar && cfg?.briefings?.meetingTranscriptionEnabled !== true) {
      signals.gaps.push({
        agentId: 'chanakya',
        title: 'Enable Teams transcript meeting minutes',
        rationale: 'Calendar/Teams present but automatic meeting minutes are off — common executive-assistant capability.',
        priority: 'high',
        actionType: 'config',
        configPatch: { briefings: { meetingTranscriptionEnabled: true } },
        source: 'gap',
      });
    }
    if (cfg?.starkNavigator?.enabled === true && cfg?.starkNavigator?.dailyScheduleEnabled !== true) {
      signals.gaps.push({
        agentId: 'stark',
        title: 'Enable StarkNavigator morning digest schedule',
        rationale: 'Stark is enabled but the daily digest schedule is off — scheduled digests are a standard advisor pattern.',
        priority: 'medium',
        actionType: 'config',
        configPatch: { starkNavigator: { dailyScheduleEnabled: true, dailyScheduleTime: cfg?.starkNavigator?.dailyScheduleTime || '08:00' } },
        source: 'gap',
      });
    }
    if (cfg?.travelAgent?.enabled === true && cfg?.travelAgent?.priceMonitorEnabled !== true) {
      signals.gaps.push({
        agentId: 'henry',
        title: 'Consider enabling Henry flight price monitoring',
        rationale: 'Travel agent is on; price-watch alerts are a common concierge feature (needs Amadeus keys).',
        priority: 'low',
        actionType: 'process',
        source: 'gap',
      });
    }
    if (cfg?.briefings?.frequency !== 'off' && cfg?.briefings?.weeklyReviewEnabled !== true) {
      signals.gaps.push({
        agentId: 'chanakya',
        title: 'Enable Chanakya weekly review',
        rationale: 'Daily briefs are on but weekly review is off — weekly rollups are a common CoS practice.',
        priority: 'medium',
        actionType: 'config',
        configPatch: { briefings: { weeklyReviewEnabled: true, weeklyReviewDay: cfg?.briefings?.weeklyReviewDay ?? 0, weeklyReviewTime: cfg?.briefings?.weeklyReviewTime || '18:00' } },
        source: 'gap',
      });
    }
    return signals;
  }

  async function fetchWebSnippets(query, limit = 4) {
    const q = encodeURIComponent(query);
    const url = `https://duckduckgo.com/html/?q=${q}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'LobsterConsole-ChiefOfStaff/1.0 (+capability-research)',
          Accept: 'text/html',
        },
      });
      if (!res.ok) return [];
      const html = await res.text();
      const snippets = [];
      const re = /class="result__a"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|td)/gi;
      let m;
      while ((m = re.exec(html)) && snippets.length < limit) {
        const title = stripHtml(m[1]).slice(0, 160);
        const snip = stripHtml(m[2]).slice(0, 280);
        if (title || snip) snippets.push({ title, snippet: snip, query });
      }
      // Fallback parse
      if (!snippets.length) {
        const plain = stripHtml(html).slice(0, 2500);
        if (plain.length > 200) snippets.push({ title: query, snippet: plain.slice(0, 400), query });
      }
      return snippets;
    } catch (e) {
      console.warn('CoS web research failed:', e.message);
      return [];
    } finally {
      clearTimeout(t);
    }
  }

  async function gatherWebResearch(inventory, enabled) {
    if (!enabled) return [];
    const out = [];
    for (const agent of inventory.filter((a) => a.enabled).slice(0, 5)) {
      for (const q of (agent.researchQueries || []).slice(0, 1)) {
        const hits = await fetchWebSnippets(q, 3);
        out.push({ agentId: agent.id, query: q, hits });
      }
    }
    return out;
  }

  function mergeDeep(base, patch) {
    const out = { ...(base || {}) };
    for (const [k, v] of Object.entries(patch || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out[k] = mergeDeep(out[k] || {}, v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function upsertProposals(store, incoming) {
    const byFp = new Map((store.proposals || []).map((p) => [p.fingerprint, p]));
    for (const p of incoming) {
      const fp = p.fingerprint || fingerprint(p.agentId, p.title);
      const existing = byFp.get(fp);
      if (existing) {
        existing.updatedAt = new Date().toISOString();
        existing.rationale = p.rationale || existing.rationale;
        existing.priority = p.priority || existing.priority;
        existing.evidence = [...new Set([...(existing.evidence || []), ...(p.evidence || [])])].slice(-12);
        if (existing.status === 'sent') existing.status = 'open';
      } else {
        byFp.set(fp, {
          id: `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          fingerprint: fp,
          agentId: p.agentId,
          title: p.title,
          rationale: p.rationale,
          priority: p.priority || 'medium',
          actionType: p.actionType || 'feature',
          configPatch: p.configPatch || null,
          source: p.source || 'llm',
          status: 'open',
          evidence: p.evidence || [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    store.proposals = [...byFp.values()]
      .sort((a, b) => {
        const rank = { high: 0, medium: 1, low: 2 };
        return (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9) || String(b.updatedAt).localeCompare(String(a.updatedAt));
      })
      .slice(0, 80);
    return store;
  }

  async function proposeWithLlm(inventory, orgSignals, webResearch) {
    if (typeof askAI !== 'function') return [];
    const systemPrompt = `You are the Chief of Staff for a CEO's multi-agent assistant fleet (Lobster Console).
Your job: compare what the fleet already does vs how high-quality executive agents are used in industry, plus org signals, and propose CONCRETE improvements.

Rules:
- Prefer improvements that deepen existing agents (Chanakya, Henry, StarkNavigator, Beer Mule, Kandidly, Chief of Staff) — not random new products.
- Each proposal must be actionable and specific.
- actionType must be one of: "config" (toggle/settings already in product), "process" (ops habit / prompt / cadence), "feature" (new capability that would need engineering).
- For actionType=config, include configPatch as a partial JSON object matching Lobster config keys when possible (briefings.*, travelAgent.*, starkNavigator.*, kandidly.*, chiefOfStaff.*, notion.*).
- Do NOT invent secrets or ask for credentials in proposals.
- Use evidence from org signals and web snippets when provided.
- Output JSON only: { "proposals": [ { "agentId", "title", "rationale", "priority":"high|medium|low", "actionType", "configPatch": null|object, "evidence":[string] } ] }
- Max 8 proposals. Skip duplicates of capabilities already listed as present.`;

    const payload = {
      inventory,
      orgSignals: {
        briefing: orgSignals.briefing,
        companies: orgSignals.companies,
        sampleSubjects: orgSignals.cache?.sampleSubjects || [],
        knownGaps: orgSignals.gaps,
      },
      webResearch: (webResearch || []).map((w) => ({
        agentId: w.agentId,
        query: w.query,
        hits: (w.hits || []).slice(0, 3),
      })),
    };

    const raw = await askAI(
      `Propose improvements for this agent fleet:\n${JSON.stringify(payload, null, 2)}`,
      '',
      { systemPrompt, maxTokens: 4096, effort: 'medium', timeoutMs: 120000 }
    );
    const text = String(raw || '').trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const list = Array.isArray(parsed.proposals) ? parsed.proposals : [];
      return list
        .filter((p) => p && p.title && p.agentId)
        .map((p) => ({
          agentId: String(p.agentId),
          title: String(p.title).slice(0, 160),
          rationale: String(p.rationale || '').slice(0, 600),
          priority: ['high', 'medium', 'low'].includes(p.priority) ? p.priority : 'medium',
          actionType: ['config', 'process', 'feature'].includes(p.actionType) ? p.actionType : 'feature',
          configPatch: p.configPatch && typeof p.configPatch === 'object' ? p.configPatch : null,
          evidence: Array.isArray(p.evidence) ? p.evidence.map((e) => String(e).slice(0, 200)).slice(0, 6) : [],
          source: 'llm',
          fingerprint: fingerprint(p.agentId, p.title),
        }));
    } catch (e) {
      console.warn('CoS improve LLM JSON parse failed:', e.message);
      return [];
    }
  }

  function applySafeConfigPatches(cfg, proposals, autoApply) {
    if (!autoApply || typeof saveConfig !== 'function') return { cfg, applied: [] };
    const applied = [];
    let next = cfg || {};
    for (const p of proposals) {
      if (p.actionType !== 'config' || !p.configPatch) continue;
      if (p.status && p.status !== 'open') continue;
      // Only auto-apply high-priority config upgrades (never medium/low process or speculative toggles)
      if (p.priority !== 'high') continue;
      next = mergeDeep(next, p.configPatch);
      applied.push({ fingerprint: p.fingerprint, title: p.title, patch: p.configPatch });
      p.status = 'applied';
      p.appliedAt = new Date().toISOString();
    }
    if (applied.length) {
      saveConfig(next);
    }
    return { cfg: next, applied };
  }

  function formatImproveWhatsApp(result) {
    const open = (result.proposals || []).filter((p) => p.status === 'open').slice(0, 6);
    const lines = [
      '👔 Chief of Staff — Capability improvements',
      '',
      `Reviewed agents + ${result.usedWeb ? 'web research' : 'catalog'} + org signals.`,
    ];
    if (result.applied?.length) {
      lines.push('', 'Applied safe config upgrades:');
      for (const a of result.applied.slice(0, 5)) lines.push(` • ${a.title}`);
    }
    if (!open.length) {
      lines.push('', 'No new open recommendations right now.');
    } else {
      lines.push('', 'Top recommendations:');
      for (const p of open) {
        lines.push(`• [${p.priority}/${p.actionType}] ${p.agentId}: ${p.title}`);
      }
    }
    lines.push('', 'Reply "cos improve" to re-run. "cos" for health. Console → Chief of Staff for details.');
    let msg = lines.join('\n');
    if (msg.length > 1400) msg = msg.slice(0, 1380) + '\n…';
    return msg;
  }

  function formatImproveEmail(result) {
    const open = (result.proposals || []).filter((p) => p.status === 'open');
    const lines = [
      'Chief of Staff — Capability improvement report',
      `At: ${result.at}`,
      `Web research: ${result.usedWeb ? 'yes' : 'no'}`,
      '',
    ];
    if (result.applied?.length) {
      lines.push('Applied config upgrades:');
      for (const a of result.applied) lines.push(`- ${a.title}`);
      lines.push('');
    }
    lines.push('Open recommendations:');
    for (const p of open) {
      lines.push(`## ${p.title}`);
      lines.push(`Agent: ${p.agentId} | Priority: ${p.priority} | Type: ${p.actionType} | Source: ${p.source}`);
      lines.push(p.rationale || '');
      if (p.evidence?.length) lines.push(`Evidence: ${p.evidence.join(' | ')}`);
      if (p.configPatch) lines.push(`Suggested config patch: ${JSON.stringify(p.configPatch)}`);
      lines.push('');
    }
    return lines.join('\n');
  }

  async function runImprovementCycle(opts = {}) {
    const cfg0 = (typeof loadConfig === 'function' ? loadConfig() : {}) || {};
    const cos = cfg0.chiefOfStaff || {};
    const useOrg = opts.useOrgData !== false && cos.improvementUseOrgData !== false;
    const useWeb = opts.useWebResearch !== false && cos.improvementUseWebResearch !== false;
    const autoApply = opts.autoApplyConfig === true || cos.improvementAutoApplyConfig === true;
    const notifyWa = opts.notifyWhatsApp !== false && cos.improvementAlertWhatsApp !== false;
    const notifyEmail = opts.notifyEmail === true || cos.improvementAlertEmail === true;

    const inventory = buildCapabilityInventory(cfg0);
    const orgSignals = useOrg ? collectOrgSignals(cfg0) : { gaps: [], companies: [], briefing: null, cache: null };
    const webResearch = await gatherWebResearch(inventory, useWeb);

    const gapProposals = (orgSignals.gaps || []).map((g) => ({
      ...g,
      fingerprint: fingerprint(g.agentId, g.title),
      evidence: g.evidence || ['Detected from org configuration vs capability catalog'],
    }));

    let llmProposals = [];
    try {
      llmProposals = await proposeWithLlm(inventory, orgSignals, webResearch);
    } catch (e) {
      console.warn('CoS improve LLM failed:', e.message);
    }

    let store = loadStore();
    store = upsertProposals(store, [...gapProposals, ...llmProposals]);

    const { cfg: cfg1, applied } = applySafeConfigPatches(
      cfg0,
      store.proposals,
      autoApply
    );
    if (applied.length) {
      store.appliedConfigPatches = [...(store.appliedConfigPatches || []), ...applied.map((a) => ({ ...a, at: new Date().toISOString() }))].slice(-40);
    }

    store.lastRunAt = new Date().toISOString();
    saveStore(store);

    const result = {
      at: store.lastRunAt,
      usedWeb: !!(webResearch || []).some((w) => (w.hits || []).length),
      usedOrg: useOrg,
      proposals: store.proposals,
      openCount: store.proposals.filter((p) => p.status === 'open').length,
      applied,
      inventory,
      webResearchSummary: (webResearch || []).map((w) => ({ agentId: w.agentId, hits: (w.hits || []).length })),
    };

    const shouldDigest =
      opts.forceNotify === true ||
      !store.lastDigestAt ||
      Date.now() - Date.parse(store.lastDigestAt) > 20 * 60 * 60 * 1000;

    if (shouldDigest && (result.openCount > 0 || applied.length)) {
      if (notifyWa && twilioReady?.() && typeof sendWhatsApp === 'function') {
        try {
          await sendWhatsApp(formatImproveWhatsApp(result), false);
        } catch (e) {
          console.warn('CoS improve WhatsApp failed:', e.message);
        }
      }
      if (notifyEmail && typeof sendEmailReply === 'function' && typeof getAdminEmail === 'function') {
        const to = getAdminEmail();
        if (to) {
          try {
            await sendEmailReply(to, 'Chief of Staff — capability improvements', formatImproveEmail(result));
          } catch (e) {
            console.warn('CoS improve email failed:', e.message);
          }
        }
      }
      store.lastDigestAt = new Date().toISOString();
      // Mark notified open items as sent (still open for re-review)
      for (const p of store.proposals) {
        if (p.status === 'open') p.status = 'sent';
      }
      saveStore(store);
      result.proposals = store.proposals;
    }

    return result;
  }

  return {
    runImprovementCycle,
    formatImproveWhatsApp,
    formatImproveEmail,
    loadStore,
    saveStore,
    buildCapabilityInventory,
    AGENT_CAPABILITY_CATALOG,
  };
}
