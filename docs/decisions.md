# Decisions

What is agreed for turf-shed, and why. Change an entry when the decision changes; git keeps the old version.

## Purpose

A project's current state tends to live in one person's notes, so only that person can resume the work. turf-shed is
shared project state with chat around it, not a Slack replacement.

It is built for the TurfLang maintainers first, and is open source so that other teams can run their own copy.

## Build order

Pieces are built in this order. Planning a piece may start while the team is still trying the one before it, and building
starts once a maintainer has approved the plan.

1. **Handoffs, API and MCP** (current; deployed, being tried by the team)
2. Login and web view (being built)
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

Piece 2 is built in steps, with a review after each:

1. Member emails and login checking (done)
2. The browser API, publishing the version that was read, and discarding drafts (done)
3. Screen research and design, approved before any screen is built (done)
4. Read-only screens (done)
5. Review and publish (done)
6. Access setup and deployment (current)
7. Remove publishing from agents, once approval in the browser works on the deployed copy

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
- **Cost:** a small team should fit Cloudflare's free plan, and features are designed to keep it that way. Access asks for
  payment details even on its free plan.
- **The web UI is a Next.js app in the same Worker**, run by OpenNext. Hono answers first and hands every address the APIs
  do not own to Next.js, so the pages cannot change how the APIs or the login check behave.
- **OpenNext rather than vinext.** Cloudflare suggests vinext for new apps, but it is in beta, and this app controls who can
  publish. OpenNext also keeps the Wrangler setup that the scripts rely on.
- **Development and tests need no build.** `wrangler.jsonc` describes local development, and the deployment config adds the
  built pages.
- **The browser has its own API at `/api`.** `/v1` and `/mcp` accept only tokens, `/api` accepts only logins, and all of
  them call the same functions.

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
- **Until piece 2 ships, approval is not enforced by the server.** It relies on the agent asking and on the permission
  prompt for `publish_handoff`. Claude Code can skip that prompt in auto mode, so the README tells every member to add an
  `ask` rule.
- **In piece 2, only a signed-in person can publish.** Agents lose publishing in both MCP and `/v1`, because either one
  would be a way around approval. Saving a draft returns a link where its author can review it. This stops an agent that
  has only a token, not one that controls its maintainer's browser or Cloudflare account.
- **Publishing in the browser names the version that was read.** If the draft has changed since, the server refuses, so
  nobody approves text they have not seen. The page then marks what changed, and Publish pauses briefly so that a
  double click cannot approve the new text.
- **Publishing takes one click, and discarding asks once.** The review page is itself the check before publishing, and a
  second question would soon be clicked without reading.
- **An author can discard a draft in the browser**, so unapproved drafts do not pile up. Editing stays with the agent for
  now.

## Access

- **People** sign in through Cloudflare Access with a one-time code, checked against an explicit list of maintainers.
  The email domain alone is not enough: with a catch-all address, any invented name would pass.
- **Access protects the whole domain except `/mcp`, `/v1/*` and `/health`**, so a new route is private unless someone
  exempts it.
- **The Worker verifies the signed login token itself.** Cloudflare's `ctx.access` does not reach a Worker that also serves
  static files.
- **A login is linked to a member by email**, which an admin sets. A signed-in person whose email belongs to no member is
  refused, and clearing the email locks them out at once. The API never returns emails.
- **Other sites cannot show the pages in a frame**, which could trick someone into clicking Publish.
- **Agents** use tokens that belong to a maintainer, are stored as hashes, expire and can be revoked. Every write records
  the maintainer and the agent.
- **Agents may propose a decision; only a signed-in person can mark it decided.**
- **The agent's name comes from its token**, so an agent cannot claim to be another one.
- **Handoffs that appear to contain a secret are rejected.** The check knows common key formats only. It is a safety net,
  not a guarantee, and the error never repeats the secret.

## Web view

- **Three screens first:** home (your drafts, then the current handoffs), a handoff with its branch's history, and the
  review of your own draft beside the handoff it would replace. Search, editing and token management come later.
- **turf-shed has its own look**, independent of any other TurfLang site: even spacing, rounded corners, one column and a
  muted blue. The strongest colour marks the draft waiting for approval; orange and red mean a warning or a discard.
  Headings are set in Gabarito and everything else in Albert Sans.
- **The next step is the headline**, in lists and on pages, because it is what someone picking up work needs first.
- **Home groups handoffs by repo**, and asks for drafts separately, so published handoffs never crowd them out.
- **"Blocked" means the blockers field has text**, so agents are told to leave it empty when nothing is blocking.
- **Every screen works on a phone**, including review and publish.
- **Notes are shown as plain text.** Rendering Markdown can come later if people miss it.
