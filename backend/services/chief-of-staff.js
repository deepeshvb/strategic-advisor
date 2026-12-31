/**
 * Chief of Staff — oversees Chanakya, Henry, StarkNavigator, Beer Mule, Kandidly,
 * and core platform health. Reports issues and runs safe remediations.
 */
import fs from 'fs';
import path from 'path';

/** Rank for overall rollup. "disabled" is ignored (idle agents must not make the fleet look down). */
const STATUS_RANK = { disabled: -1, ok: 0, warn: 1, fail: 2 };

export function createChiefOfStaff(deps) {
  const {
    dataDir,
    loadConfig,
    getRssMB,
    getCachedChannelData,
    hasChannelCachePayload,
    channelDataCacheAgeSec,
    channelCacheRefreshInFlight,
    refreshChannelDataCache,
    loadBriefingMemory,
    briefingSnapshotHealth,
    twilioReady,
    claudeReady,
    emailReady,
    dashboardAuthRequired,
    isCloud,
    readBeerMuleState,
    companiesConfigured,
    starkStockApiReady,
    channelCacheMaxAgeMs = 45 * 60 * 1000,
  } = deps;

  const STATE_PATH = path.join(dataDir, 'chief-of-staff-state.json');

  function loadState() {
    try {
      if (!fs.existsSync(STATE_PATH)) return { lastAlertKeys: [], lastRunAt: null, lastReport: null };
      return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    } catch {
      return { lastAlertKeys: [], lastRunAt: null, lastReport: null };
    }
  }

  function saveState(state) {
    try {
      fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
    } catch (e) {
      console.warn('Chief of Staff state save failed:', e.message);
    }
  }

  function issue(agentId, severity, code, message, remediation = null) {
    return { agentId, severity, code, message, remediation };
  }

  async function checkPlatform(cfg) {
    const issues = [];
    const remediations = [];
    if (!twilioReady()) issues.push(issue('platform', 'fail', 'twilio', 'Twilio not configured — WhatsApp/voice will fail'));
    if (!claudeReady()) issues.push(issue('platform', 'fail', 'llm', 'No cloud LLM configured — AI replies and briefs will fail. Set a Claude, Grok, OpenAI, or Gemini API key.'));
    if (!emailReady()) issues.push(issue('platform', 'warn', 'email', 'Email (SendGrid/SMTP) not configured — briefings/alerts by email unavailable'));
    if (isCloud && !dashboardAuthRequired()) {
      issues.push(issue('platform', 'fail', 'dashboard_auth', 'DASHBOARD_ACCESS_TOKEN not set — Config API is publicly writable'));
    }
    const rss = getRssMB();
    if (rss >= 1400) {
      issues.push(issue('platform', 'fail', 'rss_critical', `RSS memory ${rss}MB is critically high — risk of OOM / skipped Graph pulls`));
    } else if (rss >= 1000) {
      issues.push(issue('platform', 'warn', 'rss_high', `RSS memory ${rss}MB is elevated`));
    }
    const worst = issues.some((i) => i.severity === 'fail') ? 'fail' : issues.length ? 'warn' : 'ok';
    return {
      id: 'platform',
      name: 'Platform',
      status: worst,
      summary: worst === 'ok' ? `Core services healthy (rss=${rss}MB)` : `${issues.length} platform issue(s)`,
      issues,
      remediations,
      meta: { rssMB: rss },
    };
  }

  async function checkChanakya(cfg) {
    const issues = [];
    const remediations = [];
    const briefsOn = (cfg?.briefings?.frequency || 'daily') !== 'off';
    if (!briefsOn) {
      return {
        id: 'chanakya',
        name: 'Chanakya',
        status: 'disabled',
        summary: 'Scheduled briefings off',
        issues: [],
        remediations: [],
      };
    }
    if (!companiesConfigured()) {
      issues.push(issue('chanakya', 'fail', 'companies', 'No companies/channels configured for Graph monitoring'));
    }
    const mem = loadBriefingMemory();
    const snap = briefingSnapshotHealth();
    // Distinguish never-filled vs aged: getCachedChannelData() used to null out at max age,
    // so "cache_old" was unreachable and every aged cache looked "empty/stale".
    const hasPayload = typeof hasChannelCachePayload === 'function'
      ? !!hasChannelCachePayload()
      : !!getCachedChannelData();
    const cacheServable = !!getCachedChannelData();
    const ageSec = channelDataCacheAgeSec();
    const ageMs = ageSec != null ? ageSec * 1000 : null;
    if (!hasPayload) {
      if (channelCacheRefreshInFlight?.()) {
        issues.push(issue('chanakya', 'warn', 'cache_refreshing', 'Channel cache is warming up (refresh in progress)', 'refresh_cache'));
      } else {
        issues.push(issue('chanakya', 'warn', 'cache_cold', 'Channel cache is empty — person queries may be slow or thin until refresh succeeds', 'refresh_cache'));
      }
      remediations.push({ code: 'refresh_cache', label: 'Refresh lean channel cache' });
    } else if (ageMs != null && ageMs > channelCacheMaxAgeMs) {
      issues.push(issue(
        'chanakya',
        'warn',
        'cache_old',
        `Channel cache age ${Math.round(ageSec / 60)}m is older than the ${Math.round(channelCacheMaxAgeMs / 60000)}m freshness target${cacheServable ? ' (still servable)' : ''}`,
        'refresh_cache'
      ));
      remediations.push({ code: 'refresh_cache', label: 'Refresh lean channel cache' });
    }
    if (mem?.lastBriefingAt) {
      const ageH = (Date.now() - Date.parse(mem.lastBriefingAt)) / 3600000;
      if (ageH > 36) {
        issues.push(issue('chanakya', 'warn', 'brief_stale', `Last successful briefing was ${ageH.toFixed(1)}h ago`));
      }
      const scope = mem.lastScope || {};
      if (scope.mailboxesScanned != null && scope.mailboxesScanned < 80) {
        issues.push(issue('chanakya', 'fail', 'brief_thin', `Last briefing only covered ${scope.mailboxesScanned} mailboxes (expect ≥80)`));
      }
    } else {
      issues.push(issue('chanakya', 'warn', 'brief_never', 'No briefing memory yet — morning/evening brief may not have completed'));
    }
    if (!snap?.ready) {
      issues.push(issue('chanakya', 'warn', 'snapshot_missing', 'No full briefing channel snapshot on disk — thin-pull fallback unavailable'));
    }
    if (cfg?.briefings?.meetingPrepEnabled === false) {
      issues.push(issue('chanakya', 'warn', 'meeting_prep_off', 'Meeting prep is disabled'));
    }
    const worst = issues.some((i) => i.severity === 'fail') ? 'fail' : issues.length ? 'warn' : 'ok';
    return {
      id: 'chanakya',
      name: 'Chanakya',
      status: worst,
      summary:
        worst === 'ok'
          ? `Briefings + meeting prep healthy${mem?.lastScope?.mailboxesScanned ? ` (last scan ${mem.lastScope.mailboxesScanned} mailboxes)` : ''}`
          : `${issues.length} Chanakya issue(s)`,
      issues,
      remediations,
      meta: {
        lastBriefingAt: mem?.lastBriefingAt || null,
        lastScope: mem?.lastScope || null,
        snapshotReady: !!snap?.ready,
        cacheAgeSec: ageSec,
      },
    };
  }

  async function checkHenry(cfg) {
    const enabled = cfg?.travelAgent?.enabled === true;
    if (!enabled) {
      return { id: 'henry', name: 'Henry', status: 'disabled', summary: 'Disabled', issues: [], remediations: [] };
    }
    const issues = [];
    if (cfg?.travelAgent?.priceMonitorEnabled && !(cfg?.travelAgent?.amadeusApiKey || process.env.AMADEUS_API_KEY)) {
      issues.push(issue('henry', 'warn', 'amadeus', 'Price monitor on but Amadeus API key missing'));
    }
    if (cfg?.travelAgent?.reminderCallsEnabled === true && !twilioReady()) {
      issues.push(issue('henry', 'fail', 'reminders_twilio', 'Henry reminder calls enabled but Twilio is not configured'));
    }
    const worst = issues.some((i) => i.severity === 'fail') ? 'fail' : issues.length ? 'warn' : 'ok';
    return {
      id: 'henry',
      name: 'Henry',
      status: worst,
      summary: worst === 'ok' ? 'Travel agent enabled' : `${issues.length} Henry issue(s)`,
      issues,
      remediations: [],
    };
  }

  async function checkStark(cfg) {
    const enabled = cfg?.starkNavigator?.enabled === true;
    if (!enabled) {
      return { id: 'stark', name: 'StarkNavigator', status: 'disabled', summary: 'Disabled', issues: [], remediations: [] };
    }
    const issues = [];
    const hasStockKey =
      (typeof starkStockApiReady === 'function' && starkStockApiReady()) ||
      !!(String(process.env.ALPHA_VANTAGE_API_KEY || process.env.STARK_STOCK_API_KEY || '').trim());
    if (!hasStockKey) {
      issues.push(issue('stark', 'warn', 'alpha_vantage', 'No Alpha Vantage key — stock scans use mock data. Set ALPHA_VANTAGE_API_KEY on Render (backend service) or paste it in Lobster Console → StarkNavigator.'));
    }
    if (!String(cfg?.starkNavigator?.criteria || '').trim()) {
      issues.push(issue('stark', 'warn', 'criteria', 'Investment criteria are empty'));
    }
    if (cfg?.starkNavigator?.dailyScheduleEnabled !== true) {
      issues.push(issue('stark', 'warn', 'schedule_off', 'Daily morning stock digest schedule is off'));
    }
    const worst = issues.some((i) => i.severity === 'fail') ? 'fail' : issues.length ? 'warn' : 'ok';
    return {
      id: 'stark',
      name: 'StarkNavigator',
      status: worst,
      summary: worst === 'ok' ? 'Enabled; morning digest configured' : `${issues.length} StarkNavigator issue(s)`,
      issues,
      remediations: [],
    };
  }

  async function checkBeerMule() {
    let state;
    try {
      state = readBeerMuleState();
    } catch {
      return { id: 'beer-mule', name: 'Beer Mule', status: 'disabled', summary: 'No state', issues: [], remediations: [] };
    }
    const hunts = (state?.hunts || []).filter((h) => h.enabled);
    if (!hunts.length) {
      return { id: 'beer-mule', name: 'Beer Mule', status: 'disabled', summary: 'No enabled hunts', issues: [], remediations: [] };
    }
    const issues = [];
    const lastPoll = state.lastPollAt ? Date.parse(state.lastPollAt) : NaN;
    if (!Number.isFinite(lastPoll)) {
      issues.push(issue('beer-mule', 'warn', 'never_polled', 'Enabled hunts but no successful poll recorded yet'));
    } else {
      const ageH = (Date.now() - lastPoll) / 3600000;
      if (ageH > 26) issues.push(issue('beer-mule', 'warn', 'poll_stale', `Last Beer Mule poll was ${ageH.toFixed(1)}h ago`));
    }
    const worst = issues.length ? 'warn' : 'ok';
    return {
      id: 'beer-mule',
      name: 'Beer Mule',
      status: worst,
      summary: worst === 'ok' ? `${hunts.length} hunt(s) active` : `${issues.length} Beer Mule issue(s)`,
      issues,
      remediations: [],
      meta: { hunts: hunts.length, lastPollAt: state.lastPollAt || null },
    };
  }

  async function checkKandidly(cfg) {
    const enabled = cfg?.kandidly?.enabled === true;
    if (!enabled) {
      return { id: 'kandidly', name: 'Kandidly', status: 'disabled', summary: 'Disabled', issues: [], remediations: [] };
    }
    const issues = [];
    if (!claudeReady()) issues.push(issue('kandidly', 'fail', 'llm', 'Kandidly needs a cloud LLM configured'));
    const worst = issues.length ? 'fail' : 'ok';
    return {
      id: 'kandidly',
      name: 'Kandidly',
      status: worst,
      summary: worst === 'ok' ? 'Hiring screener enabled' : 'Kandidly cannot run without LLM',
      issues,
      remediations: [],
    };
  }

  async function applyRemediations(agents) {
    const applied = [];
    const codes = new Set();
    for (const a of agents) {
      for (const r of a.remediations || []) codes.add(r.code);
    }
    if (codes.has('refresh_cache') && typeof refreshChannelDataCache === 'function') {
      try {
        console.log('👔 Chief of Staff: refreshing channel cache…');
        const result = await refreshChannelDataCache();
        const ready = typeof hasChannelCachePayload === 'function'
          ? !!hasChannelCachePayload()
          : !!getCachedChannelData();
        const ageSec = channelDataCacheAgeSec();
        const reason = result && typeof result === 'object' ? result.reason : null;
        const ok = ready && (result?.ok !== false);
        let detail;
        if (ok) {
          const parts = [`Channel cache warm (age ${ageSec != null ? `${ageSec}s` : 'fresh'})`];
          if (result?.mailboxes != null) parts.push(`${result.mailboxes} mailbox(es)`);
          if (reason && reason !== 'refreshed') parts.push(reason);
          detail = parts.join(' — ');
        } else if (reason === 'graph_timeout') {
          detail = 'Cache refresh timed out waiting for Graph — check Azure credentials / Graph permissions, or retry when the tenant is less busy';
        } else if (reason && String(reason).startsWith('skipped_memory_pressure')) {
          detail = `Cache refresh skipped due to memory pressure (${reason})`;
        } else if (reason && String(reason).includes('No channels configured')) {
          detail = 'Cache refresh found no configured channels — save companies/Azure credentials in Lobster Console → General';
        } else if (reason) {
          detail = `Cache still empty after refresh (${reason})`;
        } else {
          detail = 'Cache refresh finished but cache still empty (Graph timeout, credentials, or memory pressure)';
        }
        applied.push({ code: 'refresh_cache', ok, detail });
      } catch (e) {
        applied.push({ code: 'refresh_cache', ok: false, detail: e.message });
      }
    }
    return applied;
  }

  async function runCheck({ remediate = true } = {}) {
    const cfg = loadConfig() || {};
    let agents = await Promise.all([
      checkPlatform(cfg),
      checkChanakya(cfg),
      checkHenry(cfg),
      checkStark(cfg),
      checkBeerMule(),
      checkKandidly(cfg),
    ]);
    let remediationsApplied = [];
    if (remediate) remediationsApplied = await applyRemediations(agents);

    // Re-evaluate agents whose remediations may have cleared the issue (e.g. cache refresh).
    if (remediationsApplied.some((r) => r.code === 'refresh_cache')) {
      const refreshed = await checkChanakya(cfg);
      agents = agents.map((a) => (a.id === 'chanakya' ? refreshed : a));
    }

    const openIssues = agents.flatMap((a) => a.issues || []);
    const overall = agents.reduce((worst, a) => {
      if (a.status === 'disabled') return worst;
      return (STATUS_RANK[a.status] ?? 0) > (STATUS_RANK[worst] ?? 0) ? a.status : worst;
    }, 'ok');
    const report = {
      at: new Date().toISOString(),
      overall,
      agents,
      openIssues,
      remediationsApplied,
    };

    const state = loadState();
    state.lastRunAt = report.at;
    state.lastReport = {
      overall: report.overall,
      agentSummaries: agents.map((a) => ({ id: a.id, name: a.name, status: a.status, summary: a.summary })),
      issueCount: openIssues.length,
      remediationsApplied,
    };
    saveState(state);
    return report;
  }

  function formatWhatsAppReport(report) {
    const icon = { ok: '✅', warn: '⚠️', fail: '❌', disabled: '💤' };
    const lines = [
      `👔 Chief of Staff — ${icon[report.overall] || '•'} ${String(report.overall).toUpperCase()}`,
      '',
    ];
    for (const a of report.agents) {
      lines.push(`${icon[a.status] || '•'} ${a.name}: ${a.summary}`);
      for (const iss of (a.issues || []).slice(0, 3)) {
        lines.push(`   • [${iss.severity}] ${iss.message}`);
      }
    }
    if (report.remediationsApplied?.length) {
      lines.push('', 'Remediations:');
      for (const r of report.remediationsApplied) {
        lines.push(` • ${r.code}: ${r.ok ? 'ok' : 'failed'} — ${r.detail}`);
      }
    }
    lines.push('', 'Reply "cos" anytime for a fresh check. "cos fix" forces remediations.');
    return lines.join('\n');
  }

  /** Alert only on new fail/warn codes since last alert. */
  function diffNewAlertKeys(report, previousKeys = []) {
    const prev = new Set(previousKeys || []);
    const keys = (report.openIssues || [])
      .filter((i) => i.severity === 'fail' || i.severity === 'warn')
      .map((i) => `${i.agentId}:${i.code}:${i.severity}`);
    const fresh = keys.filter((k) => !prev.has(k));
    return { keys, fresh };
  }

  function markAlertsSent(keys) {
    const state = loadState();
    state.lastAlertKeys = [...new Set(keys)].slice(-200);
    state.lastAlertAt = new Date().toISOString();
    saveState(state);
  }

  return {
    runCheck,
    formatWhatsAppReport,
    diffNewAlertKeys,
    markAlertsSent,
    loadState,
  };
}
