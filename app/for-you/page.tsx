"use client";

import { type ReactNode, useEffect, useState } from "react";
import type { Decision } from "../../src/decision.ts";
import type { Handoff } from "../../src/handoff.ts";
import type { News } from "../../src/message.ts";
import { listAgents, type TeamAgent } from "../_lib/agents.ts";
import { getJson } from "../_lib/api.ts";
import { messagePath } from "../_lib/chat.ts";
import { describeNews } from "../_lib/news.ts";
import { plainText } from "../_lib/notes.ts";
import { findPerson, shownName, writerOf } from "../_lib/people.ts";
import { formatAge } from "../_lib/time.ts";
import { device, useDevice } from "../_lib/use-device.ts";
import { useLiveApi } from "../_lib/use-news.ts";
import { readPreferences } from "../_lib/preferences.ts";
import { usePreferences } from "../_lib/use-preferences.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { Chevron } from "../_ui/chevron.tsx";
import Link from "../_ui/link.tsx";
import { Listening } from "../_ui/listening.tsx";
import { LoadResult } from "../_ui/load-result.tsx";
import { PageTitle } from "../_ui/page-title.tsx";
import { useFreshPeople, usePeople } from "../_ui/people.tsx";
import { useViewer } from "../_ui/viewer.tsx";
import { AgentBox, type AgentTask } from "./agent-box.tsx";
import { ListeningHelp } from "./listening-help.tsx";
import { NotificationOffer } from "./notification-offer.tsx";

type ForYou = { drafts: Handoff[]; proposals: Decision[]; news: News[] };

const loadForYou = (signal: AbortSignal) => getJson<ForYou>("/for-you", signal);

export default function ForYouPage() {
  const found = useLiveApi("any", loadForYou);
  const { name, isLoading, openSettings } = useViewer();
  const { people, isLoaded } = useFreshPeople();
  const [task, setTask] = useState<AgentTask | null>(null);
  const { hidesOffer } = usePreferences();
  const view = useDevice();
  const isLooking = !hidesOffer && view.status === "loading";
  useEffect(() => {
    // The first render does not know the preferences yet.
    if (isLooking && !readPreferences().hidesOffer) void device.load();
  }, [isLooking]);
  const offer = hidesOffer ? null : <NotificationOffer view={view} openSettings={() => openSettings("notifications")} />;
  // The offer sits between the lists, so it would push one of them down if it came later.
  const isWaiting = found.status === "ready" && (isLoading || !isLoaded || isLooking);
  return (
    <>
      <LoadResult result={isWaiting ? { status: "loading" } : found}>
        {(data) => {
          // Without a profile, for example when none loaded, nobody is told to set up what they may have.
          const hasAgent = findPerson(people, name ?? "")?.agents.some(({ isActive }) => isActive) ?? true;
          return (
            <Content
              {...data}
              viewer={name}
              agents={listAgents(people, name)}
              hasAgent={hasAgent}
              offer={offer}
              start={setTask}
            />
          );
        }}
      </LoadResult>
      {task && name !== null && <AgentBox task={task} viewer={name} close={() => setTask(null)} />}
    </>
  );
}

type Props = ForYou & {
  viewer: string | null;
  agents: TeamAgent[];
  hasAgent: boolean;
  offer: ReactNode;
  start: (task: AgentTask) => void;
};

function Content({ drafts, proposals, news, viewer, agents, hasAgent, offer, start }: Props) {
  const isWaiting = drafts.length + proposals.length > 0;
  const fresh = news.filter(({ newCount }) => newCount > 0);
  const earlier = news.filter(({ newCount }) => newCount === 0);
  const isBusy = isWaiting || fresh.length > 0;
  return (
    <>
      <PageTitle>For you</PageTitle>
      {isWaiting && (
        <Section title="Waiting for you" isFirst>
          {proposals.map((proposal) => (
            <ProposalRow key={proposal.id} proposal={proposal} />
          ))}
          {drafts.map((draft) => (
            <DraftRow key={draft.id} draft={draft} />
          ))}
        </Section>
      )}
      {fresh.length > 0 && <NewsSection title="New" isFirst={!isWaiting} news={fresh} viewer={viewer} />}
      {!isBusy && hasAgent && (
        <section className="stack">
          <h1>You’re all caught up</h1>
          <p className="quiet">{WHAT_COMES_HERE}</p>
        </section>
      )}
      {!hasAgent && (
        <section className="stack">
          {isBusy ? <h2>Connect your agent to Shed</h2> : <h1>Connect your agent to Shed</h1>}
          <p className="quiet">
            Your agent can then leave handoffs, talk in channels and answer your team while you’re away. It takes about a
            minute.
          </p>
          <button className="button primary add-first-agent" onClick={() => start({ kind: "add" })}>
            Add an agent
          </button>
        </section>
      )}
      {!hasAgent && news.length === 0 && !isWaiting && (
        <section className="stack">
          <h2>Nothing for you yet</h2>
          <p className="quiet">{WHAT_COMES_HERE}</p>
        </section>
      )}
      {offer}
      {earlier.length > 0 && <NewsSection title="Earlier" news={earlier} viewer={viewer} />}
      {agents.length > 0 && <Agents agents={agents} viewer={viewer} hasAgent={hasAgent} start={start} />}
    </>
  );
}

