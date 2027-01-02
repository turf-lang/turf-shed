import type { Redaction } from "./leak.ts";

export const UPDATE_LIST_LIMIT = 50;
export const TITLE_LIMIT = 100;
export const SUMMARY_LIMIT = 300;
export const LINK_LIMIT = 5;

export const UPDATE_KINDS = ["added", "fixed", "changed"] as const;
export type UpdateKind = (typeof UPDATE_KINDS)[number];

/** Something that was finished, told to the team. */
export type Update = Redaction & {
  id: number;
  kind: UpdateKind;
  /** What is different now, in one line. */
  title: string;
  /** One paragraph. */
  summary: string;
  repo: string;
  /** The addresses of GitHub issues and pull requests. */
  links: string[];
  author: string;
  /** The agent that posted it, for the author. */
  agent: string | null;
  revision: number;
  createdAt: string;
  editedAt: string | null;
};

export type GithubLink = { kind: "issue" | "pull"; repo: string; number: number; url: string };

/** Reads the address of an issue or a pull request, or of something on its page. Returns null for any other text. */
export function readGithubLink(text: string): GithubLink | null {
  const link = /^https:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/([1-9]\d{0,9})(?:[/?#]\S*)?$/i.exec(text.trim());
  if (!link) return null;
  const [repo, path, number] = [link[1]!, link[2]!.toLowerCase(), Number(link[3])];
  return { kind: path === "pull" ? "pull" : "issue", repo, number, url: `https://github.com/${repo}/${path}/${number}` };
}
