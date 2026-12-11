#!/usr/bin/env node

/**
 * 05-geo-site-auditor.mjs
 * Zero-dependency Node.js (>=18) CLI for deterministic GEO (Generative Engine Optimization)
 * and AI Crawler readiness auditing.
 *
 * Usage:
 *   node 05-geo-site-auditor.mjs https://example.com
 *   node 05-geo-site-auditor.mjs https://example.com --timeout 10000 --json
 *   node 05-geo-site-auditor.mjs --help
 */

import { basename } from 'node:path';

const DEFAULT_TIMEOUT_MS = 10000;
const USER_AGENT = 'GEO-Site-Auditor/1.0 (+https://viralplaybooks.com; zero-dep-cli)';

const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ClaudeBot',
  'PerplexityBot',
  'Google-Extended',
  'anthropic-ai',
];

const TARGET_SCHEMA_TYPES = [
  'FAQPage',
  'Product',
  'Organization',
  'SoftwareApplication',
  'Offer',
];

function printHelp() {
  const script = basename(process.argv[1] || '05-geo-site-auditor.mjs');
  console.log(`GEO & AI Crawler Site Auditor (Node.js >= 18, zero dependencies)

Usage:
  node ${script} <url> [options]

Arguments:
  <url>                 Target website URL (e.g., https://example.com)

Options:
  --json                Output full structured audit report as JSON
  --timeout <ms>        Per-request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})
  --help, -h            Show this help message and exit

Checks Performed (Weighted 0-100 Score):
  1. /robots.txt        HTTP 200, rules for GPTBot, OAI-SearchBot, ClaudeBot,
                        PerplexityBot, Google-Extended, anthropic-ai, Disallow: / check
  2. /llms.txt &        Existence (non-HTML), byte size, heading/link structure,
     /llms-full.txt     product and pricing clarity
  3. /sitemap.xml       HTTP 200, valid XML root, <loc> URL count
  4. Target HTML Page   <title>, meta description, canonical, OpenGraph/Twitter tags,
                        <html lang>, single <h1> & heading hierarchy, JSON-LD schemas
                        (FAQPage, Product, Organization, SoftwareApplication, Offer),
                        hreflang alternates, and extractable plain-text ratio

Examples:
  node ${script} https://viralplaybooks.com
  node ${script} https://viralplaybooks.com --timeout 8000 --json
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let urlArg = null;
  let json = false;
  let timeout = DEFAULT_TIMEOUT_MS;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--timeout') {
      const next = args[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --timeout (expected positive integer ms).');
      }
      timeout = parseTimeout(next);
      i++;
    } else if (arg.startsWith('--timeout=')) {
      timeout = parseTimeout(arg.slice('--timeout='.length));
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!urlArg) {
      urlArg = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return { urlArg, json, timeout, help };
}

function parseTimeout(raw) {
  const val = Number(raw);
  if (!Number.isFinite(val) || !Number.isInteger(val) || val <= 0) {
    throw new Error(`Invalid --timeout value "${raw}": must be a positive integer in milliseconds.`);
  }
  return val;
}

function normalizeTargetUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}": only http and https are supported.`);
  }
  return parsed;
}

