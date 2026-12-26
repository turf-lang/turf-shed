# Decisions

What is agreed for turf-shed, and why. Change an entry when the decision changes; git keeps the old version.

## Purpose

A project's current state tends to live in one person's notes, so only that person can resume the work. turf-shed is
shared project state with chat around it, not a Slack replacement.

It is built for the TurfLang maintainers first, and is open source so that other teams can run their own copy.

## Build order

A piece starts only when the TurfLang maintainers are really using the one before it.

1. **Handoffs, API and MCP** (current; deployed, being tried by the team)
2. Login and web view
3. Decisions
4. Channels and threads
5. Live updates
6. Known issues, linked to GitHub

Piece 1 was built in steps, with a review after each:

1. Skeleton (done): Worker, local D1, health check, tests
2. Handoffs (done): tables and the draft, publish and replace rules
3. Tokens and API (done), including the secret check
4. MCP tools (done)
5. Dry run (done) with real notes from the TurfLang compiler

It is deployed with tokens only, with no login or web page yet.

Piece 1 is done when another maintainer resumes work from a published handoff alone, without messaging its author.

## Architecture

- **One Worker, plain Hono, D1 as the only source of truth.** The API comes before any UI. Live updates will be a layer
  on top of D1.
- **The MCP server is part of the Worker**, so members add a URL and a token and install nothing. It uses the official
  `@modelcontextprotocol/server` package and keeps no sessions.
- **Wrangler for tooling**, the same as TurfLang's other Workers.
- **One deployment per team.** Each team runs its own copy in its own Cloudflare account. There is no multi-team
  hosting, so one team's data can never reach another's.
- **Deployment settings stay out of git.** The account, database id and domain live in `.env.deploy`, and the deployment
  config is built from them and `wrangler.jsonc`, so the two cannot drift apart.
- **Scripts are local by default.** Only `--remote` reaches the deployed database.
- **Cost:** a small team should fit Cloudflare's free plan, and features are designed to keep it that way.

## Handoffs

- **Fields:** repo, branch, commit, done, in progress, next, blockers, gotchas.
- **An agent drafts, its maintainer approves.** Automatic posting would bury the useful handoffs. A draft is visible
  only to its author.
- **Published handoffs never change.** A newer one for the same repo and branch replaces the old one, which stays as
  history.
- **Nobody replaces a handoff they have not seen.** Publishing names the handoff it replaces. If that is not the current
  one, the server refuses and returns the current one, so stale notes cannot quietly take over.
- **"Replaced" is worked out, not stored.** The latest published handoff for a repo and branch is the current one, so
  publishing never has to touch an older row, and the database can refuse every change to a published one.
- **Repos are written `owner/name` and commits as full hashes**, so one repo has one history and any clone can find the
  commit.
- **Every handoff needs a next step.** The other text fields may be empty.
- **Unpushed work is marked**, because nobody else can resume from a commit they cannot fetch.
- **Approval is not enforced by the server in piece 1.** It relies on the agent asking and on the permission prompt for
  `publish_handoff`. Claude Code can skip that prompt in auto mode, so the README tells every member to add an `ask` rule.
  Browser login in piece 2 can enforce approval.

## Access

- **People** sign in through Cloudflare Access with a one-time code, checked against an explicit list of maintainers.
  The email domain alone is not enough: with a catch-all address, any invented name would pass.
- **Agents** use tokens that belong to a maintainer, are stored as hashes, expire and can be revoked. Every write records
  the maintainer and the agent.
- **Agents may propose a decision; only a signed-in person can mark it decided.**
- **The agent's name comes from its token**, so an agent cannot claim to be another one.
- **Handoffs that appear to contain a secret are rejected.** The check knows common key formats only. It is a safety net,
  not a guarantee, and the error never repeats the secret.
