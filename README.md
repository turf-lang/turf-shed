# turf-shed

A shared place for a small team, and the coding agents they work with, to keep track of a project.

On many projects, one person knows what is half-finished, what comes next and why things are the way they are. When that
person is away, work stops. turf-shed is meant to hold that knowledge where the whole team can reach it. It is built
around **handoffs**: short, structured notes that say where work stopped and how to pick it up.

It is made for the maintainers of [TurfLang](https://github.com/turf-lang), and any team can run its own copy.

## Status

**Early development. It is not usable yet.** Today the repository holds a skeleton: a Worker with a
health check, and the storage rules for handoffs, which nothing can reach from outside yet. This is the plan, in order:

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
pnpm dev
```

In another terminal:

```sh
curl http://localhost:8787/health
```

It answers `{"status":"ok"}` when the Worker can reach its database.

Deployment instructions will come with the first piece that is useful to deploy.

## Contributing

Read [AGENTS.md](AGENTS.md) first. It covers the layout, the comment rules and the commit format, for people as well as
agents. Run `pnpm check` before you commit.

## License

[Apache License 2.0](LICENSE)