async function fetchResource(url, timeoutMs, accept = '*/*') {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
      },
    });
    const text = await res.text();
    const durationMs = Date.now() - startedAt;
    const contentType = res.headers.get('content-type') || '';
    return {
      ok: true,
      requestedUrl: url,
      finalUrl: res.url || url,
      redirected: Boolean(res.redirected),
      status: res.status,
      statusText: res.statusText,
      contentType,
      durationMs,
      byteLength: Buffer.byteLength(text, 'utf8'),
      body: text,
      error: null,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const isTimeout = err?.name === 'AbortError' || err?.name === 'TimeoutError';
    const causeMsg = err?.cause?.code ? `${err.cause.code}: ${err.cause.message || ''}` : '';
    const message = isTimeout
      ? `Request timed out after ${timeoutMs}ms`
      : [err?.message || 'Network error', causeMsg].filter(Boolean).join(' (') + (causeMsg ? ')' : '');

    return {
      ok: false,
      requestedUrl: url,
      finalUrl: url,
      redirected: false,
      status: null,
      statusText: null,
      contentType: '',
      durationMs,
      byteLength: 0,
      body: '',
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

function looksLikeHtml(res) {
  const ct = (res.contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  const head = (res.body || '').trimStart().slice(0, 300).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    '#39': "'",
    nbsp: ' ',
    mdash: '\u2014',
    ndash: '\u2013',
    hellip: '\u2026',
    copy: '\u00A9',
    reg: '\u00AE',
  };
  return str
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    })
    .replace(/&([a-z0-9#]+);/gi, (full, key) => named[key.toLowerCase()] ?? full);
}

function parseAttributes(attrString) {
  const attrs = {};
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = re.exec(attrString)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(rawVal).trim();
  }
  return attrs;
}

function extractTags(html, tagName) {
  const results = [];
  const re = new RegExp(`<${tagName}\\b([^>]*)>`, 'gi');
  let match;
  while ((match = re.exec(html)) !== null) {
    results.push(parseAttributes(match[1] || ''));
  }
  return results;
}

function stripNonContentHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
}

/* -------------------- 1. robots.txt Audit -------------------- */

function parseRobotsTxt(body) {
  const lines = body.split(/\r?\n/);
  const groups = [];
  const sitemaps = [];
  let currentGroup = null;

  for (const rawLine of lines) {
    const noComment = rawLine.replace(/#.*$/, '').trim();
    if (!noComment) continue;

    const colonIdx = noComment.indexOf(':');
    if (colonIdx === -1) continue;

    const directive = noComment.slice(0, colonIdx).trim().toLowerCase();
    const value = noComment.slice(colonIdx + 1).trim();

    if (directive === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }

    if (directive === 'user-agent') {
      if (!currentGroup || currentGroup.hasRules) {
        currentGroup = { userAgents: [], allow: [], disallow: [], hasRules: false };
        groups.push(currentGroup);
      }
      if (value) currentGroup.userAgents.push(value);
      continue;
    }

    if (!currentGroup) continue;

    if (directive === 'allow') {
      currentGroup.allow.push(value);
      currentGroup.hasRules = true;
    } else if (directive === 'disallow') {
      currentGroup.disallow.push(value);
      currentGroup.hasRules = true;
    }
  }

  return { groups, sitemaps };
}

function evaluateBotPolicy(botName, groups) {
  const botLower = botName.toLowerCase();
  const exactGroups = groups.filter((g) =>
    g.userAgents.some((ua) => ua.toLowerCase() === botLower)
  );
  const wildcardGroups = groups.filter((g) => g.userAgents.includes('*'));

  const activeGroups = exactGroups.length > 0 ? exactGroups : wildcardGroups;
  const source = exactGroups.length > 0 ? 'explicit' : wildcardGroups.length > 0 ? 'wildcard' : 'none';

  const allows = activeGroups.flatMap((g) => g.allow);
  const disallows = activeGroups.flatMap((g) => g.disallow).filter((d) => d !== '');

  const hasRootDisallow = disallows.some((d) => d === '/');
  const hasRootAllow = allows.some((a) => a === '/');

  let state = 'allowed';
  if (hasRootDisallow && !hasRootAllow) {
    state = 'blocked';
  } else if (hasRootDisallow && hasRootAllow) {
    state = 'partial';
  } else if (disallows.length > 0) {
    state = 'partial';
  }

  return {
    bot: botName,
    source,
    state,
    allow: allows,
    disallow: disallows,
    accidentalRootDisallow: hasRootDisallow && !hasRootAllow,
  };
}

function auditRobots(robotsRes) {
  const checks = [];

  if (!robotsRes.ok) {
    checks.push(
      makeCheck(
        'robots_txt_presence',
        '/robots.txt Reachability',
        5,
        'fail',
        0,
        `Failed to fetch /robots.txt: ${robotsRes.error}`,
        { url: robotsRes.requestedUrl, error: robotsRes.error },
        'Ensure /robots.txt is served over HTTPS with HTTP 200 and responds within the timeout.'
      )
    );
    checks.push(
      makeCheck(
        'ai_crawlers_access',
        'AI Crawler Access Policy',
        15,
        'fail',
        0,
        'Cannot verify AI crawler directives because /robots.txt could not be fetched.',
        { bots: [] },
        `Publish a /robots.txt that explicitly allows ${AI_CRAWLERS.join(', ')} with "Allow: /".`
      )
    );
    return { checks, sitemaps: [] };
  }

  const isHtml = looksLikeHtml(robotsRes);
  const is200 = robotsRes.status === 200 && !isHtml;

  if (!is200) {
    const reason = isHtml
      ? `HTTP ${robotsRes.status} returned HTML instead of plain text`
      : `HTTP ${robotsRes.status} ${robotsRes.statusText || ''}`.trim();
    checks.push(
      makeCheck(
        'robots_txt_presence',
        '/robots.txt Reachability',
        5,
        'fail',
        0,
        `/robots.txt did not return valid plain text (${reason}).`,
        { url: robotsRes.finalUrl, status: robotsRes.status, contentType: robotsRes.contentType },
        'Serve a plain-text /robots.txt returning HTTP 200 (Content-Type: text/plain) instead of a 404 or SPA HTML fallback.'
      )
    );
    checks.push(
      makeCheck(
        'ai_crawlers_access',
        'AI Crawler Access Policy',
        15,
        'warn',
        5,
        'No valid /robots.txt found; AI crawlers fall back to implicit allow, but explicit signals are missing.',
        { bots: AI_CRAWLERS.map((b) => ({ bot: b, source: 'none', state: 'implicit-allow' })) },
        `Create /robots.txt with explicit User-agent rules allowing ${AI_CRAWLERS.join(', ')} and a Sitemap directive.`
      )
    );
    return { checks, sitemaps: [] };
  }

  const parsed = parseRobotsTxt(robotsRes.body);
  checks.push(
    makeCheck(
      'robots_txt_presence',
      '/robots.txt Reachability',
      5,
      'pass',
      5,
      `HTTP 200 (${robotsRes.byteLength} bytes, ${parsed.groups.length} rule group(s), ${parsed.sitemaps.length} Sitemap directive(s)).`,
      {
        url: robotsRes.finalUrl,
        status: robotsRes.status,
        byteLength: robotsRes.byteLength,
        groupCount: parsed.groups.length,
        sitemaps: parsed.sitemaps,
      },
      null
    )
  );

  const wildcardGroup = parsed.groups.find((g) => g.userAgents.includes('*'));
  const wildcardRootBlock = Boolean(
    wildcardGroup &&
      wildcardGroup.disallow.some((d) => d === '/') &&
      !wildcardGroup.allow.some((a) => a === '/')
  );

  const botPolicies = AI_CRAWLERS.map((bot) => evaluateBotPolicy(bot, parsed.groups));
  const blockedBots = botPolicies.filter((b) => b.state === 'blocked');
  const partialBots = botPolicies.filter((b) => b.state === 'partial');
  const explicitAllowedBots = botPolicies.filter((b) => b.source === 'explicit' && b.state === 'allowed');

  let status = 'pass';
  let score = 15;
  let summary = '';
  let remediation = null;

  if (blockedBots.length > 0 || wildcardRootBlock) {
    status = 'fail';
    score = 0;
    const blockedNames = blockedBots.map((b) => b.bot);
    summary = wildcardRootBlock
      ? `Accidental "Disallow: /" detected on User-agent: * (blocks ${blockedNames.length}/6 AI bots unless explicitly overridden).`
      : `Blocked AI crawlers via Disallow: /: ${blockedNames.join(', ')}.`;
    remediation = `Remove accidental "Disallow: /" rules blocking ${blockedNames.join(', ')} (or User-agent: *) and add explicit "Allow: /" rules for AI search crawlers.`;
  } else if (explicitAllowedBots.length === AI_CRAWLERS.length && partialBots.length === 0) {
    status = 'pass';
    score = 15;
    summary = `All ${AI_CRAWLERS.length} key AI crawlers are explicitly allowed with no Disallow: / blocks.`;
  } else if (partialBots.length > 0 || explicitAllowedBots.length > 0) {
    status = explicitAllowedBots.length >= 4 && partialBots.length === 0 ? 'pass' : 'warn';
    score = status === 'pass' ? 14 : 10;
    const missingExplicit = botPolicies.filter((b) => b.source !== 'explicit').map((b) => b.bot);
    summary = `${explicitAllowedBots.length}/${AI_CRAWLERS.length} AI crawlers explicitly listed; ${
      partialBots.length > 0 ? `${partialBots.length} have partial Disallow paths` : 'others rely on wildcard/implicit allow'
    }.`;
    if (status === 'warn') {
      remediation = `Add explicit User-agent blocks with "Allow: /" for: ${missingExplicit.join(', ') || partialBots.map((b) => b.bot).join(', ')}.`;
    }
  } else {
    status = 'warn';
    score = 9;
    summary = `No "Disallow: /" block found, but none of the ${AI_CRAWLERS.length} target AI crawlers are explicitly configured in /robots.txt.`;
    remediation = `Add explicit User-agent rules ("Allow: /") for ${AI_CRAWLERS.join(', ')} to signal clear AI indexing intent.`;
  }

  checks.push(
    makeCheck(
      'ai_crawlers_access',
      'AI Crawler Access Policy',
      15,
      status,
      score,
      summary,
      {
        wildcardRootDisallow: wildcardRootBlock,
        bots: botPolicies,
      },
      remediation
    )
  );

  return { checks, sitemaps: parsed.sitemaps };
}

/* -------------------- 2. llms.txt & llms-full.txt Audit -------------------- */

function analyzeLlmsContent(body, isFull) {
  const headings = [...body.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => m[1].trim());
  const h1Count = [...body.matchAll(/^#\s+.+$/gm)].length;
  const markdownLinks = [...body.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/g)].map(
    (m) => ({ text: m[1].trim(), url: m[2].trim() })
  );
  const bareUrls = [...body.matchAll(/(?<!\()https?:\/\/[^\s)>]+/g)].map((m) => m[0]);
  const hasBlockquoteSummary = /^>\s+\S+/m.test(body);

  const hasPricingNumbers = /(\$|€|£|USD|EUR|GBP)\s?\d+|\d+\s?(USD|EUR|GBP|\/mo|\/month|\/year)/i.test(body);
  const hasPricingTerms = /\b(pricing|price|plans?|tier|free|pro|starter|enterprise|bundle|license|buy|checkout)\b/i.test(body);
  const hasProductTerms = /\b(product|features?|overview|about|docs|documentation|playbook|guide|tool|platform|solution|faq)\b/i.test(body);

  let clarity = 'low';
  if (hasPricingNumbers && hasProductTerms) {
    clarity = 'high';
  } else if ((hasPricingTerms || hasPricingNumbers) && hasProductTerms) {
    clarity = 'medium';
  }

  const byteLength = Buffer.byteLength(body, 'utf8');
  const minBytes = isFull ? 800 : 150;

  return {
    byteLength,
    meetsMinSize: byteLength >= minBytes,
    minExpectedBytes: minBytes,
    headingCount: headings.length,
    h1Count,
    hasBlockquoteSummary,
    linkCount: markdownLinks.length,
    bareUrlCount: bareUrls.length,
    hasPricingNumbers,
    hasPricingTerms,
    hasProductTerms,
    productPricingClarity: clarity,
    sampleHeadings: headings.slice(0, 6),
  };
}

function auditLlmsFile(res, path, id, label, weight, isFull) {
  if (!res.ok) {
    return makeCheck(
      id,
      label,
      weight,
      'fail',
      0,
      `Failed to fetch ${path}: ${res.error}`,
      { url: res.requestedUrl, exists: false, error: res.error },
      `Create and publish ${path} at the site root following the llmstxt.org Markdown specification.`
    );
  }

  if (res.status !== 200 || looksLikeHtml(res)) {
    const reason = looksLikeHtml(res)
      ? `HTTP ${res.status} returned HTML fallback (soft 404)`
      : `HTTP ${res.status}`;
    return makeCheck(
      id,
      label,
      weight,
      'fail',
      0,
      `${path} not available (${reason}).`,
      { url: res.finalUrl, exists: false, status: res.status, soft404Html: looksLikeHtml(res) },
      `Publish a static plain-text/Markdown ${path} returning HTTP 200 with an H1 title, summary blockquote, structured links, and clear product/pricing info.`
    );
  }

  const metrics = analyzeLlmsContent(res.body, isFull);
  const issues = [];
  if (!metrics.meetsMinSize) {
    issues.push(`content is short (${metrics.byteLength} bytes < ${metrics.minExpectedBytes} bytes)`);
  }
  if (metrics.headingCount === 0 || metrics.h1Count === 0) {
    issues.push('missing Markdown headings (# H1 / ## sections)');
  }
  if (metrics.linkCount === 0 && metrics.bareUrlCount === 0) {
    issues.push('no structured links found');
  }
  if (metrics.productPricingClarity === 'low') {
    issues.push('low product/pricing clarity (missing explicit pricing/offer details)');
  } else if (metrics.productPricingClarity === 'medium') {
    issues.push('pricing mentions lack concrete numeric figures (e.g. $XX)');
  }

  let status = 'pass';
  let score = weight;
  if (issues.length >= 2 || (metrics.headingCount === 0 && metrics.linkCount === 0)) {
    status = 'warn';
    score = Math.round(weight * 0.45);
  } else if (issues.length === 1) {
    status = 'warn';
    score = Math.round(weight * 0.75);
  }

  const summary =
    `HTTP 200 (${metrics.byteLength} bytes, ${metrics.headingCount} heading(s), ${metrics.linkCount} markdown link(s), ` +
    `product/pricing clarity: ${metrics.productPricingClarity}).`;

  return makeCheck(
    id,
    label,
    weight,
    status,
    score,
    summary,
    { url: res.finalUrl, exists: true, status: res.status, ...metrics },
    issues.length > 0 ? `Improve ${path}: ${issues.join('; ')}.` : null
  );
}

/* -------------------- 3. sitemap.xml Audit -------------------- */

function parseSitemapXml(body) {
  const isUrlset = /<urlset\b/i.test(body) && /<\/urlset>/i.test(body);
  const isSitemapIndex = /<sitemapindex\b/i.test(body) && /<\/sitemapindex>/i.test(body);
  const locs = [...body.matchAll(/<loc>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+))\s*<\/loc>/gi)].map(
    (m) => (m[1] ?? m[2] ?? '').trim()
  ).filter(Boolean);

  return {
    validXml: isUrlset || isSitemapIndex,
    type: isSitemapIndex ? 'sitemapindex' : isUrlset ? 'urlset' : 'unknown',
    locCount: locs.length,
    sampleLocs: locs.slice(0, 5),
  };
}

function auditSitemap(sitemapRes, robotsSitemaps) {
  const weight = 10;
  if (!sitemapRes.ok) {
    return makeCheck(
      'sitemap_xml',
      '/sitemap.xml Validity & URLs',
      weight,
      'fail',
      0,
      `Failed to fetch /sitemap.xml: ${sitemapRes.error}`,
      { url: sitemapRes.requestedUrl, error: sitemapRes.error, robotsSitemaps },
      'Publish a valid XML sitemap at /sitemap.xml and reference it in /robots.txt.'
    );
  }

  if (sitemapRes.status !== 200 || looksLikeHtml(sitemapRes)) {
    const reason = looksLikeHtml(sitemapRes)
      ? `HTTP ${sitemapRes.status} returned HTML instead of XML`
      : `HTTP ${sitemapRes.status}`;
    return makeCheck(
      'sitemap_xml',
      '/sitemap.xml Validity & URLs',
      weight,
      'fail',
      0,
      `/sitemap.xml unavailable (${reason}).`,
      { url: sitemapRes.finalUrl, status: sitemapRes.status, robotsSitemaps },
      'Serve an XML sitemap (application/xml or text/xml) at /sitemap.xml containing <urlset> and <loc> entries.'
    );
  }

  const parsed = parseSitemapXml(sitemapRes.body);
  if (!parsed.validXml) {
    return makeCheck(
      'sitemap_xml',
      '/sitemap.xml Validity & URLs',
      weight,
      'fail',
      0,
      `/sitemap.xml returned HTTP 200 but lacks valid <urlset> or <sitemapindex> XML root tags.`,
      { url: sitemapRes.finalUrl, status: sitemapRes.status, ...parsed, robotsSitemaps },
      'Fix /sitemap.xml so it outputs well-formed XML with <urlset> (or <sitemapindex>) and <loc> URLs.'
    );
  }

  if (parsed.locCount === 0) {
    return makeCheck(
      'sitemap_xml',
      '/sitemap.xml Validity & URLs',
      weight,
      'warn',
      4,
      `Valid XML (${parsed.type}), but 0 <loc> URLs were found.`,
      { url: sitemapRes.finalUrl, status: sitemapRes.status, ...parsed, robotsSitemaps },
      'Populate /sitemap.xml with canonical <url><loc>...</loc></url> entries for all indexable pages.'
    );
  }

  return makeCheck(
    'sitemap_xml',
    '/sitemap.xml Validity & URLs',
    weight,
    'pass',
    weight,
    `HTTP 200, valid ${parsed.type} XML with ${parsed.locCount} <loc> URL(s).`,
    { url: sitemapRes.finalUrl, status: sitemapRes.status, byteLength: sitemapRes.byteLength, ...parsed, robotsSitemaps },
    null
  );
}

/* -------------------- 4. Target HTML Page Audit -------------------- */

function collectSchemaTypes(node, found) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, found);
    return;
  }
  const t = node['@type'];
  if (typeof t === 'string' && t.trim()) {
    found.add(t.trim());
  } else if (Array.isArray(t)) {
    for (const entry of t) {
      if (typeof entry === 'string' && entry.trim()) found.add(entry.trim());
    }
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectSchemaTypes(val, found);
  }
}

