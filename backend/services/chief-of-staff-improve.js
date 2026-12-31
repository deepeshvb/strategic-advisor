/**
 * Chief of Staff — capability improvement + new-agent ideation loop.
 * Audits agent functionality, reviews org signals + public best practices,
 * proposes ranked improvements, applies safe config upgrades, and invents
 * new internal efficiency agents plus groundbreaking marketable agents.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createWebResearch } from './web-research.js';
import { listConfiguredProviders, resolveChiefOfStaffModels } from './cloud-llm.js';

/** Public research queries for white-space / novel agent product ideas. */
const NEW_AGENT_RESEARCH_QUERIES = [
  'new AI agent products for CEOs founders 2025 2026',
  'underserved AI agent use cases enterprise WhatsApp',
  'multi company holding company AI assistant opportunities',
  'groundbreaking AI agents nobody has built yet',
  'AI agent marketplace ideas personal chief of staff fleet',
];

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
      'New-agent ideation: internal efficiency bots + marketable groundbreaking agents',
    ],
    researchQueries: [
      'multi agent orchestration supervisor agent best practices',
      'AI agent fleet monitoring continuous improvement',
    ],
  },
];

const ACTION_TYPES = new Set(['config', 'process', 'feature', 'new_agent', 'market_agent']);

function fingerprint(agentId, title) {
  return crypto
    .createHash('sha1')
    .update(`${agentId}::${String(title || '').toLowerCase().trim()}`)
    .digest('hex')
    .slice(0, 16);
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
    getCloudModel,
  } = deps;

  const webResearchClient = createWebResearch({ loadConfig, getCloudModel });

  const STORE_PATH = path.join(dataDir, 'chief-of-staff-improvements.json');
  const BUILDS_PATH = path.join(dataDir, 'chief-of-staff-builds.json');

  function loadStore() {
    try {
      if (!fs.existsSync(STORE_PATH)) {
        return { proposals: [], lastRunAt: null, lastDigestAt: null, lastEmailDigestAt: null, lastWebResearch: null, appliedConfigPatches: [], builds: [] };
      }
      const store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (!Array.isArray(store.builds)) store.builds = loadBuildsFile();
      return store;
    } catch {
      return { proposals: [], lastRunAt: null, lastDigestAt: null, lastEmailDigestAt: null, lastWebResearch: null, appliedConfigPatches: [], builds: [] };
    }
  }

  function loadBuildsFile() {
    try {
      if (!fs.existsSync(BUILDS_PATH)) return [];
      const raw = JSON.parse(fs.readFileSync(BUILDS_PATH, 'utf8'));
      return Array.isArray(raw?.builds) ? raw.builds : Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveBuilds(builds) {
    try {
      fs.writeFileSync(BUILDS_PATH, JSON.stringify({ builds: (builds || []).slice(0, 80) }, null, 2), 'utf8');
    } catch (e) {
      console.warn('CoS builds save failed:', e.message);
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
        flags.reminderCallsEnabled = cfg?.travelAgent?.reminderCallsEnabled === true;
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
        configPatch: { briefings: { weeklyReviewEnabled: true, weeklyReviewDay: cfg?.briefings?.weeklyReviewDay ?? 5, weeklyReviewTime: cfg?.briefings?.weeklyReviewTime || '18:30' } },
        source: 'gap',
      });
    }
    return signals;
  }

  function collectResearchQueries(inventory, includeIdeation = true) {
    const queries = [];
    for (const agent of inventory.filter((a) => a.enabled).slice(0, 5)) {
      for (const q of (agent.researchQueries || []).slice(0, 1)) {
        queries.push({ agentId: agent.id, query: q });
      }
    }
    if (includeIdeation) {
      for (const q of NEW_AGENT_RESEARCH_QUERIES.slice(0, 3)) {
        queries.push({ agentId: 'new-agent-ideation', query: q });
      }
    }
    return queries;
  }

  async function gatherWebResearch(inventory, enabled, includeIdeation = true) {
    if (!enabled) {
      return {
        items: [],
        meta: {
          attempted: false,
          used: false,
          provider: null,
          hitCount: 0,
          queryCount: 0,
          error: null,
        },
      };
    }
    const queries = collectResearchQueries(inventory, includeIdeation);
    const cfg = (typeof loadConfig === 'function' ? loadConfig() : {}) || {};
    const keyedMakers = listConfiguredProviders();
    // Search every keyed maker when two or more keys exist. A single-maker
    // install can still opt into full fan-out (for example with Brave).
    const fanout = keyedMakers.length > 1 || cfg?.chiefOfStaff?.researchAllProviders !== false;
    try {
      const researched = await webResearchClient.searchQueries(queries, { limit: 3, fanout });
      if (!researched?.meta?.used) {
        console.warn(
          `CoS web research produced 0 usable hits` +
            (researched?.meta?.error ? `: ${researched.meta.error}` : '')
        );
      } else {
        console.log(
          `👔 CoS web research: ${researched.meta.hitCount} hits via ${researched.meta.provider} across ${researched.meta.queryCount} queries`
        );
      }
      return researched;
    } catch (e) {
      console.warn('CoS web research failed:', e.message);
      return {
        items: queries.map((q) => ({ ...q, hits: [] })),
        meta: {
          attempted: true,
          used: false,
          provider: webResearchClient.preferredProvider(),
          hitCount: 0,
          queryCount: queries.length,
          error: e.message,
        },
      };
    }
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

  function normalizeProposal(p, defaults = {}) {
    const actionType = ACTION_TYPES.has(p.actionType) ? p.actionType : defaults.actionType || 'feature';
    const agentId = String(p.agentId || defaults.agentId || (actionType === 'market_agent' ? 'market' : actionType === 'new_agent' ? 'new-agent' : 'fleet')).slice(0, 64);
    const title = String(p.title || p.name || '').slice(0, 160);
    if (!title) return null;
    return {
      agentId,
      title,
      rationale: String(p.rationale || p.why || '').slice(0, 900),
      priority: ['high', 'medium', 'low'].includes(p.priority) ? p.priority : 'medium',
      actionType,
      configPatch: p.configPatch && typeof p.configPatch === 'object' ? p.configPatch : null,
      evidence: Array.isArray(p.evidence) ? p.evidence.map((e) => String(e).slice(0, 200)).slice(0, 8) : [],
      source: defaults.source || p.source || 'llm',
      // New-agent ideation fields
      proposedName: p.proposedName ? String(p.proposedName).slice(0, 80) : (actionType === 'new_agent' || actionType === 'market_agent' ? title.split(/[:—-]/)[0].trim().slice(0, 80) : null),
      audience: p.audience ? String(p.audience).slice(0, 200) : null,
      problem: p.problem ? String(p.problem).slice(0, 400) : null,
      differentiator: p.differentiator ? String(p.differentiator).slice(0, 400) : null,
      goToMarket: p.goToMarket ? String(p.goToMarket).slice(0, 400) : null,
      buildComplexity: ['low', 'medium', 'high'].includes(p.buildComplexity) ? p.buildComplexity : null,
      fingerprint: fingerprint(agentId, title),
    };
  }

  function upsertProposals(store, incoming) {
    const byFp = new Map((store.proposals || []).map((p) => [p.fingerprint, p]));
    for (const raw of incoming) {
      const p = normalizeProposal(raw, { source: raw.source || 'llm' }) || raw;
      if (!p?.title || !p?.agentId) continue;
      const fp = p.fingerprint || fingerprint(p.agentId, p.title);
      const existing = byFp.get(fp);
      if (existing) {
        existing.updatedAt = new Date().toISOString();
        existing.rationale = p.rationale || existing.rationale;
        existing.priority = p.priority || existing.priority;
        existing.actionType = p.actionType || existing.actionType;
        existing.evidence = [...new Set([...(existing.evidence || []), ...(p.evidence || [])])].slice(-12);
        for (const k of ['proposedName', 'audience', 'problem', 'differentiator', 'goToMarket', 'buildComplexity', 'configPatch']) {
          if (p[k] != null) existing[k] = p[k];
        }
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
          proposedName: p.proposedName || null,
          audience: p.audience || null,
          problem: p.problem || null,
          differentiator: p.differentiator || null,
          goToMarket: p.goToMarket || null,
          buildComplexity: p.buildComplexity || null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    store.proposals = [...byFp.values()]
      .sort((a, b) => {
        const rank = { high: 0, medium: 1, low: 2 };
        const typeBoost = { market_agent: -0.2, new_agent: -0.1 };
        const aScore = (rank[a.priority] ?? 9) + (typeBoost[a.actionType] || 0);
        const bScore = (rank[b.priority] ?? 9) + (typeBoost[b.actionType] || 0);
        return aScore - bScore || String(b.updatedAt).localeCompare(String(a.updatedAt));
      })
      .slice(0, 100);
    return store;
  }

  function parseProposalJson(raw, defaults = {}) {
    const text = String(raw || '').trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const list = Array.isArray(parsed.proposals) ? parsed.proposals : [];
      return list.map((p) => normalizeProposal(p, defaults)).filter(Boolean);
    } catch (e) {
      console.warn('CoS improve LLM JSON parse failed:', e.message);
      return [];
    }
  }

  function currentCosModels() {
    try {
      return resolveChiefOfStaffModels(typeof loadConfig === 'function' ? loadConfig() || {} : {});
    } catch {
      return [];
    }
  }

  function webHitsForPrompt(hits, max = 8) {
    return (hits || []).slice(0, max).map((h) => ({
      title: h.title,
      snippet: h.snippet,
      url: h.url || null,
      provider: h.provider || null,
    }));
  }

  async function askAssignedModels(query, systemPrompt, opts = {}) {
    const assignments = currentCosModels();
    if (!assignments.length) {
      const raw = await askAI(query, '', { ...opts, systemPrompt });
      return [{ provider: 'default', model: '', label: 'default', raw }];
    }
    const settled = await Promise.all(
      assignments.map(async (assignment) => {
        try {
          const raw = await askAI(query, '', {
            ...opts,
            systemPrompt,
            provider: assignment.provider,
            model: assignment.model,
            forceCloud: true,
          });
          return { ...assignment, raw };
        } catch (e) {
          console.warn(`CoS ${assignment.label} recommendation failed:`, e.message);
          return null;
        }
      })
    );
    return settled.filter(Boolean);
  }

  function mergeModelProposals(outputs, defaults, max = 16) {
    const merged = [];
    const seen = new Set();
    for (const output of outputs || []) {
      const parsed = parseProposalJson(output.raw, {
        ...defaults,
        source: defaults?.source ? `${defaults.source}:${output.provider}` : output.provider,
      });
      for (const proposal of parsed) {
        const fp = proposal.fingerprint || fingerprint(proposal.agentId, proposal.title);
        if (seen.has(fp)) continue;
        seen.add(fp);
        const who = output.label && output.model ? `${output.label} (${output.model})` : output.label;
        proposal.evidence = [...(proposal.evidence || []), who ? `Proposed by ${who}` : null].filter(Boolean);
        merged.push(proposal);
        if (merged.length >= max) return merged;
      }
    }
    return merged;
  }

  async function proposeWithLlm(inventory, orgSignals, webResearch) {
    if (typeof askAI !== 'function') return [];
    const systemPrompt = `You are the Chief of Staff for a CEO's multi-agent assistant fleet (Lobster Console).
Your job: compare what the fleet already does vs how high-quality executive agents are used in industry, plus org signals, and propose CONCRETE improvements to EXISTING agents.

Rules:
- Prefer improvements that deepen existing agents (Chanakya, Henry, StarkNavigator, Beer Mule, Kandidly, Chief of Staff).
- Do NOT propose brand-new agents here (that is a separate ideation pass).
- Each proposal must be actionable and specific.
- actionType must be one of: "config" (toggle/settings already in product), "process" (ops habit / prompt / cadence), "feature" (new capability that would need engineering).
- For actionType=config, include configPatch as a partial JSON object matching Lobster config keys when possible (briefings.*, travelAgent.*, starkNavigator.*, kandidly.*, chiefOfStaff.*, notion.*).
- Do NOT invent secrets or ask for credentials in proposals.
- Use evidence from org signals and web snippets when provided. Cite hit titles and URLs. If webResearch hits are empty, do not invent web sources.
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
      webResearch: (webResearch || [])
        .filter((w) => w.agentId !== 'new-agent-ideation')
        .map((w) => ({
          agentId: w.agentId,
          query: w.query,
          hits: webHitsForPrompt(w.hits),
        })),
    };

    const outputs = await askAssignedModels(
      `Propose improvements for this agent fleet:\n${JSON.stringify(payload, null, 2)}`,
      systemPrompt,
      { maxTokens: 4096, effort: 'medium', timeoutMs: 120000 }
    );
    return mergeModelProposals(outputs, { source: 'llm' }, 16);
  }

  async function proposeNewAgentsWithLlm(inventory, orgSignals, webResearch) {
    if (typeof askAI !== 'function') return [];
    const existing = (inventory || []).map((a) => `${a.name} (${a.id}): ${a.role}`).join('\n');
    const systemPrompt = `You are the Chief of Staff and product strategist for a CEO who runs multiple companies and already owns a private agent fleet (Lobster Console).

Your job has TWO lanes:
1) new_agent — NEW bots/agents the CEO should CREATE for personal + company efficiency (internal use). Fit multi-company holding / Microsoft 365 / WhatsApp / email workflows. Must NOT duplicate: Chanakya, Henry, StarkNavigator, Beer Mule, Kandidly, Chief of Staff.
2) market_agent — GROUNDBREAKING agents almost nobody ships yet that this CEO could BUILD and RELEASE to market (product opportunity). Be bold but plausible with today's APIs (LLM, Graph, Twilio, calendars, CRM, finance tools). Prefer white space over "another chatbot wrapper".

Rules:
- Propose 3–5 new_agent ideas and 2–4 market_agent ideas.
- actionType must be exactly "new_agent" or "market_agent".
- agentId: use a short kebab slug for the idea (e.g. "deal-radar", "board-pack").
- Include: title, proposedName, audience, problem, rationale, differentiator, goToMarket (for market_agent; for new_agent say how it plugs into Lobster), buildComplexity ("low"|"medium"|"high"), priority, evidence.
- Use org signals (companies, channels, email subjects) and web research when present — invent less when evidence exists. Cite hit titles and URLs. If webResearch hits are empty, do not invent web sources.
- Do NOT invent fake company secrets; keep proposals high-level.
- Output JSON only: { "proposals": [ { "agentId", "title", "proposedName", "actionType", "audience", "problem", "rationale", "differentiator", "goToMarket", "buildComplexity", "priority", "evidence":[string] } ] }`;

    const payload = {
      existingFleet: existing,
      companies: orgSignals.companies || [],
      sampleSubjects: orgSignals.cache?.sampleSubjects || [],
      briefing: orgSignals.briefing,
      webResearch: (webResearch || []).map((w) => ({
        agentId: w.agentId,
        query: w.query,
        hits: webHitsForPrompt(w.hits),
      })),
    };

    const outputs = await askAssignedModels(
      `Invent new agents for this CEO/org (efficiency + market):\n${JSON.stringify(payload, null, 2)}`,
      systemPrompt,
      { maxTokens: 5096, effort: 'high', timeoutMs: 150000 }
    );
    return mergeModelProposals(outputs, { source: 'ideation' }, 16);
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

  function assignReplyCodes(proposals) {
    const actionable = (proposals || []).filter((p) => p.status === 'open' || p.status === 'sent');
    let n = 1;
    for (const p of actionable) {
      p.replyCode = `B${n}`;
      n += 1;
    }
    return actionable;
  }

  function normalizeMatchKey(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function looksLikeProposalTarget(target) {
    const t = String(target || '').trim();
    if (!t || t.length > 100) return false;
    const words = t.split(/\s+/).filter(Boolean);
    if (words.length > 6) return false;
    if (/^(a|an|the|me|us|it|this|that|something|someone|relationship|rapport|bridge|trust)\b/i.test(t)) return false;
    if (/\b(relationship|rapport|consensus|momentum)\b/i.test(t) && words.length <= 3) return false;
    return true;
  }

  /** Parse approve/build intent from WhatsApp or email text. */
  function parseApproveCommand(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const firstLine = raw.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
    const patterns = [
      /^(?:cos\s+)?(?:build|approve|go\s*ahead|green\s*light|ship|implement)\s+(?:on\s+|for\s+)?(.+?)\s*$/i,
      /^(?:yes[,.]?\s+)?(?:build|approve)\s+(.+?)\s*$/i,
      /^build\s*#?\s*([a-z0-9-]{2,80})\s*$/i,
    ];
    for (const re of patterns) {
      const m = firstLine.match(re);
      if (m && m[1]) {
        let target = m[1].trim().replace(/^["'`]+|["'`]+$/g, '');
        target = target.replace(/[.!?]+$/, '').trim();
        if (looksLikeProposalTarget(target)) {
          return { action: 'approve', target };
        }
      }
    }
    // Explicit "Build: Name" / "BUILD B2" in the opening lines (email replies)
    const head = raw.split(/\r?\n/).slice(0, 8).join('\n');
    const inline = head.match(/\b(?:build|approve)\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9 ._-]{0,80})/i)
      || head.match(/\bBUILD\s+(B\d+|[A-Za-z][A-Za-z0-9_-]{1,40})\b/);
    if (inline && inline[1] && looksLikeProposalTarget(inline[1].trim())) {
      return { action: 'approve', target: inline[1].trim().replace(/[.!?]+$/, '') };
    }
    return null;
  }

  function findProposal(store, target) {
    const t = normalizeMatchKey(target);
    if (!t) return null;
    const list = store.proposals || [];
    const codeMatch = t.match(/^b?\s*(\d+)$/) || String(target).trim().match(/^b(\d+)$/i);
    if (codeMatch) {
      const code = `B${codeMatch[1]}`;
      const byCode = list.find((p) => String(p.replyCode || '').toUpperCase() === code.toUpperCase());
      if (byCode) return byCode;
    }
    const upper = String(target).trim().toUpperCase();
    if (/^B\d+$/i.test(upper)) {
      const byCode = list.find((p) => String(p.replyCode || '').toUpperCase() === upper);
      if (byCode) return byCode;
    }
    const scored = list
      .filter((p) => p.status === 'open' || p.status === 'sent' || p.status === 'approved')
      .map((p) => {
        const keys = [p.replyCode, p.proposedName, p.title, p.agentId, p.fingerprint, p.id]
          .filter(Boolean)
          .map(normalizeMatchKey);
        let score = 0;
        for (const k of keys) {
          if (k === t) score = Math.max(score, 100);
          else if (k.startsWith(t) || t.startsWith(k)) score = Math.max(score, 80);
          else if (k.includes(t) || t.includes(k)) score = Math.max(score, 60);
        }
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored[0]?.p || null;
  }

  async function generateBuildBrief(proposal) {
    const name = proposal.proposedName || proposal.title;
    const fallback = [
      `# Build brief: ${name}`,
      '',
      `Type: ${proposal.actionType}`,
      `Agent id: ${proposal.agentId}`,
      proposal.audience ? `Audience: ${proposal.audience}` : '',
      proposal.problem ? `Problem: ${proposal.problem}` : '',
      proposal.rationale ? `Rationale: ${proposal.rationale}` : '',
      proposal.differentiator ? `Differentiator: ${proposal.differentiator}` : '',
      proposal.goToMarket ? `Go-to-market: ${proposal.goToMarket}` : '',
      '',
      'MVP scope:',
      '- Define WhatsApp/email commands and Console tab (if needed)',
      '- Persist state under DATA_DIR',
      '- Wire health check into Chief of Staff',
      '- Ship a thin vertical slice first; expand after CEO uses it for a week',
    ]
      .filter(Boolean)
      .join('\n');

    if (typeof askAI !== 'function') return fallback;
    try {
      const systemPrompt = `You are the Chief of Staff turning an approved idea into a concrete build brief for Lobster Console (React + Express + WhatsApp/email agents).
Write a practical MVP build brief. Do NOT invent API secrets. Prefer Lobster patterns: ConfigDashboard tab, WhatsApp commands, DATA_DIR JSON state, Claude askAI, optional Graph.
Output plain text (markdown ok), max ~900 words, with sections: Goal, User flows, WhatsApp/email commands, Data model, Config flags, MVP milestones (1 week), Out of scope, Risks.`;
      const raw = await askAI(
        `Approved proposal to build:\n${JSON.stringify(proposal, null, 2)}`,
        '',
        { systemPrompt, maxTokens: 3500, effort: 'medium', timeoutMs: 120000 }
      );
      const text = String(raw || '').trim();
      return text.length > 80 ? text.slice(0, 12000) : fallback;
    } catch (e) {
      console.warn('CoS build brief LLM failed:', e.message);
      return fallback;
    }
  }

  /**
   * CEO green-light: apply config upgrades immediately; for feature/new/market agents,
   * generate and store a build brief (does not auto-push code to git).
   */
  async function approveAndBuild(targetOrId, opts = {}) {
    const store = loadStore();
    assignReplyCodes(store.proposals);
    const proposal =
      (opts.id && (store.proposals || []).find((p) => p.id === opts.id)) ||
      findProposal(store, targetOrId);
    if (!proposal) {
      return {
        ok: false,
        error: 'proposal_not_found',
        message: `Could not find an open idea matching "${targetOrId}". Reply "cos invent" or "cos improve" for the latest list, then BUILD <code> or BUILD <name>.`,
      };
    }
    if (proposal.status === 'dismissed') {
      return { ok: false, error: 'dismissed', message: `"${proposal.proposedName || proposal.title}" was dismissed. Run cos invent again if you want it back.` };
    }

    const channel = opts.channel || 'api';
    const at = new Date().toISOString();
    const label = proposal.proposedName || proposal.title;

    // Config upgrades: apply now
    if (proposal.actionType === 'config' && proposal.configPatch && typeof saveConfig === 'function') {
      const cfg0 = (typeof loadConfig === 'function' ? loadConfig() : {}) || {};
      const next = mergeDeep(cfg0, proposal.configPatch);
      saveConfig(next);
      proposal.status = 'applied';
      proposal.appliedAt = at;
      proposal.approvedAt = at;
      proposal.approvedVia = channel;
      store.appliedConfigPatches = [
        ...(store.appliedConfigPatches || []),
        { fingerprint: proposal.fingerprint, title: proposal.title, patch: proposal.configPatch, at, via: channel },
      ].slice(-40);
      saveStore(store);
      return {
        ok: true,
        mode: 'config_applied',
        proposal,
        message: `✅ Applied config for "${label}". Change is live in Lobster config.`,
        brief: null,
      };
    }

    // Everything else: approve + generate build brief
    proposal.status = 'approved';
    proposal.approvedAt = at;
    proposal.approvedVia = channel;
    proposal.buildStatus = 'briefing';
    saveStore(store);

    const brief = await generateBuildBrief(proposal);
    proposal.buildStatus = 'brief_ready';
    proposal.buildBrief = brief;
    proposal.updatedAt = new Date().toISOString();

    const buildRecord = {
      id: `bld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      proposalId: proposal.id,
      fingerprint: proposal.fingerprint,
      actionType: proposal.actionType,
      agentId: proposal.agentId,
      name: label,
      title: proposal.title,
      status: 'brief_ready',
      approvedVia: channel,
      approvedAt: at,
      brief,
      audience: proposal.audience || null,
      problem: proposal.problem || null,
      differentiator: proposal.differentiator || null,
      goToMarket: proposal.goToMarket || null,
      buildComplexity: proposal.buildComplexity || null,
    };
    const builds = [buildRecord, ...(store.builds || loadBuildsFile())].slice(0, 80);
    store.builds = builds;
    saveStore(store);
    saveBuilds(builds);

    const shortBrief = brief.split('\n').slice(0, 12).join('\n');
    const msg =
      proposal.actionType === 'new_agent' || proposal.actionType === 'market_agent'
        ? `✅ Approved "${label}" (${proposal.actionType}). Build brief is ready — full plan emailed/stored. This queues engineering work; CoS does not auto-push code to git.\n\nPreview:\n${shortBrief.slice(0, 700)}`
        : `✅ Approved improvement "${label}". Build brief ready for the existing agent.\n\nPreview:\n${shortBrief.slice(0, 700)}`;

    return { ok: true, mode: 'brief_ready', proposal, build: buildRecord, brief, message: msg };
  }

  function formatApproveWhatsApp(result) {
    if (!result?.ok) return result?.message || 'Approve failed.';
    let msg = result.message || 'Approved.';
    if (msg.length > 1400) msg = msg.slice(0, 1380) + '\n…\nFull brief in Console → Chief of Staff → Approved builds.';
    else msg += '\n\nConsole → Chief of Staff → Approved builds for the full brief.';
    return msg;
  }

  function formatWebResearchLabel(result) {
    if (result?.usedWeb) {
      const hits = result.webHitCount ? ` ${result.webHitCount} hits` : '';
      const viaList = Array.isArray(result.webProviders) && result.webProviders.length
        ? result.webProviders.join(', ')
        : result.webProvider;
      const via = viaList ? ` via ${viaList}` : '';
      return `web${hits}${via}`;
    }
    if (result?.webAttempted) return 'catalog (web research unavailable)';
    return 'catalog';
  }

  function formatImproveWhatsApp(result) {
    const openAll = assignReplyCodes((result.proposals || []).filter((p) => p.status === 'open' || p.status === 'sent'));
    // Persist codes so BUILD B1 works later
    try {
      const store = loadStore();
      const byId = new Map((store.proposals || []).map((p) => [p.id, p]));
      for (const p of openAll) {
        const ex = byId.get(p.id);
        if (ex) ex.replyCode = p.replyCode;
      }
      saveStore(store);
    } catch (_) {}

    const upgrades = openAll.filter((p) => !['new_agent', 'market_agent'].includes(p.actionType)).slice(0, 4);
    const newAgents = openAll.filter((p) => p.actionType === 'new_agent').slice(0, 3);
    const marketAgents = openAll.filter((p) => p.actionType === 'market_agent').slice(0, 3);
    const lines = [
      '👔 Chief of Staff — Improvements & new agents',
      '',
      `Reviewed fleet + ${formatWebResearchLabel(result)} + org${result.ideation ? ' + ideation' : ''}${
        result.modelsUsed?.length ? ` with ${result.modelsUsed.map((row) => row.label).join(', ')}` : ''
      }.`,
    ];
    if (result.applied?.length) {
      lines.push('', 'Applied safe config upgrades:');
      for (const a of result.applied.slice(0, 4)) lines.push(` • ${a.title}`);
    }
    if (upgrades.length) {
      lines.push('', 'Fleet upgrades:');
      for (const p of upgrades) lines.push(`• ${p.replyCode} [${p.priority}] ${p.agentId}: ${p.title}`);
    }
    if (newAgents.length) {
      lines.push('', 'New agents to build (you/company):');
      for (const p of newAgents) {
        const name = p.proposedName || p.title;
        lines.push(`• ${p.replyCode} ${name} — ${(p.problem || p.rationale || '').slice(0, 80)}`);
      }
    }
    if (marketAgents.length) {
      lines.push('', 'Market / groundbreaking ideas:');
      for (const p of marketAgents) {
        const name = p.proposedName || p.title;
        lines.push(`• ${p.replyCode} ${name} — ${(p.differentiator || p.rationale || '').slice(0, 80)}`);
      }
    }
    if (!upgrades.length && !newAgents.length && !marketAgents.length && !result.applied?.length) {
      lines.push('', 'No new open recommendations right now.');
    }
    lines.push('', 'Like one? Reply BUILD B1 (or BUILD <name>). Email works too. "cos invent" / "cos improve" to refresh.');
    let msg = lines.join('\n');
    if (msg.length > 1500) msg = msg.slice(0, 1480) + '\n…';
    return msg;
  }

  function formatImproveEmail(result) {
    const open = assignReplyCodes((result.proposals || []).filter((p) => p.status === 'open' || p.status === 'sent'));
    try {
      const store = loadStore();
      const byId = new Map((store.proposals || []).map((p) => [p.id, p]));
      for (const p of open) {
        const ex = byId.get(p.id);
        if (ex) ex.replyCode = p.replyCode;
      }
      saveStore(store);
    } catch (_) {}

    const lines = [
      'Chief of Staff — Capability improvement & new-agent ideation',
      `At: ${result.at}`,
      `Web research: ${formatWebResearchLabel(result)} | Ideation: ${result.ideation ? 'yes' : 'no'}`,
      '',
      'To green-light an idea, reply to this email (or WhatsApp) with:',
      '  BUILD B1',
      '  BUILD <idea name>',
      '  approve <idea name>',
      'Config upgrades apply immediately. New/market/feature ideas get a full build brief stored in Console → Chief of Staff.',
      '',
    ];
    if (result.applied?.length) {
      lines.push('Applied config upgrades:');
      for (const a of result.applied) lines.push(`- ${a.title}`);
      lines.push('');
    }
    const sections = [
      { label: 'Fleet upgrades', types: ['config', 'process', 'feature'] },
      { label: 'New agents for you / your companies', types: ['new_agent'] },
      { label: 'Groundbreaking market agents to create & release', types: ['market_agent'] },
    ];
    for (const sec of sections) {
      const items = open.filter((p) => sec.types.includes(p.actionType));
      if (!items.length) continue;
      lines.push(`# ${sec.label}`);
      for (const p of items) {
        lines.push(`## ${p.replyCode || ''} ${p.proposedName || p.title}`);
        lines.push(`Reply: BUILD ${p.replyCode || p.proposedName || p.title}`);
        lines.push(`Id: ${p.agentId} | Priority: ${p.priority} | Type: ${p.actionType} | Source: ${p.source}`);
        if (p.audience) lines.push(`Audience: ${p.audience}`);
        if (p.problem) lines.push(`Problem: ${p.problem}`);
        lines.push(p.rationale || '');
        if (p.differentiator) lines.push(`Differentiator: ${p.differentiator}`);
        if (p.goToMarket) lines.push(`Go-to-market: ${p.goToMarket}`);
        if (p.buildComplexity) lines.push(`Build complexity: ${p.buildComplexity}`);
        if (p.evidence?.length) lines.push(`Evidence: ${p.evidence.join(' | ')}`);
        if (p.configPatch) lines.push(`Suggested config patch: ${JSON.stringify(p.configPatch)}`);
        lines.push('');
      }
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
    // Email digests default on. Explicit notifyEmail:false (WhatsApp/Console on-demand) still wins.
    const notifyEmail =
      opts.notifyEmail === true ||
      (opts.notifyEmail !== false && cos.improvementAlertEmail !== false);
    const ideationOnly = opts.ideationOnly === true;
    const runFleetImprove = !ideationOnly && opts.fleetImprove !== false;
    const runIdeation =
      opts.ideation === true ||
      (opts.ideation !== false && cos.ideationEnabled !== false);

    const inventory = buildCapabilityInventory(cfg0);
    const orgSignals = useOrg ? collectOrgSignals(cfg0) : { gaps: [], companies: [], briefing: null, cache: null };
    const webResearchResult = await gatherWebResearch(inventory, useWeb, runIdeation);
    const webResearch = webResearchResult.items || [];
    const webMeta = webResearchResult.meta || {};

    const gapProposals =
      !ideationOnly && runFleetImprove
        ? (orgSignals.gaps || []).map((g) => ({
            ...g,
            fingerprint: fingerprint(g.agentId, g.title),
            evidence: g.evidence || ['Detected from org configuration vs capability catalog'],
          }))
        : [];

    let llmProposals = [];
    if (!ideationOnly && runFleetImprove) {
      try {
        llmProposals = await proposeWithLlm(inventory, orgSignals, webResearch);
      } catch (e) {
        console.warn('CoS improve LLM failed:', e.message);
      }
    }

    let ideationProposals = [];
    if (runIdeation) {
      try {
        ideationProposals = await proposeNewAgentsWithLlm(inventory, orgSignals, webResearch);
      } catch (e) {
        console.warn('CoS new-agent ideation failed:', e.message);
      }
    }

    let store = loadStore();
    store = upsertProposals(store, [...gapProposals, ...llmProposals, ...ideationProposals]);

    const { applied } = applySafeConfigPatches(cfg0, store.proposals, !ideationOnly && autoApply);
    if (applied.length) {
      store.appliedConfigPatches = [
        ...(store.appliedConfigPatches || []),
        ...applied.map((a) => ({ ...a, at: new Date().toISOString() })),
      ].slice(-40);
    }

    store.lastRunAt = new Date().toISOString();
    if (ideationProposals.length) store.lastIdeationAt = store.lastRunAt;
    store.lastWebResearch = {
      at: store.lastRunAt,
      attempted: webMeta.attempted === true,
      used: webMeta.used === true,
      provider: webMeta.provider || null,
      providers: Array.isArray(webMeta.providers) ? webMeta.providers : webMeta.provider ? [webMeta.provider] : [],
      hitCount: webMeta.hitCount || 0,
      queryCount: webMeta.queryCount || 0,
      error: webMeta.error || null,
    };
    saveStore(store);

    const openLike = (p) => p.status === 'open' || p.status === 'sent';
    const result = {
      at: store.lastRunAt,
      usedWeb: webMeta.used === true,
      usedOrg: useOrg,
      ideation: runIdeation,
      webAttempted: webMeta.attempted === true,
      webProvider: webMeta.provider || null,
      webProviders: Array.isArray(webMeta.providers) ? webMeta.providers : webMeta.provider ? [webMeta.provider] : [],
      webHitCount: webMeta.hitCount || 0,
      webQueryCount: webMeta.queryCount || 0,
      webError: webMeta.error || null,
      modelsUsed: currentCosModels(),
      proposals: store.proposals,
      openCount: store.proposals.filter((p) => p.status === 'open').length,
      newAgentCount: store.proposals.filter((p) => openLike(p) && p.actionType === 'new_agent').length,
      marketAgentCount: store.proposals.filter((p) => openLike(p) && p.actionType === 'market_agent').length,
      applied,
      inventory,
      webResearchSummary: (webResearch || []).map((w) => ({
        agentId: w.agentId,
        query: w.query,
        hits: (w.hits || []).length,
        titles: (w.hits || []).slice(0, 3).map((h) => h.title).filter(Boolean),
      })),
    };

    const digestWindowMs = 20 * 60 * 60 * 1000;
    const digestDue = (iso) => {
      const at = iso ? Date.parse(iso) : 0;
      return !at || Number.isNaN(at) || Date.now() - at > digestWindowMs;
    };
    // Track email separately so a recent WhatsApp-only digest cannot block the first email.
    const shouldDigestWa = notifyWa && (opts.forceNotify === true || digestDue(store.lastDigestAt));
    const shouldDigestEmail = notifyEmail && (opts.forceNotify === true || digestDue(store.lastEmailDigestAt));

    const hasIdeas =
      result.openCount > 0 || applied.length || result.newAgentCount || result.marketAgentCount;

    const sendImproveEmail = async (subject, body) => {
      if (typeof sendEmailReply !== 'function' || typeof getAdminEmail !== 'function') {
        console.warn('CoS improve email skipped: mail helpers unavailable');
        return false;
      }
      const to = getAdminEmail();
      if (!to) {
        console.warn('CoS improve email skipped: no admin email configured');
        return false;
      }
      try {
        const emailResult = await sendEmailReply(to, subject, body);
        if (emailResult?.sent) {
          console.log('📧 CoS improve digest emailed');
          return true;
        }
        console.warn('CoS improve email not sent:', emailResult?.reason || 'unknown');
        return false;
      } catch (e) {
        console.warn('CoS improve email failed:', e.message);
        return false;
      }
    };

    if ((shouldDigestWa || shouldDigestEmail) && hasIdeas) {
      let waOk = false;
      let emailOk = false;
      if (shouldDigestWa && twilioReady?.() && typeof sendWhatsApp === 'function') {
        try {
          await sendWhatsApp(formatImproveWhatsApp(result), false);
          waOk = true;
        } catch (e) {
          console.warn('CoS improve WhatsApp failed:', e.message);
        }
      } else if (shouldDigestWa) {
        console.warn('CoS improve WhatsApp skipped: Twilio not ready');
      }
      if (shouldDigestEmail) {
        emailOk = await sendImproveEmail(
          'Chief of Staff — improvements & new agents',
          formatImproveEmail(result)
        );
      }
      if (waOk) store.lastDigestAt = new Date().toISOString();
      if (emailOk) store.lastEmailDigestAt = new Date().toISOString();
      if (waOk || emailOk) {
        for (const p of store.proposals) {
          if (p.status === 'open') p.status = 'sent';
        }
        saveStore(store);
        result.proposals = store.proposals;
      }
    } else if ((shouldDigestWa || shouldDigestEmail) && runIdeation && !hasIdeas) {
      // Heartbeat so a silent empty invent cycle is still visible (LLM miss / no web / disabled askAI).
      const heartbeat =
        '👔 Chief of Staff invent ran, but produced 0 new/market agent ideas this cycle. ' +
        'Reply "cos invent" to force another pass, or check Console → Chief of Staff → Last improve run.';
      let waOk = false;
      let emailOk = false;
      if (shouldDigestWa && twilioReady?.() && typeof sendWhatsApp === 'function') {
        try {
          await sendWhatsApp(heartbeat, false);
          waOk = true;
        } catch (e) {
          console.warn('CoS invent heartbeat WhatsApp failed:', e.message);
        }
      }
      if (shouldDigestEmail) {
        emailOk = await sendImproveEmail('Chief of Staff — invent heartbeat', heartbeat);
      }
      if (waOk) store.lastDigestAt = new Date().toISOString();
      if (emailOk) store.lastEmailDigestAt = new Date().toISOString();
      if (waOk || emailOk) saveStore(store);
      else console.warn('👔 CoS invent: 0 ideas and no digest channel delivered — heartbeat skipped');
      result.heartbeat = true;
    }

    return result;
  }

  return {
    runImprovementCycle,
    formatImproveWhatsApp,
    formatImproveEmail,
    formatApproveWhatsApp,
    parseApproveCommand,
    findProposal,
    approveAndBuild,
    assignReplyCodes,
    loadStore,
    saveStore,
    loadBuildsFile,
    saveBuilds,
    buildCapabilityInventory,
    AGENT_CAPABILITY_CATALOG,
    NEW_AGENT_RESEARCH_QUERIES,
  };
}
