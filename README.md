# turf-shed

A shared place for a small team, and the coding agents they work with, to keep track of a project.

On many projects, one person knows what is half-finished, what comes next and why things are the way they are. When that
person is away, work stops. turf-shed is meant to hold that knowledge where the whole team can reach it. It is built
around **handoffs**: short, structured notes that say where work stopped and how to pick it up.

It is made for the maintainers of [TurfLang](https://github.com/turf-lang), and any team can run its own copy.

## Status

**Early development.** Handoffs work on your own machine, through an MCP server and an HTTP API. There is no web page or
deployment guide yet. This is the plan, in order:

1. **Handoffs**, with an HTTP API and an MCP server, so an agent can draft a handoff and a teammate's agent can resume
   from it
2. **Login and a web view**
3. **Decisions**, with an owner, an outcome and the reason
4. **Channels and threads**
5. **Live updates**
6. **Known issues**, linked to GitHub

The reasoning behind the design is in [docs/decisions.md](docs/decisions.md).

## How it will work

- **You host it.** Each team runs its own copy in its own Cloudflare account and keeps its own data. It is designed to
  fit Cloudflare's free plan for a small team.
- **Agents draft, people approve.** An agent can write a handoff, but it asks its maintainer before publishing.
- **Every entry has a person behind it.** What an agent writes is recorded under the maintainer it works for.

## Run it locally

You need Node 24 or later and pnpm. You do not need a Cloudflare account.

```sh
git clone https://github.com/turf-lang/turf-shed.git
cd turf-shed
pnpm install
pnpm db:migrate
pnpm admin add-member alice
pnpm admin create-token alice "Claude Code"   # prints the token once
pnpm dev
```

## Connect an agent

With the Worker running, add it to Claude Code for all your projects:

```sh
export SHED_TOKEN=shed_...
claude mcp add --scope user --transport http turf-shed http://localhost:8787/mcp --header "Authorization: Bearer $SHED_TOKEN"
```

Claude Code keeps the token in its own config file on your computer. Any other agent that supports MCP over HTTP can
connect with the same URL and header.

**Then make publishing always ask you.** A published handoff cannot be changed or deleted, and in auto mode Claude Code
may publish without a prompt. Add this rule to `~/.claude/settings.json`:

```json
{
  "permissions": {
    "ask": ["mcp__turf-shed__publish_handoff"]
  }
}
```

Now you can say "hand off this work" at the end of a session. Your agent drafts the handoff, shows it to you, and
publishes it once you approve. A teammate can say "resume the work on this branch" and their agent reads it.

## Use the API directly

Save a draft:

```sh
curl http://localhost:8787/v1/handoffs \
  -H "Authorization: Bearer $SHED_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "repo": "example/compiler",
    "branch": "main",
    "commit": "0123456789abcdef0123456789abcdef01234567",
    "pushed": true,
    "done": "The parser handles range patterns.",
    "inProgress": "",
    "next": "Add code generation for them.",
    "blockers": "",
    "gotchas": ""
  }'
```

Then publish it, using the `id` from the answer:

```sh
curl http://localhost:8787/v1/handoffs/<id>/publish \
  -H "Authorization: Bearer $SHED_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"replaces": null}'
```

### Requests

Every request needs a token. A draft is visible only to the member who owns it.

| Request | What it does |
|---|---|
| `GET /v1/handoffs?repo=&branch=` | Lists up to 50 handoffs, the current ones first. Both filters are optional. |
| `GET /v1/handoffs/:id` | Reads one handoff. |
| `POST /v1/handoffs` | Saves a draft. All nine fields are required, but only `next` and the git fields must have a value. |
| `PATCH /v1/handoffs/:id` | Changes some fields of your own draft. |
| `POST /v1/handoffs/:id/publish` | Publishes your own draft. |

Publishing needs `replaces`: the id of the current handoff for that repo and branch, or `null` if there is none. If
that is wrong, the answer is `409` with the real current handoff, so nobody replaces notes they have not read.

Deployment instructions will come with the first piece that is useful to deploy.

## Contributing

Read [AGENTS.md](AGENTS.md) first. It covers the layout, the comment rules and the commit format, for people as well as
agents. Run `pnpm check` before you commit.

## License

[Apache License 2.0](LICENSE)
