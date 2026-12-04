# Research

Technology research reports, written 2026-12-04 by research agents working from primary sources. The decisions taken from them are in `docs/adr/` and `docs/ARCHITECTURE.md`; read these reports for the evidence behind those decisions.

| Report | Covers |
|---|---|
| [ai-and-evidence-apis.md](ai-and-evidence-apis.md) | LLM providers (free tiers, training on user data, prices, spending caps), AI SDKs, scholarly and web search APIs |
| [backend-hosting-data.md](backend-hosting-data.md) | Laravel, TypeScript/Node, and Supabase; Postgres; hosting regions; email; backups |
| [frontend-pwa-extraction.md](frontend-pwa-extraction.md) | Bundle sizes, PWA platform support, extracting content from articles, YouTube, and PDFs |

## Verification notes

The claims the decisions depend on were checked again against official sources on 2026-12-04:

- **Claude Haiku 5.5 pricing** of USD 0.10 / 0.50 per million tokens is confirmed. The reports leave out one point: requests over 100K tokens are charged USD 0.50 / 2.50.
- **Laravel Cloud Postgres regions**: confirmed that there is no Canadian region.
- **Laravel Cloud's 90-second limit on Flex queue jobs** is accurate, but the backend report gives it too much weight. Each step of the AI chain takes seconds, so the limit would not have ruled Laravel out.
- **Fly Managed Postgres**: the USD 4/month Developer plan and the Toronto region are confirmed. Backup retention is still undocumented. Johannesburg has app servers but no Managed Postgres.
- **YouTube captions download** requires permission to edit the video's captions. Confirmed.

Prices and terms change. Check them again before any spending decision.
