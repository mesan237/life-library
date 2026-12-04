# Life Library

A knowledge and lifestyle improvement app. People capture useful discoveries from everyday learning, check how credible they are against real evidence, and gradually turn a few chosen recommendations into lasting practices.

**Status:** M1 (Knowledge Foundation) is specified; implementation has not started. `src/` contains only template examples.

## Documentation

| Document | Purpose |
|----------|---------|
| [GLOSSARY.md](GLOSSARY.md) | The project's vocabulary. Read it first. |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Vision and the product decisions confirmed so far |
| [docs/tickets/m1-knowledge-foundation/spec.md](docs/tickets/m1-knowledge-foundation/spec.md) | M1 spec, which is also the M1 PRD |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | M1 screens, flows, states and wording |
| [docs/AI_SPEC.md](docs/AI_SPEC.md) | M1 AI tasks: inputs, output schemas, prompt rules and checks |
| [docs/DOMAIN_MODEL.md](docs/DOMAIN_MODEL.md) | How the concepts relate, their lifecycles, and the rules that always hold |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture principles and the chosen stack |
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

The stack is SvelteKit, Postgres and pg-boss on Fly.io ([ADR 0003](docs/adr/0003-sveltekit-typescript-postgres-on-fly.md)). The app is not scaffolded yet; this section will change when it is.
