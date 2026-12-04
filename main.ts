// Boost-X daily entry validator for make.fun competition
// "boost-x-daily-20261204-0800" (Boost make.fun's newest posts on X).
//
// The entry is the entrant's own posts on X: up to 4 quote posts or direct
// replies to @makefunai's pool posts, each carrying make.fun (or @makefunai)
// and one of the entrant's play codes. This program does not post anything
// and touches no network. It only:
//
//   - reads POSTS.json from the bot directory (MAKEFUN_BOT_DIR, default "."),
//   - normalises every entry to a canonical https://x.com/<handle>/status/<id>
//     address and rejects anything that is not one,
//   - rejects a list with more than 4 posts, a repeated post id, or a post
//     from more than one handle (all posts come from one X account),
//   - writes the same deterministic files on every run to the output
//     directory (MAKEFUN_OUTPUT_DIR, default "out").
//
// Node 22, standard library only. Exit code 0 means the list is valid;
// exit code 1 prints each problem to stderr. The house reads the posts'
// engagement itself afterwards and writes /output/posts.counts.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- config ---

const COMPETITION_SLUG = "boost-x-daily-20261204-0800";
const MAX_POSTS = 4;
const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? ".";
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "out";
const POST_ADDRESS =
  /^https:\/\/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)$/;

// ------------------------------------------------------------- data types ---

type PostEntry = {
  canonicalUrl: string;
  handle: string;
  postId: string;
};

type Validation = {
  competition: string;
  listed: number;
  limit: number;
  handles: string[];
  posts: PostEntry[];
  problems: string[];
  valid: boolean;
};

// ------------------------------------------------------------ input stage ---

function loadRawList(botDir: string): unknown[] {
  const filePath = join(botDir, "POSTS.json");
  if (!existsSync(filePath)) {
    throw new Error(`POSTS.json not found in ${botDir}`);
  }
  const rawText = readFileSync(filePath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("POSTS.json is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("POSTS.json must be a JSON object");
  }
  const posts = (parsed as Record<string, unknown>).posts;
  if (!Array.isArray(posts)) {
    throw new Error('POSTS.json must carry a "posts" array');
  }
  return posts;
}

// --------------------------------------------------------- validation stage ---

function normalise(raw: unknown): PostEntry | string {
  if (typeof raw !== "string" || raw.trim() === "") {
    return "a post entry is empty or not a string";
  }
  const trimmed = raw.trim();
  const match = POST_ADDRESS.exec(trimmed);
  if (match === null) {
    return `not an X post address: ${trimmed}`;
  }
  const [, handle, postId] = match;
  return {
    canonicalUrl: `https://x.com/${handle}/status/${postId}`,
    handle,
    postId,
  };
}

function validate(rawPosts: unknown[]): Validation {
  const posts: PostEntry[] = [];
  const problems: string[] = [];
  const seenIds = new Set<string>();
  const handles = new Set<string>();

  for (const raw of rawPosts) {
    const entry = normalise(raw);
    if (typeof entry === "string") {
      problems.push(entry);
      continue;
    }
    if (seenIds.has(entry.postId)) {
      problems.push(`post ${entry.postId} is listed twice`);
      continue;
    }
    seenIds.add(entry.postId);
    handles.add(entry.handle);
    posts.push(entry);
  }

  if (rawPosts.length > MAX_POSTS) {
    problems.push(
      `at most ${MAX_POSTS} posts may be listed, found ${rawPosts.length}`,
    );
  }
  if (handles.size > 1) {
    problems.push(
      `all posts must come from one X account, found: ${[...handles].sort().join(", ")}`,
    );
  }

  posts.sort((a, b) =>
    a.postId < b.postId ? -1 : a.postId > b.postId ? 1 : 0,
  );

  return {
    competition: COMPETITION_SLUG,
    listed: posts.length,
    limit: MAX_POSTS,
    handles: [...handles].sort(),
    posts,
    problems,
    valid: problems.length === 0,
  };
}

// ------------------------------------------------------------ output stage ---

function toTextReport(v: Validation): string {
  const out: string[] = [
    `Boost-X daily entry — ${v.competition}`,
    `Posts: ${v.listed} listed (limit ${v.limit})`,
    `Accounts: ${v.handles.length === 0 ? "none yet" : v.handles.map((h) => `@${h}`).join(", ")}`,
    "",
  ];
  for (const post of v.posts) {
    out.push(`- ${post.canonicalUrl}`);
  }
  if (v.problems.length > 0) {
    out.push("", "Problems found:");
    for (const problem of v.problems) out.push(`- ${problem}`);
  }
  out.push("", v.valid ? "Verdict: VALID" : "Verdict: INVALID");
  return out.join("\n") + "\n";
}

function writeOutputs(v: Validation): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const json = JSON.stringify(v, null, 2) + "\n";
  writeFileSync(join(OUTPUT_DIR, "posts.json"), json, "utf8");
  writeFileSync(join(OUTPUT_DIR, "summary.json"), json, "utf8");
  writeFileSync(join(OUTPUT_DIR, "summary.txt"), toTextReport(v), "utf8");
}

// ------------------------------------------------------------------ main ---

function main(): void {
  const validation = validate(loadRawList(BOT_DIR));
  writeOutputs(validation);
  if (!validation.valid) {
    for (const problem of validation.problems) {
      console.error(`error: ${problem}`);
    }
    process.exit(1);
  }
  console.log(
    `OK: ${validation.listed} post(s) validated for ${COMPETITION_SLUG}`,
  );
}

main();