function analyzeHtmlPage(html, finalUrl) {
  const htmlBytes = Buffer.byteLength(html, 'utf8');

  // <title>
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  // <meta> tags
  const metas = extractTags(html, 'meta');
  const descMeta = metas.find((m) => (m.name || '').toLowerCase() === 'description');
  const metaDescription = descMeta?.content || '';

  const ogTags = {};
  const twitterTags = {};
  for (const m of metas) {
    const prop = (m.property || m.name || '').toLowerCase();
    if (prop.startsWith('og:') && m.content) ogTags[prop] = m.content;
    if (prop.startsWith('twitter:') && m.content) twitterTags[prop] = m.content;
  }

  // <link> tags
  const links = extractTags(html, 'link');
  const canonicalTag = links.find((l) =>
    (l.rel || '').toLowerCase().split(/\s+/).includes('canonical')
  );
  const canonicalHref = canonicalTag?.href || '';

  const hreflangTags = links
    .filter(
      (l) =>
        (l.rel || '').toLowerCase().split(/\s+/).includes('alternate') &&
        Boolean(l.hreflang)
    )
    .map((l) => ({ hreflang: l.hreflang, href: l.href || '' }));

  // <html lang>
  const htmlTags = extractTags(html, 'html');
  const htmlLang = htmlTags[0]?.lang || '';

  // Clean body HTML for headings & plain text extraction
  const cleanedHtml = stripNonContentHtml(html);

  // Headings h1..h6
  const headings = [];
  const headingRe = /<(h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let hMatch;
  while ((hMatch = headingRe.exec(cleanedHtml)) !== null) {
    const level = Number(hMatch[1].slice(1));
    const text = decodeHtmlEntities(hMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    headings.push({ level, text });
  }
  const h1s = headings.filter((h) => h.level === 1);
  const skippedLevels = [];
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].level - headings[i - 1].level > 1) {
      skippedLevels.push(`H${headings[i - 1].level}->H${headings[i].level}`);
    }
  }

  // JSON-LD
  const jsonLdBlocks = [];
  const jsonLdErrors = [];
  const detectedTypesSet = new Set();
  const ldRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let sMatch;
  while ((sMatch = ldRe.exec(html)) !== null) {
    const attrs = parseAttributes(sMatch[1] || '');
    if ((attrs.type || '').toLowerCase() !== 'application/ld+json') continue;
    const rawJson = (sMatch[2] || '').trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      jsonLdBlocks.push(parsed);
      collectSchemaTypes(parsed, detectedTypesSet);
    } catch (err) {
      jsonLdErrors.push(err.message);
    }
  }

  // Plain-text ratio
  const bodyMatch = cleanedHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const contentRegion = bodyMatch ? bodyMatch[1] : cleanedHtml;
  const plainText = decodeHtmlEntities(
    contentRegion
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
  const plainTextBytes = Buffer.byteLength(plainText, 'utf8');
  const plainTextRatio = htmlBytes > 0 ? plainTextBytes / htmlBytes : 0;
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return {
    finalUrl,
    htmlBytes,
    title,
    metaDescription,
    canonicalHref,
    ogTags,
    twitterTags,
    htmlLang,
    hreflangTags,
    headings,
    h1Count: h1s.length,
    h1Texts: h1s.map((h) => h.text),
    skippedLevels: [...new Set(skippedLevels)],
    jsonLdCount: jsonLdBlocks.length,
    jsonLdErrors,
    detectedSchemaTypes: [...detectedTypesSet],
    plainTextBytes,
    plainTextRatio,
    wordCount,
  };
}

