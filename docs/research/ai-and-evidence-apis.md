# AI providers, abstraction libraries and evidence-search APIs for Life Library

Research date: **2026-12-04**. Every source in the [Sources](#sources) list was accessed on 2026-12-04 unless noted otherwise. Prices are in USD per million tokens (MTok) unless stated. Anything not confirmed in a primary source is marked **UNVERIFIED**. Prices and terms change often, so check them again before you commit.

---

## Summary and recommendation

**Recommendation**

1. **Development ($0, your own data only): Gemini API free tier**, with **OpenRouter `:free` models** as a second free option.
   - The Gemini free tier covers the Flash and Flash-Lite models. Google uses free-tier content to improve its products, and human reviewers may read it [S1][S3].
   - That is acceptable for your own test data. Do not send beta users' data through it.
   - The free tier may not be used for an app offered to users in the EEA, Switzerland or the UK [S3]. Plan to switch to paid before any French or EU user is invited.
2. **Paid beta (no training on API data, hard cap about $10/month): use Claude Haiku 5.5 (Anthropic) as the default model**, with Gemini 2.5 Flash-Lite (paid tier) configured as the swap-in alternative.
   - **Haiku 5.5:** $0.10 / $0.50 per MTok for prompts up to 100k tokens [S6]. Structured outputs are GA [S9]. Anthropic does not train on API data by default and deletes inputs and outputs within 30 days [S7][S8]. You can set your own **organization spend limit**, which blocks requests with an HTTP 400 once reached; prepaid credits start at $5 [S6][S10].
   - **Gemini 2.5 Flash-Lite (paid):** $0.10 / $0.40 [S1]. Paid-tier data is not used to improve Google products [S1][S3]. It has prepaid credits (HTTP 402 at a $0 balance) and an *experimental* project spend cap [S4].
   - **Claim evaluation:** run it on the same cheap model first. Escalate to a mid-tier model (Gemini 3 Flash Preview at $0.50 / $3.00, or Mistral Large 4 at $0.70 / $2.10) only if evals show the cheap model reasons poorly over evidence.
3. **Abstraction (TypeScript backend): Vercel AI SDK (`ai` 7.1.0, Apache-2.0)** [S30].
   - `Output.object({ schema })` validates the output against a Zod or JSON Schema, and the official provider packages cover Google, OpenAI, Anthropic, Mistral, Groq and DeepSeek [S28][S29].
   - The provider and model become configuration: a `provider:model` string resolved through a small registry.
   - If the backend becomes Laravel, use **Prism** (v0.103.0, 2026-11-07, PHP ^8.2, Laravel ^12.61.1 or ^13.12.0) [S33].
4. **Evidence search: free scholarly APIs first.**
   - **OpenAlex** is CC0 and has 4.07M French-language works with abstracts. It returns abstracts as an inverted index and needs a free key for a $1/day budget [S39–S41][S42].
   - **Europe PMC REST** needs no key and has 225k French-language records with abstracts [S45]. **PubMed E-utilities** allows 3 requests/s without a key and 10/s with one [S36][S37].
   - **Crossref** is useful for DOI and metadata lookups [S48]. Add **Semantic Scholar** only with a key, because unauthenticated calls were rate-limited during testing [S50].
   - **For general-web evidence, use Brave Search API.** It costs $5 per 1,000 requests and includes $5 of free monthly credit [S52]. Its terms forbid storing or caching results except transiently, so store only URLs and your own derived Claims, not Brave result text [S53]. Tavily's terms let it keep and train on your queries [S55]. Google's Custom Search JSON API is closed to new customers [S58], and the Bing Search APIs were retired on 2025-08-11 [S59].

**What a beta costs (arithmetic in [A.6](#a6-cost-estimates)):**

| Per-request cost | Haiku 5.5 | Gemini 2.5 Flash-Lite |
|---|---|---|
| One 10k-token article (extraction, summary and categories) | about $0.0019 | about $0.0017 |
| One Claim evaluation | about $0.0008 | about $0.0007 |

- An article plus 10 Claim evaluations costs about **$0.01**, so $10/month covers about **1,000 articles**, before reasoning-token overhead and search costs.
- With a mid-tier model for evaluations (Gemini 3 Flash Preview), an article plus 10 evaluations costs about $0.046, or about 218 articles for $10.

**Main risks**

- Model names and prices have moved fast. For example, `gemini-2.5-flash` was due to shut down on 2026-12-01 [S5], and `gemini-3.6-flash` and `gemini-3.8-flash` double in price on 2027-01-01 [S1]. Keep the model ID in configuration.
- Reasoning ("thinking") tokens are billed as output on Haiku 5.5 (adaptive thinking, default effort `medium`) [S11] and on `gpt-6-luna` (default reasoning effort `medium`) [S15]. Set effort to `low` for extraction, and measure.
- Copyright on abstracts stays with publishers or authors even when the API metadata is open (Crossref [S48], OpenAlex [S41], Semantic Scholar [S50], EMBL-EBI [S46]). Show short excerpts with links, and store your derived Claims.

---

## A. LLM API providers

### A.1 Free tier and data use

| Provider | Free API tier? | Free-tier limits | Free tier trains on data? | Paid tier trains? | Retention (paid) | Region / other restrictions |
|---|---|---|---|---|---|---|
| **Google Gemini API** | Yes: Flash and Flash-Lite models (e.g. 2.5 Flash-Lite, 3.1/3.5 Flash-Lite, 3 Flash Preview, 3.6/3.8 Flash). No Pro model [S1] | Per-model RPM/TPM/RPD are shown in AI Studio for your project. The public page lists only a few models, e.g. Gemini Decision 1 at 200 RPM, 50k TPM and 10k RPD [S2]. Limits are per project and RPD resets at midnight Pacific [S2]. Free-tier figures for the text models: **UNVERIFIED** | **Yes.** "Used to improve our products: Yes" [S1]. Human reviewers may read inputs and outputs. "Do not submit sensitive, confidential, or personal information" [S3] | **No** [S1][S3] | Prompts and responses are logged "for a limited period of time, solely for detecting and preventing violations" [S3]. Duration not stated | Apps made available to users in the **EEA, Switzerland or UK must use Paid Services only** [S3]. Age 18+ [S3]. Available in Canada, France and the rest of the EU, the UK, Morocco, Senegal, Côte d'Ivoire, Cameroon, Algeria and Tunisia [S12] |
| **OpenAI** | Partly. There is a "Free" usage tier for users in allowed geographies, with a $100/month usage limit [S14]. Whether calls on it are actually free of charge: **UNVERIFIED**. A data-sharing programme gives Build-tier orgs 250k/2.5M free tokens a day and Launch/Grow orgs 1M/10M on listed models (e.g. `gpt-5-mini`, `gpt-5.6-terra`). It needs a positive balance [S16] | Free-tier rate limits are not listed [S14][S15] | Not by default. Complimentary tokens require opting in to share data for "future evaluation and training of models" [S16] | **No** by default: "data sent to the OpenAI API is not used to train or improve OpenAI models" [S13] | Abuse-monitoring logs up to 30 days. ZDR only with OpenAI's approval [S13] | Free tier only in allowed geographies [S14] |
| **Anthropic Claude** | **No.** "The Claude API has no free tier or self-serve trial". Minimum credit purchase is $5 [S6] | — | — | **No** by default for commercial/API products. Exception: feedback you explicitly submit [S7] | Deleted within 30 days. Up to 2 years if flagged for a Usage Policy violation [S8] | — |
| **Mistral** | **No API on Free.** "Free mode includes a monthly allowance for trying Vibe and Studio, but no API usage". API keys return HTTP 402 until pay-as-you-go or a paid plan [S18]. Older help-centre pages describe a free "Experiment" API plan, but the URL now returns 404 (**UNVERIFIED / likely discontinued**) | — | (Experiment plan, historic) per help-centre search snippets, may be used for training; opt-out toggle in Admin › Privacy [S20] | Commercial terms §4.2: Mistral "will not use Customer Data or Outputs to train its artificial intelligence models except" via product opt-in/opt-out settings, Feedback, Order Forms, or **Labs/Preview models** [S19]. API opt-out toggle: "Data usage for improving our services" [S20]. Default for pay-as-you-go: **UNVERIFIED**. Check the toggle | Not stated. ZDR available for pay-as-you-go on supported stateless endpoints [S21] | — |
| **Groq** | Yes, a Free plan exists ("Free tier rate limits and restrictions") [S24] | Free-plan numbers are not published. The docs show only Developer-plan base limits and point to your account's limits page [S23]. Figures: **UNVERIFIED** | **UNVERIFIED**. The "Your Data" page does not address training [S25]. Terms defer to a Services Agreement that was not reviewed [S26] | **UNVERIFIED** (same reason) | Not retained by default. Up to 30 days of troubleshooting/abuse logs (opt-out possible). ZDR is available to all customers. Data stored in GCP buckets in the US [S25] | — |
| **OpenRouter** | Yes. 25+ free models from 4 providers [S35]. "All new users receive a small free allowance" [S34] | `:free` models: 20 RPM. 50 requests/day (1,000/day after at least $10 of purchases) [S31] | Depends on the provider: "Some Models may store or train on your Inputs" [S32]. Free and paid models have **separate** training opt-out settings. If you opt out, OpenRouter "will not route to providers that train" [S27] | OpenRouter says it does not train on customer data [S35]. Providers vary. Use the opt-out setting or ZDR routing [S27] | Prompts are not stored unless you opt in to logging (for a 1% discount) [S32][S34] | EU/US in-region routing needs Business/Enterprise [S27][S35] |
| **DeepSeek** | No free tier mentioned. A "granted balance" may exist [S17] | — | — | **Yes / unclear.** The privacy policy says personal data and "Inputs ('Prompts')" are used to "train and improve our technology". Opt-out is by emailing privacy@deepseek.com [S22]. The API terms are silent on training [S36b] | "For as long as you have an account" [S22] | Data stored in the PRC. Terms governed by PRC law, with disputes heard by courts where DeepSeek's Hangzhou office is registered [S22][S36b]. **Not suitable** for the "no training" requirement |
| **Cerebras** (other notable free option) | Free trial: $5 of credits, expiring after 30 days [S60] | `gpt-oss-120b`: 5 RPM, 1M tokens/day. `qwen-3.8-27b`: 300 RPM [S60] | **UNVERIFIED** (not on the page) | **UNVERIFIED** | **UNVERIFIED** | — |

### A.2 Prices: cheap extraction/classification models and mid-tier evidence-reasoning models

All prices are standard (non-batch), per MTok, input / output.

| Provider | Cheapest suitable models | Mid-tier for evidence reasoning | Notes |
|---|---|---|---|
| Gemini [S1] | **2.5 Flash-Lite $0.10 / $0.40** (no shutdown date announced [S5]). 3.1 Flash-Lite $0.25 / $1.50 (shutdown no earlier than 2027-05-07 [S5]). 3.5 Flash-Lite $0.30 / $2.50 | **3 Flash Preview $0.50 / $3.00**. 3.6 Flash / 3.8 Flash $0.75 / $3.75 through 2026, then **$1.50 / $7.50 from 2027**. 3.1 Pro Preview $2.00 / $12.00 (≤200k prompt) | Batch is available on the paid tier. PDFs are billed at the image token rate [S1] |
| OpenAI [S15] | **gpt-5-nano $0.05 / $0.40**. **gpt-6-luna $0.10 / $0.50** ("most efficient model for focused, high-volume tasks", reasoning effort `medium` by default [S15b]). gpt-4o-mini $0.15 / $0.60. gpt-5-mini $0.25 / $2.00 | **gpt-6.1-terra $1.00 / $5.00**. gpt-5.6-terra $2.00 / $12.00 | Batch and Flex are 50% off for gpt-6-luna [S15b] |
| Anthropic [S6] | **Haiku 5.5 $0.10 / $0.50** (≤100k-token prompts. $0.50 / $2.50 above that) | **Sonnet 5.5 $2 / $10** | Batch is 50% off. Cache reads are 0.1x on Haiku 5.5 [S6]. The Claude 4.7+ tokenizer produces about 30% more tokens for the same text [S6] |
| Mistral [S17b] | **Mistral Small 4 $0.15 / $0.60**. Ministral 3 8B $0.15 / $0.15. Ministral 3 3B $0.10 / $0.10 | **Mistral Large 4 $0.70 / $2.10**. Medium 3.5: price not listed (**UNVERIFIED**) | Batch is 50% off [S17c] |
| Groq [S23b] | **GPT-OSS 20B $0.17 / $0.36** | **GPT-OSS 120B $0.33 / $0.71** | Llama 3.1 8B / 3.3 70B: "Contact sales" [S23b] |
| OpenRouter [S34] | Provider list price, no inference markup. 5.5% fee on credit purchases ($0.80 minimum) | same | — |
| DeepSeek [S17] | `deepseek-flash` (V4.1-Flash) peak $0.30 / $1.20, off-peak $0.15 / $0.60 (cache-miss input) | `deepseek-v4-pro` peak $1.32 / $3.96, off-peak $0.66 / $1.98 | Off-peak is half price. Peak is 01:00–04:00 and 06:00–10:00 UTC on weekdays [S17] |

### A.3 Structured output (JSON Schema enforcement / tool calling)

| Provider | Native schema-enforced output | Notes |
|---|---|---|
| Gemini | Yes: `response_format` with `mime_type: application/json` + `schema` [S11g] | Some keywords are **silently ignored** (`minLength`, `maxLength`, `uniqueItems`, …). Deep or complex schemas can return 400 [S11g]. The OpenAI-compatible endpoint is **beta** [S11h] |
| OpenAI | Yes: Structured Outputs (`json_schema`, strict) on gpt-4o-mini and later. Strict function calling [S16b] | Refusals and truncation can still occur [S16b] |
| Anthropic | Yes, **GA**: `output_config.format` (json_schema) and `strict: true` tools, on Haiku 5.5, Sonnet 5.5, Opus 5.5 and others [S9] | No recursive schemas, `oneOf` or numeric/string length constraints. `additionalProperties` must be false [S9]. Via the OpenAI-compatibility layer, `strict` on tools is **ignored**, though `response_format` json_schema strict is accepted. That layer is "not considered a long-term or production-ready solution" [S9b] |
| Mistral | Yes: "Custom" structured outputs to "enforce" your schema. JSON mode also available [S19b] | Model coverage not stated on the page (**UNVERIFIED**) |
| Groq | `strict: true` (constrained decoding) only on `gpt-oss-20b`, `gpt-oss-120b`, `qwen3.8-27b` and `muse-spark-open`. Other models are best-effort or JSON object mode only [S24b] | **No streaming and no tool use** with Structured Outputs [S24b] |
| OpenRouter | `json_schema` passed through. Support is "determined per endpoint". Use `require_parameters: true` [S33b] | Strictness varies by provider [S33b] |
| DeepSeek | JSON mode only (`json_object`). Content may come back blank [S18b]. Strict tool calling (schema-validated) is **Beta** via `https://api.deepseek.com/beta` [S18c] | — |

### A.4 Hard spending limits

| Provider | Hard cap available? | Mechanism |
|---|---|---|
| Anthropic | **Yes** | Set your own org (or workspace) monthly spend limit below the tier cap. Requests then return **HTTP 400** until reset. Start tier cap is $500/month [S10]. Prepaid credits from $5 [S6] |
| OpenAI | **Yes** | "Hard spend limit" per organization or project. Requests return **429** [S14] |
| Gemini | **Partly** | Project spend cap is **experimental**, and batch or agent jobs may overrun it. Billing data lags about 10 minutes. Prepaid credits from $5; at a $0 balance requests fail with **402**. Auto-reload is optional [S4]. Tier 1 billing-account cap is $250 [S2][S4] |
| Groq | **Yes** (paid Developer plan only) | Monthly hard limit. Spend updates every 10–15 minutes, so small overruns are possible [S24c]. Billed in arrears [S24] |
| OpenRouter | **Yes** | Prepaid credits plus a per-API-key `limit` (USD) with daily/weekly/monthly reset [S33c][S35] |
| Mistral | **Effectively yes** | Pay-as-you-go draws on **prepaid credits** [S18]. A separate spend-cap setting: **UNVERIFIED** |
| DeepSeek | **Effectively yes** | Charges come from a topped-up balance [S17] |

### A.5 Assessment against Life Library's constraints

- **No training on paid API data:** Anthropic, OpenAI and Gemini (paid) are documented. Mistral is OK if the API opt-out toggle is off and Labs/Preview models are avoided. OpenRouter is OK with training opt-out or ZDR routing. Groq is **UNVERIFIED**. DeepSeek **fails**.
- **Hard cap at about $10:** Anthropic (user-set limit), OpenAI (hard limit), OpenRouter (per-key limit) and Groq (paid) are documented. Gemini relies on prepaid credits plus an experimental cap.
- **EU users:** Gemini's free tier is prohibited for apps offered to EEA/CH/UK users [S3].

### A.6 Cost estimates

**Assumptions.** These are estimates, not measured.

- **Article:** 10,000 article tokens plus about 1,000 tokens of instructions and schema = **11,000 input**. **Output about 1,500 tokens** (about 8 Claims × about 120 tokens, a 300-token summary, about 100 tokens of categories and JSON overhead). One combined call.
- **Claim evaluation:** **4,000 input / 800 output**, as specified.
- Reasoning tokens are excluded; see the sensitivity note below. No caching or batch discounts.
- French text may produce more tokens per word than English. This was not measured (**UNVERIFIED**).

Formula: cost = in_tokens × in_price / 1,000,000 + out_tokens × out_price / 1,000,000.

| Model (price in / out) | One article | One Claim evaluation |
|---|---|---|
| **Gemini 2.5 Flash-Lite** ($0.10 / $0.40) | 11,000×0.10/1e6 = $0.00110; 1,500×0.40/1e6 = $0.00060 → **$0.00170** | 4,000×0.10/1e6 = $0.00040; 800×0.40/1e6 = $0.00032 → **$0.00072** |
| **Claude Haiku 5.5** ($0.10 / $0.50) | $0.00110 + 1,500×0.50/1e6 = $0.00075 → **$0.00185** | $0.00040 + 800×0.50/1e6 = $0.00040 → **$0.00080** |
| **OpenAI gpt-6-luna** ($0.10 / $0.50) | same arithmetic → **$0.00185** | **$0.00080** |
| OpenAI gpt-5-nano ($0.05 / $0.40) | 11,000×0.05/1e6 = $0.00055 + $0.00060 → **$0.00115** | $0.00020 + $0.00032 → **$0.00052** |
| Mistral Small 4 ($0.15 / $0.60) | $0.00165 + $0.00090 → **$0.00255** | $0.00060 + $0.00048 → **$0.00108** |

**Mid-tier models for Claim evaluation only** (4,000 in / 800 out):

| Model | Arithmetic | Cost |
|---|---|---|
| Gemini 3 Flash Preview ($0.50 / $3.00) | 4,000×0.50/1e6 + 800×3.00/1e6 = $0.0020 + $0.0024 | **$0.0044** |
| Mistral Large 4 ($0.70 / $2.10) | $0.0028 + $0.00168 | **$0.00448** |
| Gemini 3.6/3.8 Flash (2026: $0.75 / $3.75) | $0.0030 + $0.0030 | **$0.0060** (doubles to $0.0120 in 2027) |
| gpt-6.1-terra ($1.00 / $5.00) | $0.0040 + $0.0040 | **$0.0080** |
| Claude Sonnet 5.5 ($2 / $10) | $0.0080 + $0.0080 | **$0.0160** |

**Budget scenarios** (one article plus 10 Claim evaluations):

| Setup | Arithmetic | Cost per bundle | Bundles per $10 |
|---|---|---|---|
| Haiku 5.5 for everything | $0.00185 + 10 × $0.00080 | $0.00985 | ≈ 1,015 |
| Gemini 2.5 Flash-Lite for everything | $0.00170 + 10 × $0.00072 | $0.00890 | ≈ 1,123 |
| Haiku 5.5 extraction + Gemini 3 Flash evaluations | $0.00185 + 10 × $0.0044 | $0.04585 | ≈ 218 |
| Haiku 5.5 extraction + Sonnet 5.5 evaluations | $0.00185 + 10 × $0.016 | $0.16185 | ≈ 61 |

**Sensitivity: reasoning tokens.** Haiku 5.5 uses adaptive thinking with default effort `medium` [S11], and gpt-6-luna has reasoning effort `medium` by default [S15b]. These hidden tokens are billed as output. For example, an extra 1,000 output tokens per call adds $0.0005 on Haiku 5.5 or gpt-6-luna, and $0.0004 on Gemini 2.5 Flash-Lite. At `low` effort the overhead should be smaller. Measure it with real articles.

---

## B. Provider-abstraction libraries

| Library | Language | Version / licence | Structured output and validation | Provider coverage | Maturity notes |
|---|---|---|---|---|---|
| **Vercel AI SDK** (`ai`) | TS | **7.1.0**, Apache-2.0 [S30] | `generateText` / `streamText` with `output: Output.object({ schema })`, plus `Output.array`, `Output.choice` and `Output.json`. Schemas can be Zod, Valibot or JSON Schema. Validated output; throws `AI_NoObjectGeneratedError` on parse or validation failure [S28] | Official packages for Google, OpenAI, Anthropic, Mistral, Groq and DeepSeek, all with "Object Generation" [S29]. `@ai-sdk/openai-compatible` with a `supportsStructuredOutputs` flag and `strictJsonSchema` (constrained decoding, default on) [S29b]. OpenRouter community provider `@openrouter/ai-sdk-provider` from the OpenRouter team's GitHub [S29c] | Most direct fit for a TypeScript (Hono/Node) backend. The provider and model can be chosen from a config string |
| **LangChain JS** | TS | `@langchain/core` 1.5.2, MIT [S30b] | `createAgent({ responseFormat })` with Zod, Standard Schema or JSON Schema. Uses provider-native enforcement (`providerStrategy`) or a tool-call fallback (`toolStrategy`, the default, with retry on validation failure). `withStructuredOutput` for chains [S30c] | Broad | Heavier. More abstraction than this pipeline needs |
| **Prism** (`prism-php/prism`) | PHP / Laravel | **v0.103.0** (2026-11-07). PHP ^8.2, Laravel ^12.61.1 or ^13.12.0 [S33] | `withSchema()` + `asStructured()`. "Structured mode" enforces the schema; "JSON mode" only "approximately matches". **No automatic validation**: check `finishReason` and required fields yourself [S32b]. On Opus 5.5 and Sonnet 5.5 it uses native structured outputs because forced tool choice returns 400 [S32b] | Anthropic, DeepSeek, Groq, Mistral, Ollama, OpenAI, xAI, Perplexity, Gemini, OpenRouter and more. Feature support varies by model [S32c] | Pre-1.0 (0.x): expect API churn. Laravel 13's first-party AI SDK was mentioned in this repo's hosting research but **not verified here** |
| **OpenAI-compatible endpoints** (one OpenAI client, different `baseURL`) | any | — | Depends on each provider's compatibility layer | Gemini: beta, base URL `…/v1beta/openai/` [S11h]. Anthropic: testing only, tool `strict` ignored, prompt caching unsupported [S9b]. Groq, DeepSeek and OpenRouter expose OpenAI-style APIs [S24b][S18c][S33b] | Simplest code, but you lose provider-native features (Anthropic caching and strict tools; Gemini batch uploads). Not recommended as the main abstraction |

**Recommendation for B:** use the AI SDK with native provider packages (`@ai-sdk/anthropic`, `@ai-sdk/google` and so on). Keep `LLM_PROVIDER` and `LLM_MODEL_EXTRACT` / `LLM_MODEL_EVALUATE` in config. Validate every result with the same Zod schema in application code, because some providers silently drop constraints (Gemini [S11g], Anthropic [S9]).

---

## C. Evidence search APIs

### C.1 Scholarly APIs

| API | Cost / free quota | Rate limits | Key needed? | Commercial use and storing/displaying | Abstracts? | French coverage |
|---|---|---|---|---|---|---|
| **PubMed E-utilities (NCBI)** | Free. "No charges, usage fees or royalties" [S38] | 3 requests/s without a key and 10/s with one, per NCBI docs as quoted in search results [S37]. The 3/s limit was confirmed: the response header showed `X-Ratelimit-Limit: 3` on an unauthenticated call on 2026-12-04 [S36]. The official guide (NBK25497) was blocked by a reCAPTCHA and could not be read directly (**source unreachable**) | Optional, but recommended | Attribution required: "Courtesy of the U.S. National Library of Medicine". Do not imply NLM endorsement. Keep redistributed data current [S38]. NLM gives no copyright advice, and abstracts may be publisher-copyrighted (**UNVERIFIED**, NLM copyright page not reviewed) | Yes, via `efetch` (**UNVERIFIED** from docs, since the guide was unreachable) | `french[la]` → **781,354** records (live `esearch`, 2026-12-04) [S36] |
| **Europe PMC REST** | Free | No published limit found [S45b]. EMBL-EBI blocks usage that "prevents, or is likely to prevent" service to others [S46]. The REST docs page sits behind a Cloudflare challenge (**source unreachable**) | No (tested without a key) [S45] | EMBL-EBI: "original data may be subject to rights claimed by third parties". Users must avoid infringing them [S46] | Yes (`HAS_ABSTRACT:y` filter works; `resultType=core` returns abstracts, **UNVERIFIED** from docs) | `LANG:fre` → **767,087** records, of which **225,057** have abstracts (live query) [S45] |
| **OpenAlex** | **$1/day free** per account with a key. Keyless calls share $0.10/day per IP. Prepaid top-ups in $1 steps. Member plan $5,000/year [S39][S42] | No key: 10 requests/s per IP. Free key: 30 requests/s [S40]. A list query cost **$0.0001** (live `meta.cost_usd`), so about 10,000 list calls/day on the free key [S42]. **Correction 2026-12-07:** a *search* (`search=` or a `title_and_abstract.search` filter) costs **$0.001** per call (live `meta.cost_usd`), ten times a list call: about 1,000 searches/day on the free key, about 100/day per IP without one | Free key needed for paging past page 1 [S40] | **CC0**: "store, index, display, build products on, and redistribute … commercially or not". Attribution optional [S39] | Inverted index only: "OpenAlex does not ship plaintext abstracts for legal reasons". Coverage over 60% for 2022 works, about 45% before 2000 [S41] | `language:fr` → **9,589,239** works, **4,070,586** with abstracts (live query) [S42]. Language is detected with fastText [S41] |
| **Semantic Scholar Graph API** | Free (price not stated) [S49] | Shared unauthenticated pool of 1,000 requests/s across all users. With a key: "1 RPS on all endpoints" (introductory) [S49]. An unauthenticated call returned **429** on 2026-12-04 [S50] | Recommended (some endpoints require one) [S49] | Licence: no resale or sublicensing of the API. S2 Data under licences "such as CC BY-NC or ODC-BY". **CC BY-NC is non-commercial**, so check per dataset. Must attribute "Semantic Scholar" [S51] | `abstract` field: "due to legal reasons, this may be missing even if we display an abstract on the website" [S50] | Not documented (**UNVERIFIED**) |
| **Crossref REST** | Free, no sign-up. Metadata Plus is paid (price not on the page) [S47][S48] | Public pool: 5/s for DOI lookups, 1/s for queries, concurrency 1. Polite pool (`mailto`): 10/s for DOIs, 3/s for queries, concurrency 3. Plus: 150/s [S48] | No | "Almost none of the metadata is subject to copyright, and you may use it for any purpose". Some abstracts may be copyrighted [S47] | Sometimes: 46,778,750 works have `has-abstract:true` (live query) [S47b] | Depends on the publisher (**UNVERIFIED**) |

### C.2 General web search APIs

| API | Status | Cost / free quota | Rate limits | Key | Terms: storing, displaying, AI use | French |
|---|---|---|---|---|---|---|
| **Brave Search API** | Active | Search: **$5 per 1,000 requests, $5 free monthly credit** (≈1,000 requests). Answers: $4 per 1,000 + $5/MTok [S52] | Search: 50 QPS. Answers: 2 QPS [S52] | Yes | §3(b)(i): may not "store, cache, or create a database of Search Results" except transient storage needed to run the app. Results may not be used to "create, evaluate, train … benchmark" AI models. Storage rights only on a custom plan. Attribution optional ("POWERED BY BRAVE"). No redistribution or resale. Terms last updated 2026-09-01 [S52][S53] | Language/country parameters: **UNVERIFIED** |
| **Tavily** | Active | 1,000 free credits/month. Basic search = 1 credit, advanced = 2. Pay-as-you-go $0.008/credit [S54] | Free plan: 100 RPM. Paid: 1,000–1,500 RPM [S54b] | Yes | Use "solely for Customer's internal business purposes" (integration into Customer Applications allowed). Tavily and its AI providers may "use, process, analyze, and retain Customer Input … and Outputs" for training. It holds a "perpetual, and irrevocable license" to Customer Input. Last updated 2026-05-04 [S55] | **UNVERIFIED** |
| **Exa** | Active | Search $4–7 per 1,000 requests. Contents $1 per 1,000 pages. **$10 free credits each month** (Starter) [S56] | Growth plan: 50 QPS. Starter: not listed [S56] | Yes | ZDR only on the Growth plan [S56]. The terms PDF could not be read (binary PDF; **UNVERIFIED**) | **UNVERIFIED** |
| **Google Custom Search JSON API** | **Closed to new customers.** Existing customers must move by **2027-01-01** [S58] | (Existing customers: 100 free queries/day, $5 per 1,000, maximum 10k/day) [S58] | — | — | Google suggests Vertex AI Search (for up to 50 domains) [S58] | — |
| **Bing Search APIs** | **Retired 2025-08-11** [S59] | — | — | — | Replacement: "Grounding with Bing Search" in Azure AI Agents [S59] | — |

### C.3 Notes for the evidence pipeline

- **"Only cite retrieved evidence":** OpenAlex, Europe PMC and PubMed return stable IDs (DOI, PMID, OpenAlex ID). Store the ID and URL with each evidence item, and pass only the retrieved text to the model.
- **Licensing:**
  - OpenAlex metadata is CC0 [S39], but its abstracts are an inverted index precisely because of legal concerns [S41].
  - Crossref, Semantic Scholar and EMBL-EBI all note that third parties may hold rights in abstracts [S46][S47][S50][S51].
  - Safe pattern: store bibliographic metadata and your own model-derived evaluation, and show short quotes with links rather than full abstracts. Legal review is recommended (**UNVERIFIED** legal conclusion).
- **Brave results** cannot be cached in a database [S53]. Re-query, or store only the URL and fetch the page yourself, subject to that site's terms.
- **French:** OpenAlex has the largest French-language set with abstracts (4.07M), then Europe PMC (225k with abstracts). PubMed has 781k French-language records, but many have English-only abstracts (**UNVERIFIED**).

---

## Sources

All accessed 2026-12-04.

**Google Gemini**
- [S1] Gemini Developer API pricing (redirected from ai.google.dev): https://aistudio.google.com/docs/pricing
- [S2] Gemini API rate limits: https://aistudio.google.com/docs/rate-limits
- [S3] Gemini API Additional Terms of Service (effective 2026-03-23): https://aistudio.google.com/docs/terms
- [S4] Gemini API billing: https://aistudio.google.com/docs/billing
- [S5] Gemini deprecations: https://aistudio.google.com/docs/deprecations
- [S11g] Gemini structured output: https://aistudio.google.com/docs/structured-output
- [S11h] Gemini OpenAI compatibility: https://aistudio.google.com/docs/openai
- [S12] Gemini available regions: https://aistudio.google.com/docs/available-regions

**Anthropic**
- [S6] Anthropic pricing (incl. "no free tier" FAQ): https://platform.claude.com/docs/en/about-claude/pricing
- [S7] Anthropic, "Is my data used for model training?": https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training
- [S8] Anthropic, "How long do you store my organization's data?": https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
- [S9] Anthropic structured outputs: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- [S9b] Anthropic OpenAI SDK compatibility: https://platform.claude.com/docs/en/api/openai-sdk
- [S10] Anthropic rate limits and spend limits: https://platform.claude.com/docs/en/api/rate-limits
- [S11] Anthropic models overview: https://platform.claude.com/docs/en/about-claude/models/overview

**OpenAI**
- [S13] OpenAI, "Your data": https://developers.openai.com/api/docs/guides/your-data
- [S14] OpenAI rate limits, usage tiers and spend limits: https://developers.openai.com/api/docs/guides/rate-limits
- [S15] OpenAI API pricing: https://developers.openai.com/api/docs/pricing (openai.com/api/pricing showed no token prices)
- [S15b] OpenAI `gpt-6-luna` model page: https://developers.openai.com/api/docs/models/gpt-6-luna
- [S16] OpenAI Help, sharing API data / complimentary tokens: https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai
- [S16b] OpenAI structured outputs: https://developers.openai.com/api/docs/guides/structured-outputs

**DeepSeek**
- [S17] DeepSeek models and pricing: https://api-docs.deepseek.com/quick_start/pricing
- [S18b] DeepSeek JSON output: https://api-docs.deepseek.com/guides/json_mode
- [S18c] DeepSeek tool calls (strict mode, beta): https://api-docs.deepseek.com/guides/tool_calls
- [S22] DeepSeek privacy policy (last updated 2026-02-10): https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html
- [S36b] DeepSeek Open Platform terms (effective 2026-04-29): https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html

**Mistral**
- [S17b] Mistral pricing (docs): https://docs.mistral.ai/inference/pricing
- [S17c] Mistral pricing (marketing; batch 50%): https://mistral.ai/pricing
- [S18] Mistral usage tiers ("Free mode … no API usage"): https://docs.mistral.ai/deployment/laplateforme/tier/
- [S19] Mistral commercial terms (effective 2026-09-25): https://legal.mistral.ai/terms/commercial-terms-of-service
- [S19b] Mistral custom structured output: https://docs.mistral.ai/capabilities/structured-output/custom_structured_output/
- [S20] Mistral help, training opt-out: https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training. The Experiment-plan article https://help.mistral.ai/en/articles/455206-how-can-i-try-the-api-for-free-with-the-experiment-plan returned **404**.
- [S21] Mistral privacy and data controls / ZDR: https://docs.mistral.ai/admin/monitor-comply/privacy-data-controls

**Groq**
- [S23] Groq rate limits: https://console.groq.com/docs/rate-limits
- [S23b] Groq models and prices: https://console.groq.com/docs/models (groq.com/pricing showed no prices)
- [S24] Groq billing FAQs: https://console.groq.com/docs/billing-faqs
- [S24b] Groq structured outputs: https://console.groq.com/docs/structured-outputs
- [S24c] Groq spend limits: https://console.groq.com/docs/spend-limits
- [S25] Groq, "Your Data": https://console.groq.com/docs/your-data
- [S26] Groq terms of use: https://groq.com/terms-of-use

**OpenRouter**
- [S27] OpenRouter privacy and logging: https://openrouter.ai/docs/features/privacy-and-logging
- [S31] OpenRouter limits: https://openrouter.ai/docs/api-reference/limits
- [S32] OpenRouter terms (last updated 2026-08-31): https://openrouter.ai/terms
- [S33b] OpenRouter structured outputs: https://openrouter.ai/docs/features/structured-outputs
- [S33c] OpenRouter create API key (`limit`, `limit_reset`): https://openrouter.ai/docs/api-reference/api-keys/create-api-key
- [S34] OpenRouter FAQ: https://openrouter.ai/docs/faq
- [S35] OpenRouter pricing: https://openrouter.ai/pricing

**Cerebras**
- [S60] Cerebras rate limits: https://inference-docs.cerebras.ai/support/rate-limits

**Abstraction libraries**
- [S28] AI SDK, generating structured data: https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
- [S29] AI SDK providers: https://ai-sdk.dev/providers/ai-sdk-providers
- [S29b] AI SDK OpenAI-compatible providers: https://ai-sdk.dev/providers/openai-compatible-providers
- [S29c] AI SDK OpenRouter community provider: https://ai-sdk.dev/providers/community-providers/openrouter
- [S30] npm registry, `ai` latest: https://registry.npmjs.org/ai/latest
- [S30b] npm registry, `@langchain/core` latest: https://registry.npmjs.org/@langchain/core/latest
- [S30c] LangChain JS structured output: https://docs.langchain.com/oss/javascript/langchain/structured-output
- [S32b] Prism structured output: https://prismphp.com/core-concepts/structured-output.html
- [S32c] Prism introduction and providers: https://prismphp.com/getting-started/introduction.html
- [S33] Packagist metadata for prism-php/prism: https://repo.packagist.org/p2/prism-php/prism.json

**Scholarly APIs**
- [S36] Live NCBI E-utilities calls (rate-limit header; `french[la]` count): https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi
- [S37] NCBI E-utilities usage guidelines: https://www.ncbi.nlm.nih.gov/books/NBK25497/. **Unreachable** (reCAPTCHA). The 3 and 10 requests/s figures come from search-result snippets of this page, and the 3/s limit was confirmed by [S36].
- [S38] NLM terms and conditions (last reviewed 2019-05-21): https://www.nlm.nih.gov/databases/download/terms_and_conditions.html
- [S39] OpenAlex pricing and CC0 data licence: https://help.openalex.org/access/pricing/
- [S40] OpenAlex authentication and rate limits: https://help.openalex.org/api/authentication/
- [S41] OpenAlex works attributes (abstracts, language): https://help.openalex.org/data/works/attributes/
- [S42] Live OpenAlex API calls (counts, `cost_usd`, keyless notice): https://api.openalex.org/works?filter=language:fr,has_abstract:true
- [S45] Live Europe PMC REST calls (`LANG:fre` counts): https://www.ebi.ac.uk/europepmc/webservices/rest/search
- [S45b] Europe PMC REST documentation: https://europepmc.org/RestfulWebService. **Unreachable** (403 / Cloudflare challenge).
- [S46] EMBL-EBI terms of use (revised 2026-10-14): https://www.ebi.ac.uk/about/terms-of-use
- [S47] Crossref REST API overview: https://www.crossref.org/documentation/retrieve-metadata/rest-api/
- [S47b] Live Crossref call (`has-abstract:true` count): https://api.crossref.org/works?filter=has-abstract:true&rows=0
- [S48] Crossref access and authentication (rate limits; updated 2025-10-16): https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/
- [S49] Semantic Scholar API product page: https://www.semanticscholar.org/product/api
- [S50] Semantic Scholar Graph API schema (abstract caveat) and live call (429): https://api.semanticscholar.org/graph/v1/swagger.json
- [S51] Semantic Scholar API License Agreement (last updated 2023-05-17): https://www.semanticscholar.org/product/api/license

**Web search APIs**
- [S52] Brave Search API: https://brave.com/search/api/
- [S53] Brave Search API terms of service (last updated 2026-09-01): https://api-dashboard.search.brave.com/terms-of-service
- [S54] Tavily API credits: https://docs.tavily.com/documentation/api-credits
- [S54b] Tavily rate limits: https://docs.tavily.com/documentation/rate-limits
- [S55] Tavily terms (last updated 2026-05-04): https://www.tavily.com/terms
- [S56] Exa pricing: https://exa.ai/pricing. Exa terms https://exa.ai/terms were served as a PDF that could not be read (**unreachable**).
- [S58] Google Custom Search JSON API overview: https://developers.google.com/custom-search/v1/overview
- [S59] Microsoft Lifecycle, Bing Search APIs retirement: https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement
