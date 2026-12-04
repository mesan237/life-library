# Life Library

A knowledge and lifestyle improvement app. People capture useful discoveries from everyday learning, check how credible they are against real evidence, and gradually turn a few chosen recommendations into lasting practices.

**Status:** product discovery and architecture. There is no application code yet; `src/` contains only template examples.

## Documentation

| Document | Purpose |
|----------|---------|
| [GLOSSARY.md](GLOSSARY.md) | The project's vocabulary. Read it first. |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Vision and the product decisions confirmed so far |
| [docs/DOMAIN_MODEL.md](docs/DOMAIN_MODEL.md) | How the concepts relate, their lifecycles, and the rules that always hold |
| [docs/adr/](docs/adr/) | Architecture decision records for significant, hard-to-reverse choices |
| [docs/handoffs/](docs/handoffs/) | Exchanges with Product HQ |
| [docs/tickets/](docs/tickets/) | Specs and implementation tickets |
| [AGENTS.md](AGENTS.md) | Conventions for AI coding agents |

## Development

Requires Node 22.

```sh
npm install
npm test           # Vitest
npm run typecheck
```

The stack is not chosen yet; this section will change once it is.