function auditHtmlPage(pageRes) {
  if (!pageRes.ok || pageRes.status >= 400 || !pageRes.body) {
    const errDetail = pageRes.error || `HTTP ${pageRes.status} ${pageRes.statusText || ''}`.trim();
    const failedIds = [
      ['title_tag', 'HTML <title> Tag', 4, 'Ensure target URL returns HTTP 200 HTML with a descriptive <title> (30-65 chars).'],
      ['meta_description', 'Meta Description', 4, 'Add a <meta name="description" content="..."> (70-160 chars) once the page is reachable.'],
      ['canonical_link', 'Canonical Link', 4, 'Add <link rel="canonical" href="..."> on the live page.'],
      ['social_meta', 'OpenGraph & Twitter Tags', 4, 'Add og:title, og:description, og:image, og:url and twitter:card tags.'],
      ['html_lang', '<html lang> Attribute', 3, 'Set <html lang="en"> (or appropriate BCP-47 language tag).'],
      ['hreflang_alternates', 'hreflang Alternates', 2, 'Add <link rel="alternate" hreflang="..."> tags if serving multiple locales.'],
      ['heading_hierarchy', 'Single <h1> & Heading Hierarchy', 7, 'Use exactly one <h1> and sequential <h2>/<h3> headings.'],
      ['json_ld_schema', 'JSON-LD Structured Data', 12, `Add JSON-LD schema blocks (${TARGET_SCHEMA_TYPES.join(', ')}).`],
      ['plain_text_ratio', 'Extractable Plain-Text Ratio', 10, 'Ensure target page serves SSR/static HTML content readable without client-side JS.'],
    ];
    return {
      fetchMeta: {
        reachable: false,
        requestedUrl: pageRes.requestedUrl,
        finalUrl: pageRes.finalUrl,
        status: pageRes.status,
        durationMs: pageRes.durationMs,
        error: errDetail,
      },
      checks: failedIds.map(([id, label, weight, tip]) =>
        makeCheck(id, label, weight, 'fail', 0, `Target page unreachable (${errDetail}).`, {}, tip)
      ),
    };
  }

  const m = analyzeHtmlPage(pageRes.body, pageRes.finalUrl);
  const checks = [];

  // 1. <title> (4 pts)
  if (!m.title) {
    checks.push(
      makeCheck('title_tag', 'HTML <title> Tag', 4, 'fail', 0, 'Missing or empty <title> tag.', { title: '' },
        'Add a concise, entity-rich <title> tag (30-65 characters) describing the brand and primary offer.')
    );
  } else if (m.title.length >= 15 && m.title.length <= 70) {
    checks.push(
      makeCheck('title_tag', 'HTML <title> Tag', 4, 'pass', 4, `Present (${m.title.length} chars): "${m.title}"`,
        { title: m.title, length: m.title.length }, null)
    );
  } else {
    checks.push(
      makeCheck('title_tag', 'HTML <title> Tag', 4, 'warn', 2,
        `Present (${m.title.length} chars, ideal 15-70): "${m.title}"`,
        { title: m.title, length: m.title.length },
        m.title.length < 15
          ? 'Expand <title> to 30-65 characters with clear category + value proposition.'
          : 'Trim <title> under 65-70 characters to avoid truncation in search and AI citations.')
    );
  }

  // 2. <meta name="description"> (4 pts)
  if (!m.metaDescription) {
    checks.push(
      makeCheck('meta_description', 'Meta Description', 4, 'fail', 0, 'Missing <meta name="description"> tag.',
        { description: '' },
        'Add <meta name="description" content="..."> (70-160 characters) summarizing who the product is for and what it does.')
    );
  } else if (m.metaDescription.length >= 50 && m.metaDescription.length <= 170) {
    checks.push(
      makeCheck('meta_description', 'Meta Description', 4, 'pass', 4,
        `Present (${m.metaDescription.length} chars).`,
        { description: m.metaDescription, length: m.metaDescription.length }, null)
    );
  } else {
    checks.push(
      makeCheck('meta_description', 'Meta Description', 4, 'warn', 2,
        `Present (${m.metaDescription.length} chars; ideal 50-170).`,
        { description: m.metaDescription, length: m.metaDescription.length },
        'Adjust <meta name="description"> to 70-160 characters for clean snippet extraction.')
    );
  }

  // 3. <link rel="canonical"> (4 pts)
  let canonicalValid = false;
  if (m.canonicalHref) {
    try {
      const resolved = new URL(m.canonicalHref, pageRes.finalUrl);
      canonicalValid = resolved.protocol === 'http:' || resolved.protocol === 'https:';
    } catch {
      canonicalValid = false;
    }
  }
  if (!m.canonicalHref) {
    checks.push(
      makeCheck('canonical_link', 'Canonical Link', 4, 'fail', 0, 'Missing <link rel="canonical"> tag.',
        { canonical: null },
        `Add <link rel="canonical" href="${pageRes.finalUrl}"> in <head> to prevent duplicate-URL dilution.`)
    );
  } else if (!canonicalValid) {
    checks.push(
      makeCheck('canonical_link', 'Canonical Link', 4, 'warn', 1, `Invalid canonical URL "${m.canonicalHref}".`,
        { canonical: m.canonicalHref },
        `Replace with an absolute canonical URL, e.g. <link rel="canonical" href="${pageRes.finalUrl}">.`)
    );
  } else {
    checks.push(
      makeCheck('canonical_link', 'Canonical Link', 4, 'pass', 4, `Present: ${m.canonicalHref}`,
        { canonical: m.canonicalHref }, null)
    );
  }

  // 4. OpenGraph & Twitter tags (4 pts)
  const requiredOg = ['og:title', 'og:description', 'og:image', 'og:url'];
  const presentOg = requiredOg.filter((k) => Boolean(m.ogTags[k]));
  const hasTwitterCard = Boolean(m.twitterTags['twitter:card']);
  const twitterCount = Object.keys(m.twitterTags).length;

  if (presentOg.length === requiredOg.length && hasTwitterCard) {
    checks.push(
      makeCheck('social_meta', 'OpenGraph & Twitter Tags', 4, 'pass', 4,
        `Complete OpenGraph (${Object.keys(m.ogTags).length} tags) and Twitter (${twitterCount} tags, card=${m.twitterTags['twitter:card']}).`,
        { ogTags: m.ogTags, twitterTags: m.twitterTags }, null)
    );
  } else if (presentOg.length > 0 || twitterCount > 0) {
    const missingOg = requiredOg.filter((k) => !m.ogTags[k]);
    checks.push(
      makeCheck('social_meta', 'OpenGraph & Twitter Tags', 4, 'warn', 2,
        `Partial social metadata: ${presentOg.length}/${requiredOg.length} core OG tags, ${twitterCount} Twitter tag(s).`,
        { ogTags: m.ogTags, twitterTags: m.twitterTags, missingOg },
        `Add missing social meta tags: ${[...missingOg, ...(hasTwitterCard ? [] : ['twitter:card'])].join(', ')}.`)
    );
  } else {
    checks.push(
      makeCheck('social_meta', 'OpenGraph & Twitter Tags', 4, 'fail', 0,
        'No OpenGraph or Twitter meta tags found.',
        { ogTags: {}, twitterTags: {} },
        'Add og:title, og:description, og:type, og:url, og:image, and twitter:card="summary_large_image".')
    );
  }

  // 5. <html lang> (3 pts)
  if (m.htmlLang) {
    checks.push(
      makeCheck('html_lang', '<html lang> Attribute', 3, 'pass', 3,
        `Present: lang="${m.htmlLang}"`,
        { lang: m.htmlLang }, null)
    );
  } else {
    checks.push(
      makeCheck('html_lang', '<html lang> Attribute', 3, 'fail', 0,
        'Missing lang attribute on <html> element.',
        { lang: null },
        'Add <html lang="en"> (or your primary BCP-47 locale) so crawlers and LLMs identify page language accurately.')
    );
  }

  // 6. hreflang alternates (2 pts)
  if (m.hreflangTags.length > 0) {
    const hasXDefault = m.hreflangTags.some((t) => t.hreflang.toLowerCase() === 'x-default');
    checks.push(
      makeCheck(
        'hreflang_alternates',
        'hreflang Alternates',
        2,
        hasXDefault ? 'pass' : 'warn',
        hasXDefault ? 2 : 1,
        `Found ${m.hreflangTags.length} hreflang alternate(s): ${m.hreflangTags.map((t) => t.hreflang).join(', ')}.`,
        { hreflangCount: m.hreflangTags.length, alternates: m.hreflangTags, hasXDefault },
        hasXDefault ? null : 'Add <link rel="alternate" hreflang="x-default" href="..."> as a fallback locale.'
      )
    );
  } else {
    checks.push(
      makeCheck(
        'hreflang_alternates',
        'hreflang Alternates',
        2,
        'warn',
        1,
        'No <link rel="alternate" hreflang="..."> tags found (acceptable for single-language sites, recommended if serving multiple locales).',
        { hreflangCount: 0, alternates: [] },
        `If supporting multiple languages or regions, add hreflang alternates including x-default (e.g. <link rel="alternate" hreflang="${m.htmlLang || 'en'}" href="${pageRes.finalUrl}">).`
      )
    );
  }

  // 7. Single <h1> & Heading Hierarchy (7 pts)
  if (m.h1Count === 1 && m.skippedLevels.length === 0 && m.headings.length >= 2) {
    checks.push(
      makeCheck('heading_hierarchy', 'Single <h1> & Heading Hierarchy', 7, 'pass', 7,
        `Single <h1> ("${m.h1Texts[0].slice(0, 60)}") with clean hierarchy across ${m.headings.length} headings.`,
        { h1Count: m.h1Count, h1Texts: m.h1Texts, totalHeadings: m.headings.length, skippedLevels: [] },
        null)
    );
  } else if (m.h1Count === 1) {
    const notes = [];
    if (m.skippedLevels.length > 0) notes.push(`skipped heading levels (${m.skippedLevels.join(', ')})`);
    if (m.headings.length < 2) notes.push('no supporting <h2>/<h3> subheadings');
    checks.push(
      makeCheck('heading_hierarchy', 'Single <h1> & Heading Hierarchy', 7, 'warn', 4,
        `Single <h1> present, but ${notes.join(' and ')}.`,
        { h1Count: m.h1Count, h1Texts: m.h1Texts, totalHeadings: m.headings.length, skippedLevels: m.skippedLevels },
        'Structure content with sequential <h2> and <h3> headings beneath the single <h1> without skipping levels.')
    );
  } else {
    const issue = m.h1Count === 0 ? 'No <h1> element found' : `Found ${m.h1Count} <h1> elements (expected exactly 1)`;
    checks.push(
      makeCheck('heading_hierarchy', 'Single <h1> & Heading Hierarchy', 7, 'fail', 0,
        `${issue}.`,
        { h1Count: m.h1Count, h1Texts: m.h1Texts, totalHeadings: m.headings.length, skippedLevels: m.skippedLevels },
        'Use exactly one descriptive <h1> for the primary page topic and sequential <h2>/<h3> tags for sections.')
    );
  }

  // 8. JSON-LD Structured Data (12 pts)
  const matchedTargets = TARGET_SCHEMA_TYPES.filter((t) => m.detectedSchemaTypes.includes(t));
  const missingTargets = TARGET_SCHEMA_TYPES.filter((t) => !m.detectedSchemaTypes.includes(t));

  if (m.jsonLdCount === 0 && m.jsonLdErrors.length === 0) {
    checks.push(
      makeCheck('json_ld_schema', 'JSON-LD Structured Data', 12, 'fail', 0,
        'No <script type="application/ld+json"> blocks found.',
        { jsonLdCount: 0, detectedTypes: [], matchedTargetTypes: [], missingTargetTypes: TARGET_SCHEMA_TYPES },
        `Add valid JSON-LD schema markup covering relevant entities (${TARGET_SCHEMA_TYPES.join(', ')}).`)
    );
  } else if (m.jsonLdErrors.length > 0 && matchedTargets.length === 0) {
    checks.push(
      makeCheck('json_ld_schema', 'JSON-LD Structured Data', 12, 'fail', 0,
        `Found JSON-LD block(s) with parse error(s): ${m.jsonLdErrors.join('; ')}.`,
        { jsonLdCount: m.jsonLdCount, errors: m.jsonLdErrors, detectedTypes: m.detectedSchemaTypes },
        'Fix invalid JSON syntax inside <script type="application/ld+json"> and include Organization, Product/SoftwareApplication, Offer, and FAQPage.')
    );
  } else {
    const ratio = matchedTargets.length / TARGET_SCHEMA_TYPES.length;
    let status = 'warn';
    let score = Math.max(4, Math.round(12 * ratio));
    if (matchedTargets.length >= 3 && m.jsonLdErrors.length === 0) {
      status = 'pass';
      score = matchedTargets.length >= 4 ? 12 : 10;
    } else if (matchedTargets.length === 0 && m.detectedSchemaTypes.length > 0) {
      score = 4;
    }

    const summary =
      `${m.jsonLdCount} valid JSON-LD block(s); detected types: [${m.detectedSchemaTypes.join(', ') || 'none'}]; ` +
      `target GEO types matched (${matchedTargets.length}/${TARGET_SCHEMA_TYPES.length}): [${matchedTargets.join(', ') || 'none'}].`;

    checks.push(
      makeCheck(
        'json_ld_schema',
        'JSON-LD Structured Data',
        12,
        status,
        score,
        summary,
        {
          jsonLdCount: m.jsonLdCount,
          errors: m.jsonLdErrors,
          detectedTypes: m.detectedSchemaTypes,
          matchedTargetTypes: matchedTargets,
          missingTargetTypes: missingTargets,
        },
        missingTargets.length > 0 && status !== 'pass'
          ? `Add JSON-LD schema types for stronger LLM entity grounding: ${missingTargets.join(', ')}.`
          : m.jsonLdErrors.length > 0
            ? `Fix malformed JSON-LD block: ${m.jsonLdErrors.join('; ')}`
            : null
      )
    );
  }

  // 9. Extractable Plain-Text Ratio (10 pts)
  const pct = (m.plainTextRatio * 100).toFixed(1);
  if (m.plainTextRatio >= 0.12 && m.wordCount >= 120) {
    checks.push(
      makeCheck('plain_text_ratio', 'Extractable Plain-Text Ratio', 10, 'pass', 10,
        `${pct}% extractable text (${m.plainTextBytes} / ${m.htmlBytes} bytes, ~${m.wordCount} words).`,
        {
          plainTextBytes: m.plainTextBytes,
          htmlBytes: m.htmlBytes,
          ratio: Number(m.plainTextRatio.toFixed(4)),
          wordCount: m.wordCount,
        },
        null)
    );
  } else if (m.plainTextRatio >= 0.04 && m.wordCount >= 40) {
    checks.push(
      makeCheck('plain_text_ratio', 'Extractable Plain-Text Ratio', 10, 'warn', 5,
        `Low extractable text ratio: ${pct}% (${m.plainTextBytes} / ${m.htmlBytes} bytes, ~${m.wordCount} words).`,
        {
          plainTextBytes: m.plainTextBytes,
          htmlBytes: m.htmlBytes,
          ratio: Number(m.plainTextRatio.toFixed(4)),
          wordCount: m.wordCount,
        },
        'Reduce inline scripts/markup bloat or render more factual product copy directly in server HTML (>=12% plain-text ratio and >=120 words).')
    );
  } else {
    checks.push(
      makeCheck('plain_text_ratio', 'Extractable Plain-Text Ratio', 10, 'fail', 0,
        `Critically low extractable text: ${pct}% (${m.plainTextBytes} / ${m.htmlBytes} bytes, ~${m.wordCount} words) — likely client-rendered SPA shell.`,
        {
          plainTextBytes: m.plainTextBytes,
          htmlBytes: m.htmlBytes,
          ratio: Number(m.plainTextRatio.toFixed(4)),
          wordCount: m.wordCount,
        },
        'Pre-render or server-side render core copy, headings, pricing, and FAQs so AI crawlers that skip JavaScript can extract content.')
    );
  }

  return {
    fetchMeta: {
      reachable: true,
      requestedUrl: pageRes.requestedUrl,
      finalUrl: pageRes.finalUrl,
      redirected: pageRes.redirected,
      status: pageRes.status,
      contentType: pageRes.contentType,
      durationMs: pageRes.durationMs,
      htmlBytes: m.htmlBytes,
    },
    checks,
  };
}