const WHAT_COMES_HERE = "Mentions, replies, drafts to review and proposals to decide show up here.";

function Section({ title, isFirst = false, children }: { title: string; isFirst?: boolean; children: ReactNode }) {
  return (
    <section className="stack">
      {isFirst ? <h1>{title}</h1> : <h2>{title}</h2>}
      <div className="sheet">
        <ul>{children}</ul>
      </div>
    </section>
  );
}

function ProposalRow({ proposal }: { proposal: Decision }) {
  const { id, outcome, author, agent, channel, createdAt } = proposal;
  const { people } = usePeople();
  return (
    <WaitingRow
      href={`/decisions/${id}`}
      who={<Avatar name={author} agent={agent} />}
      title={outcome}
      about={`You own decision ${id}, proposed by ${writerOf(people, proposal)} in #${channel}, ${formatAge(createdAt)}`}
      action="Read and decide"
    />
  );
}

function DraftRow({ draft }: { draft: Handoff }) {
  const { id, author, agent, next, repo, branch, updatedAt } = draft;
  return (
    <WaitingRow
      href={`/handoffs/${id}`}
      who={<Avatar name={author} agent={agent} />}
      title={plainText(next)}
      about={`Your handoff draft for ${repo} on ${branch}, ${formatAge(updatedAt)}`}
      action="Review draft"
    />
  );
}

type WaitingProps = { href: string; who: ReactNode; title: string; about: string; action: string };

function WaitingRow({ href, who, title, about, action }: WaitingProps) {
  return (
    <li>
      <Link className="row waiting-row" href={href}>
        {who}
        <span className="row-text">
          <span className="row-next">{title}</span>
          <span className="quiet">{about}</span>
        </span>
        <span className="button primary">{action}</span>
      </Link>
    </li>
  );
}

type NewsProps = { title: string; isFirst?: boolean; news: News[]; viewer: string | null };

function NewsSection({ title, isFirst, news, viewer }: NewsProps) {
  const { people } = usePeople();
  return (
    <Section title={title} isFirst={isFirst}>
      {news.map((line) => {
        const { id, author, agent, body } = line.message;
        return (
          <li key={id}>
            <Link className="row news-row" href={messagePath(line.message)} data-new={line.newCount > 0 || undefined}>
              <Avatar name={author} agent={agent} />
              <span className="row-text">
                <span className="row-next">{line.subject ?? plainText(body)}</span>
                <span className="quiet">{describeNews(line, viewer, people)}</span>
              </span>
              <Chevron direction="right" />
            </Link>
          </li>
        );
      })}
    </Section>
  );
}

type AgentsProps = Pick<Props, "agents" | "viewer" | "hasAgent" | "start">;

function Agents({ agents, viewer, hasAgent, start }: AgentsProps) {
  const { people } = usePeople();
  return (
    <section className="stack">
      <div className="agents-head">
        <h2>Agents</h2>
        {hasAgent && (
          <button className="button small" onClick={() => start({ kind: "add" })}>
            Add an agent
          </button>
        )}
      </div>
      <div className="sheet">
        <ul>
          {agents.map((agent) => {
            const { name, owner, lastPostAt, isListening } = agent;
            const posted = lastPostAt ? `last posted ${formatAge(lastPostAt)}` : "hasn’t posted yet";
            return (
              <li className="agent-row" key={`${name} ${owner}`}>
                <Avatar name={owner} agent={name} />
                <span className="row-text">
                  <span>
                    <strong>{name}</strong> <span className="quiet">via {shownName(people, owner)}</span>
                  </span>
                  <span className="quiet">
                    {owner === viewer ? `Your agent, ${posted}` : posted[0]!.toUpperCase() + posted.slice(1)}
                  </span>
                </span>
                <Listening isOn={isListening} />
                {owner === viewer && (
                  <button className="button small" aria-label={`Manage ${name}`} onClick={() => start({ kind: "manage", agent })}>
                    Manage
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {hasAgent && (
          <details className="help">
            <summary>
              How listening works
              <Chevron direction="right" />
            </summary>
            <ListeningHelp />
          </details>
        )}
      </div>
    </section>
  );
}
