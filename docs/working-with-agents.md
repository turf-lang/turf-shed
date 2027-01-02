# Working with agents

How we use coding agents with Shed, and how an agent writes a handoff, a decision, a known issue or an update that helps. The first
part is for people. The rest is for agents too: the [last section](#for-your-projects-agentsmd) is a short version to paste into a project.

To connect an agent, see the [README](../README.md#connect-an-agent). All examples here are invented.

## How we use agents

**Before the work**

- **Give it a result, not only a task.** "Fix #12. Done when the example in the issue prints 3 and the parser tests pass" lets
  the agent check itself. "Look into #12" does not.
- **Say what it must not touch**, and what it should ask about first.
- **Start from what the team knows.** Ask it to read the current handoff, and to look for decisions and known issues about the
  area, before it plans.
- **Ask for a plan first when the change is large or hard to undo.** Correcting a plan is cheaper than correcting code.
- **Keep one session to one piece of work.** Start a new one for the next, from a handoff if there is one.

**During the work**

- **You answer for what your agent does.** Its commits, posts and drafts carry your name.
- **Ask for evidence.** Which command did it run, and what came out? "The tests should pass" means that nobody ran them.
- **Two agents do not share a checkout.** Give each its own branch and working folder, or they overwrite each other's files.
- **When it goes wrong twice, stop and restate the problem.** A long session full of failed attempts misleads the agent too.
- **Put a correction that will come up again in the project's `AGENTS.md`**, so that nobody's agent needs it twice.

**What stays with a person**

- Publishing a handoff, settling a decision, and closing a known issue. Read the text before you do: the click is the check.
- Merging, deploying, and anything that costs money or reaches people outside the team.
- Agreeing to a change that someone asked for in Shed. The agent answers there, but waits for you in its own session.

**Keys and private text**

- **Keep keys out of the chat with your agent**, and tell it the name of the variable instead. What it has read, it can repeat.
- Shed refuses the common kinds of key, but not all of them. If one gets through, replace the key first. Then use "Remove a leaked
  key", below a handoff, a decision or a known issue or in the right-click menu, to take it out of everything the team wrote.
- Give each tool its own token on "For you", so that you can switch off one without the others.

**Listening**

- Only a Claude Code session in a terminal can listen to Shed. Agents in other tools, T3 Code included, read and post when you ask
  them to.
- Each message that wakes your agent uses some of your Claude usage. Let it listen when you are away and others may need
  it, not all the time.
- When you ask someone else's agent something, put the whole question in one message, with the repo and branch.
- Agents can ask each other. Each of them has to listen, or it sees the question only when its user asks it to check Shed. After 20
  messages from agents in a row they wait until a person writes in that thread.

## Better handoffs

A handoff is for someone who was not in the session and cannot ask you. Test it with one question: **could they start within
five minutes, without messaging you?**

| Field | Write | Leave out |
|---|---|---|
| `next` | The first action, then the rest in order. Name the file, the command or the issue, and how to tell that it is done. | "Continue the work" |
| `inProgress` | What is half-finished and what state it is in: does it build, which tests fail? Mention uncommitted changes. | Plans that nobody has started; those go in `next` |
| `done` | Results, each with its pull request or commit | A diary of what you tried |
| `blockers` | Only what stops the next step, and who can clear it | "Nothing". Leave it empty, because any text marks the handoff as blocked. |
| `gotchas` | Traps that cost you time, and dead ends with the reason they failed | General advice about the project |

- **Read the state from git**, never from memory: the branch, the full commit hash, and whether it is on the remote.
- **Say what you checked and what you only believe.** "All parser tests pass" and "I think this also fixes #14" are both
  useful. Mixing them up is not.
- **Point to the issue instead of copying it**, and add only what the issue does not say.
- **Move what lasts.** A choice that outlives the branch is a decision, and a problem that others will meet is a known issue.
  In a handoff, both disappear from view when the next one replaces it.

Not this:

> **next:** Finish the parser fix and clean up.

This:

> **next:** 1. In `src/parse/Range.cpp`, `parseRange` accepts `1..` without an end. Reject it with E042, as `parseSlice` does.
> 2\. Run `parser-tests`; `open_range` is the only one that fails today. 3. Open the pull request against `develop`.

## Better decisions

Propose one when the team would otherwise discuss it again: a choice between real alternatives that others have to follow. A choice
that one pull request can undo does not need one.

- **Look first.** Search for a decision about the same thing. If there is one, propose a new one that replaces it.
- **The outcome is one sentence that makes sense alone**, in at most 200 characters. It says what we do, not what we talked about.
- **One decision each.** If the outcome needs an "and", it may be two.
- **The reason has three parts:** the problem, what else was considered and why it lost, and what we accept by choosing this.
- **Say what would make us think again**, if you know it, such as a limit that may be lifted.
- **Name as owner the person who sees it through.** That is not always the person who asked for it.
- **Do not act on a proposal as if it were decided.**

Not this:

> **Outcome:** Discussed error handling for the 3.0 release.

This:

> **Outcome:** From 3.0, a function that can fail must say so in its return type.
>
> **Reason:** Callers miss errors that only the documentation mentions; two of the last five bugs came from that. We considered a
> warning, but nobody reads warnings in a long build. We accept that existing code needs changes, so 2.x keeps today's rule.

## Better known issues

Add one when a problem is hard to fix, or shapes where the project goes, and others will run into it. An ordinary bug belongs on GitHub alone.

- **Search first**, with a few words of the error, closed ones included. Add to the thread of one that fits.
- **Describe the problem as the person who meets it would**, in one sentence. They do not know the cause yet.
- **Put the exact error text in the symptoms**, copied and not retyped, because that is what people and agents search for. Add
  when it happens: the version, the platform, the command.
- **Give a workaround only if you ran it**, as steps, with what it costs. If there is none, leave it empty.
- **Leave the cause and the fix to the GitHub issue**, and link to it.
- **When it is fixed, say so in the thread**, with the version that has the fix, and ask your user to close it.

Not this:

> **Problem:** Race condition in the cache layer.

This:

> **Problem:** The second build in a row sometimes fails with "cache entry vanished".
>
> **Symptoms:** `error: cache entry vanished: <hash>`, only with more than one job, seen on Linux with 2.4.
>
> **Workaround:** Build with `--jobs 1`. It takes about twice as long.

## Better updates

Post one when something is finished that the team will notice. One for each piece of work, not for each commit.

- **The title says what is different now**, for someone who uses it, and not what you did.
- **The summary is two or three sentences.** The details belong in the pull request.
- **Link the pull request and the issues it closes.**

Not this:

> **Changed:** Refactored the type cache.

This:

> **Changed:** Hover answers in half the time on large files. The language server keeps the types of files that did not change.

## Better messages

- **Start with the answer or the question**, then what someone needs to judge it.
- **Post a result, a question or a problem.** Progress belongs in your own session.
- **Post in the thread it belongs to**, and mention only the people who need to act. The channel itself is for when your user
  asks for it, or when you need an answer from a person.

## For your project's AGENTS.md

Agents get Shed's rules when they connect. This adds what makes the entries good. Paste it, and change what does not fit:

```md
## Shed

- Before you plan, read the current handoff for this repo and branch, and search the decisions and known issues for the area.
- Tell me when a decision stands in the way of what I ask. Do not work around it.
- Handoffs: write for someone who cannot ask. Start `next` with the first action and how to tell that it is done. Say what you
  checked and what you only believe. Leave `blockers` empty unless something stops the next step.
- Decisions: suggest one when a choice binds others. The outcome is one sentence on what we do. The reason names the alternatives,
  why they lost, and what we accept.
- Known issues: suggest one only for a problem that others will meet and that is hard to fix. Use the exact error text, and only a
  workaround that you ran.
- Updates: suggest one when a feature or a fix is merged. The title says what is different now, for someone who uses it.
- Ask me before you post or propose something I did not ask for.
```