function makeCheck(id, name, weight, status, score, summary, details, remediation) {
  return {
    id,
    name,
    status, // 'pass' | 'warn' | 'fail'
    score,
    maxScore: weight,
    summary,
    remediation: remediation || null,
    details,
  };
}

function getGrade(score) {
  if (score >= 90) return 'A (GEO-Ready)';
  if (score >= 75) return 'B (Good Foundation)';
  if (score >= 55) return 'C (Needs Optimization)';
  if (score >= 35) return 'D (Significant Gaps)';
  return 'F (AI-Invisible / Critical)';
}

function renderHumanReport(report) {
  const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
  const c = {
    reset: useColor ? '\x1b[0m' : '',
    bold: useColor ? '\x1b[1m' : '',
    dim: useColor ? '\x1b[2m' : '',
    green: useColor ? '\x1b[32m' : '',
    yellow: useColor ? '\x1b[33m' : '',
    red: useColor ? '\x1b[31m' : '',
    cyan: useColor ? '\x1b[36m' : '',
  };

  const badge = (status) => {
    if (status === 'pass') return `${c.green}[PASS]${c.reset}`;
    if (status === 'warn') return `${c.yellow}[WARN]${c.reset}`;
    return `${c.red}[FAIL]${c.reset}`;
  };

  const lines = [];
  lines.push(`${c.bold}GEO & AI Crawler Site Audit${c.reset}`);
  lines.push(`${c.dim}${'='.repeat(64)}${c.reset}`);
  lines.push(`Target URL : ${report.targetUrl}`);
  if (report.targetPage.finalUrl && report.targetPage.finalUrl !== report.targetUrl) {
    lines.push(`Final URL  : ${report.targetPage.finalUrl} (redirected)`);
  }
  lines.push(`Origin     : ${report.origin}`);
  lines.push(`Timestamp  : ${report.timestamp}`);
  lines.push(
    `GEO Score  : ${c.bold}${report.score} / ${report.maxScore}${c.reset}  —  ${report.grade}`
  );
  lines.push(
    `Summary    : ${report.summary.pass} pass | ${report.summary.warn} warn | ${report.summary.fail} fail`
  );
  lines.push('');

  lines.push(`${c.bold}Check Breakdown${c.reset}`);
  lines.push(`${c.dim}${'-'.repeat(64)}${c.reset}`);

  for (const chk of report.checks) {
    lines.push(`${badge(chk.status)} ${c.bold}${chk.name}${c.reset} (${chk.score}/${chk.maxScore} pts)`);
    lines.push(`       ${chk.summary}`);
    if (chk.id === 'ai_crawlers_access' && Array.isArray(chk.details?.bots) && chk.details.bots.length > 0) {
      const botSummary = chk.details.bots
        .map((b) => `${b.bot}:${b.state}(${b.source})`)
        .join(', ');
      lines.push(`       ${c.dim}Bots: ${botSummary}${c.reset}`);
    }
    if (chk.remediation) {
      lines.push(`       ${c.cyan}Fix:${c.reset} ${chk.remediation}`);
    }
  }

  if (report.remediations.length > 0) {
    lines.push('');
    lines.push(`${c.bold}Prioritized Remediation Checklist${c.reset}`);
    lines.push(`${c.dim}${'-'.repeat(64)}${c.reset}`);
    report.remediations.forEach((item, idx) => {
      lines.push(`${idx + 1}. [${item.status.toUpperCase()} -${item.lostPoints} pts] ${item.check}: ${item.tip}`);
    });
  }

  console.log(lines.join('\n'));
}

async function runAudit(targetUrlObj, timeoutMs) {
  const origin = targetUrlObj.origin;
  const targetUrl = targetUrlObj.href;

  const [robotsRes, llmsRes, llmsFullRes, sitemapRes, pageRes] = await Promise.all([
    fetchResource(`${origin}/robots.txt`, timeoutMs, 'text/plain,*/*'),
    fetchResource(`${origin}/llms.txt`, timeoutMs, 'text/plain,text/markdown,*/*'),
    fetchResource(`${origin}/llms-full.txt`, timeoutMs, 'text/plain,text/markdown,*/*'),
    fetchResource(`${origin}/sitemap.xml`, timeoutMs, 'application/xml,text/xml,*/*'),
    fetchResource(targetUrl, timeoutMs, 'text/html,application/xhtml+xml,*/*'),
  ]);

  const { checks: robotsChecks, sitemaps: robotsSitemaps } = auditRobots(robotsRes);
  const llmsCheck = auditLlmsFile(llmsRes, '/llms.txt', 'llms_txt', '/llms.txt Discovery File', 12, false);
  const llmsFullCheck = auditLlmsFile(
    llmsFullRes,
    '/llms-full.txt',
    'llms_full_txt',
    '/llms-full.txt Full Context File',
    8,
    true
  );
  const sitemapCheck = auditSitemap(sitemapRes, robotsSitemaps);
  const { fetchMeta, checks: htmlChecks } = auditHtmlPage(pageRes);

  const checks = [...robotsChecks, llmsCheck, llmsFullCheck, sitemapCheck, ...htmlChecks];
  const score = checks.reduce((sum, ch) => sum + ch.score, 0);
  const maxScore = checks.reduce((sum, ch) => sum + ch.maxScore, 0);

  const summary = {
    pass: checks.filter((c) => c.status === 'pass').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    fail: checks.filter((c) => c.status === 'fail').length,
  };

  const remediations = checks
    .filter((c) => c.remediation && c.status !== 'pass')
    .map((c) => ({
      id: c.id,
      check: c.name,
      status: c.status,
      lostPoints: c.maxScore - c.score,
      tip: c.remediation,
    }))
    .sort((a, b) => b.lostPoints - a.lostPoints);

  return {
    auditor: '05-geo-site-auditor',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    targetUrl,
    origin,
    timeoutMs,
    score,
    maxScore,
    grade: getGrade(score),
    summary,
    targetPage: fetchMeta,
    checks,
    remediations,
  };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    console.error('Run with --help for usage.');
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (!opts.urlArg) {
    console.error('Error: Missing required <url> argument.');
    console.error('Run with --help for usage.');
    process.exit(1);
  }

  let targetUrlObj;
  try {
    targetUrlObj = normalizeTargetUrl(opts.urlArg);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  const report = await runAudit(targetUrlObj, opts.timeout);

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    renderHumanReport(report);
  }
}

main().catch((err) => {
  console.error(`Unexpected fatal error: ${err?.message || err}`);
  process.exit(1);
});
