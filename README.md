# n8n-nodes-leadgen

An [n8n](https://n8n.io) community node for [Leadgen](https://leadgen.adrianhomelab.com/?src=n8n): Romanian company data from the official ONRC trade registry (4.2M companies), the Ministry of Finance annual statements and ANAF, served as a read-only JSON API.

Use it to:

- **search companies by name** (ranked, diacritics optional) or by CUI;
- **build lead lists by CAEN activity code or topic**, by county, legal form, revenue, headcount and registration date. **CAEN Rev.2 ↔ Rev.3**: a retired Rev.2 code also finds the firms registered under its Rev.3 successor, and a new Rev.3 code its Rev.2 predecessor; write `4781r3` or `4781r2` to mean one revision only;
- **find the companies of a director** or legal representative;
- **read the financial statements** (FY2008 onwards) and ratios with a health score;
- **find the company behind a website domain**, and match a CRM list (name, CUI or domain) to registry records;
- **watch companies or CAEN codes** for changes.

Leadgen does not replace ANAF. For VAT status by CUI, ANAF's own free API is the source. Leadgen adds what ANAF does not offer: search by name, CAEN codes, directors, financial history and domain-to-company.

- [Installation](#installation)
- [Credentials](#credentials)
- [Operations](#operations)
- [Examples](#examples)
- [Limits](#limits)
- [Data and coverage](#data-and-coverage)
- [Compatibility](#compatibility)
- [Maintainer](#maintainer)

## Installation

In n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-leadgen`, and confirm. See n8n's [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/).

On a self-hosted n8n you can also install it from npm in your n8n custom nodes folder:

```bash
cd ~/.n8n/nodes
npm install n8n-nodes-leadgen
```

Then restart n8n and search for **Leadgen** in the nodes panel.

## Credentials

The node uses a **Leadgen API** credential with one field, **API Key**.

1. Get a free key at <https://leadgen.adrianhomelab.com/start?src=n8n>. It takes an email address and no payment.
2. In n8n, create a **Leadgen API** credential and paste the key.
3. Click **Test**. n8n calls `GET /usage`, which shows your allowance and is never counted as a lookup.

The key is sent as `Authorization: Bearer <key>`. Every request also carries `src=n8n`, a label that tells Leadgen the call came through this node.

## Operations

| Resource | Operation | REST endpoint | Output |
|---|---|---|---|
| Company | Search by Name or CUI | `GET /lookup_business` | one item per company |
| Company | Get Full Profile | `GET /enrich_company` | registry record + contacts found on the company website |
| Company | Find by Domain | `GET /find_company_by_domain` | the company behind the site |
| Company | Match a List | `POST /match_companies` | one item per input item, in order |
| Search | By CAEN Code or Topic | `GET /lookup_by_category` | one item per company |
| Search | By Director | `GET /lookup_director` | one item per company |
| Financial | Get Statements | `GET /financials/{cui}` | every annual statement + a multi-year summary |
| Financial | Get Ratios | `GET /financials/{cui}/ratios` | ratios, health score, peer percentiles |
| Watchlist | Add | `POST /watches` | the added watches |
| Watchlist | Remove | `DELETE /watches` | `{ "deleted": true }` |
| Watchlist | List | `GET /watches` | one item per watch, with what changed |

Notes:

- **Simplify** (on by default) asks for a short preset per company: name, CUI, county, city, legal form, risk level, phone, website, latest revenue and headcount, and record URL. Turn it off for the full record.
- **Split Into Items** (on by default) outputs one item per row. Turn it off to get the whole answer as one item, with `matchTotal`, `truncated`, `warnings` and the data dates in `asOf`.
- **Limit**: list calls answer at most 100 rows. The API has no further pages. To go wider, narrow the query (county, legal form, registration window, revenue band) and run several.
- **Match a List** sends your input items in batches of up to 500 rows. Each output item is paired with its input item. It has `status` (`matched`, `no_match`, `error` or `not_processed` once today's allowance runs out) and, when matched, the `match` and the `company`.
- **Refusals in plain words**: a used-up daily allowance (HTTP 429) says so and links the free key; an unrecognised key (401), an invalid CUI, an unknown CUI, a full watchlist and a paid-plan refusal (402) each get their own message. With **Continue On Fail** on, the message goes into the item instead of stopping the workflow.

## Examples

### 1. A lead list: new electrical installers in Cluj

**Manual Trigger → Leadgen**

- Resource: **Search**, Operation: **By CAEN Code or Topic**
- CAEN Code or Topic: `4321` (electrical installation works)
- County: `Cluj`
- Limit: `50`
- Filters: **Legal Form** `SRL,SA`, **Has Website** on, **Registered Since** 2025-01-01

Each output item is one company. Send them on to Google Sheets, your CRM or a mailer.

### 2. Enrich CRM rows with the registry record

**Google Sheets (rows with `company`, `website`) → Leadgen**

- Resource: **Company**, Operation: **Match a List**
- Company Name: `{{ $json.company }}`
- Domain: `{{ $json.website }}`
- Options > Reference: `{{ $json.id }}`

Then use an **If** node on `{{ $json.status === 'matched' }}` and write `{{ $json.match.cui }}` back to the sheet. Each row counts as one lookup.

### 3. Who is behind this website, and how is it doing?

**Webhook (`domain`) → Leadgen (Company > Find by Domain) → If (`{{ $json.found }}`) → Leadgen (Financial > Get Ratios, CUI `{{ $json.match.cui }}`)**

The second call returns the health score, margins and the company's percentile among firms with the same CAEN activity.

### Importable workflow

Paste this into an n8n canvas (it uses example 1):

```json
{
  "nodes": [
    {
      "parameters": {},
      "name": "When clicking 'Execute workflow'",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [0, 0]
    },
    {
      "parameters": {
        "resource": "search",
        "operation": "byCategory",
        "category": "4321",
        "county": "Cluj",
        "limit": 50,
        "filters": { "legalForm": "SRL,SA", "hasWebsite": true }
      },
      "name": "Leadgen",
      "type": "n8n-nodes-leadgen.leadgen",
      "typeVersion": 1,
      "position": [220, 0],
      "credentials": { "leadgenApi": { "id": "", "name": "Leadgen API" } }
    }
  ],
  "connections": {
    "When clicking 'Execute workflow'": {
      "main": [[{ "node": "Leadgen", "type": "main", "index": 0 }]]
    }
  }
}
```

## Limits

Leadgen is free during launch, within a daily allowance:

| Caller | Lookups a day |
|---|---|
| REST API without a key | 5 |
| With a free key (email only) | 50 |

- The allowance resets at midnight, Romania time.
- **Credential test** (`GET /usage`), **Watchlist > List** and **Watchlist > Remove** are not counted.
- **Match a List** counts one lookup per row.
- When paid plans go live, full financial history, ratios and health score, financial filters and CSV move to the paid plan. See [pricing](https://leadgen-checkout.adrianhomelab.com/?src=n8n).
- The node calls the API from your n8n server. Leadgen refuses keyless calls from a browser origin (HTTP 403 `cross_origin_requires_key`), which is one more reason the node always sends your key.

## Data and coverage

- Sources: ONRC open data (data.gov.ro, CC BY 4.0), Ministry of Finance financial statements (2008–2010 under OGL-ROU-1.0) and ANAF. Every answer carries `asOf` with the registry snapshot date, the financial year and the ANAF date. Quote them with the data.
- A first look, not a full check. `risk.level: "ok"` only means no distress signal in the ONRC statuses and ANAF flags held. The insolvency bulletin (BPI), ANAF tax debts, court cases and shareholders are **not** checked (`risk.notChecked`). See [coverage](https://leadgen.adrianhomelab.com/en/coverage?src=n8n).
- The registry carries no email addresses. **Get Full Profile** reads the company's website for contacts.
- REST API docs: <https://leadgen.adrianhomelab.com/docs?src=n8n>.

## Compatibility

Built with `@n8n/node-cli` 0.58 against `n8n-workflow` 2.x (node API version 1, n8n 1.0 or later). It has no runtime dependencies.

## Development

```bash
npm ci --ignore-scripts   # skips isolated-vm's native build (an n8n-workflow peer; needs Node 24)
npm run lint
npm test                  # builds, then checks the request builders, refusal wording and credential
NPM_CONFIG_IGNORE_SCRIPTS=true npx @n8n/scan-community-package .
npm run dev               # n8n with the node loaded, on http://localhost:5678
```

## Maintainer

The package is ready but not published yet. What remains, in order:

1. **npm publishing access**, one of:
   - add an npm granular access token with read and write publish rights as the repository secret **`NPM_TOKEN`** (Settings > Secrets and variables > Actions). A token cannot be limited to a package that does not exist yet, so the first one covers all your packages; or
   - after the first publish, switch to npm Trusted Publishing (package settings > Publish access > Trusted Publishers > GitHub Actions: `darksider4all` / `n8n-nodes-leadgen` / `publish.yml`) and delete the token, or replace it with one limited to `n8n-nodes-leadgen`.
2. **Tag `v0.1.0`** on `main`: `git tag v0.1.0 && git push origin v0.1.0`. The **Publish** workflow checks that the tag matches `package.json`, tests, scans and runs `npm run release`, which publishes with `--provenance`. For later versions, bump `version` in `package.json` first, or run `npm run release` locally (it bumps, tags and pushes; CI publishes).
3. **Check the published package**: `npx @n8n/scan-community-package n8n-nodes-leadgen` (this time with the provenance checks).
4. **Submit it for verification** at <https://creators.n8n.io>. Review takes up to four weeks.

## License

[MIT](LICENSE.md)
