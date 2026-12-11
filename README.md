# geo-site-auditor

**Zero-dependency Node.js (>=18) 14-point GEO (Generative Engine Optimization) & AI Crawler readiness auditor CLI.**

Check whether ChatGPT Search (`OAI-SearchBot` / `GPTBot`), Claude (`ClaudeBot` / `anthropic-ai`), Perplexity (`PerplexityBot`), and Google (`Googlebot` / `Google-Extended`) can discover, parse, and cite your site—offline or in CI with **zero `npm` dependencies**.

---

## Try It Free Online (Zero Install)

Want to test a URL right in your browser? Run the hosted version at **[viralplaybooks.com/tools/geo-audit.html](https://viralplaybooks.com/tools/geo-audit.html?utm_source=github&utm_medium=oss&utm_campaign=geo_site_auditor)**.

---

## CLI Quick Start

```bash
# Audit any live URL across all 14 weighted GEO criteria (Node >= 18)
node ./bin/geo-audit.mjs https://viralplaybooks.com/builders.html

# Output structured JSON for CI or coding agents
node ./bin/geo-audit.mjs https://example.com --timeout 10000 --json
```

---

## 14 Checks Scored (0–100)

1. `/robots.txt` reachability (`5 pts`)
2. AI Crawler Access Policy (`GPTBot`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `anthropic-ai`) (`15 pts`)
3. `/llms.txt` discovery file, structure & pricing/product clarity (`12 pts`)
4. `/llms-full.txt` full context file (`8 pts`)
5. `/sitemap.xml` validity & `<loc>` URL count (`10 pts`)
6. HTML `<title>` tag (`4 pts`)
7. Meta description (`4 pts`)
8. Canonical `<link>` (`4 pts`)
9. OpenGraph & Twitter Card tags (`4 pts`)
10. `<html lang>` attribute (`3 pts`)
11. `hreflang` alternates (`2 pts`)
12. Single `<h1>` & heading hierarchy (`7 pts`)
13. JSON-LD structured data (`FAQPage`, `Product`, `Organization`, `SoftwareApplication`, `Offer`) (`12 pts`)
14. Extractable plain-text ratio & word density (`10 pts`)

---

## Examples & Related Guides

- Starter examples: [`examples/robots.txt.example`](./examples/robots.txt.example) and [`examples/llms.txt.example`](./examples/llms.txt.example)
- Complete Guide: [llms.txt & AI Crawler Guide + Templates](https://viralplaybooks.com/guides/llms-txt-guide-and-template.html?utm_source=github&utm_medium=oss&utm_campaign=geo_site_auditor)
- Full GEO Engine Playbook + 30 Outreach Scripts ($19): [AI Builder Hub · Kit 05](https://viralplaybooks.com/builders.html?utm_source=github&utm_medium=oss&utm_campaign=geo_site_auditor)

Maintained by [Playbook Lab](https://viralplaybooks.com/tools/geo-audit.html?utm_source=github&utm_medium=oss&utm_campaign=geo_site_auditor) (Cortex Systems Limited). Licensed under MIT.
