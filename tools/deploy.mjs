// Puts the five sites on Cloudflare Pages. Sign in first: npx wrangler login
//   node tools/deploy.mjs
// The shops' secrets are made here once and kept in secrets.live.json, which Git ignores.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const read = async (file) => JSON.parse(await readFile(at(file), "utf8"));
const save = (file, data) => writeFile(at(file), `${JSON.stringify(data, null, 2)}\n`);
const NAMES = {
  quorum: "quorum-miuthe", kiln: "little-kiln-demo", suds: "suds-club-demo",
  stacks: "paperback-alley-demo", bulk: "bulk-brothers-demo",
};

// Every argument below is fixed text without spaces, so the Windows shell is safe here.
function wrangler(args, cwd = root) {
  const run = spawnSync("npx", ["--yes", "wrangler@4", ...args], { cwd, encoding: "utf8", shell: true });
  return { ok: run.status === 0, text: `${run.stdout}${run.stderr}` };
}
function must(result, what) {
  if (!result.ok) { console.error(result.text); throw new Error(`Could not ${what}.`); }
  return result.text;
}

// --force: a Pages project, not a Worker. The sites use Pages Functions.
// 1. One project for each site. Cloudflare may add letters to a name that is taken.
const config = await read("config.json");
config.live ||= {};
for (const [id, name] of Object.entries(NAMES)) {
  if (config.live[id]) continue;
  const text = must(wrangler(["pages", "project", "create", name, "--production-branch", "main",
    "--compatibility-date", "2026-12-01", "--compatibility-flags", "global_fetch_strictly_public", "--force"]), `create ${name}`);
  const address = /https:\/\/[a-z0-9-]+\.pages\.dev/.exec(text)?.[0];
  if (!address) { console.error(text); throw new Error(`Cloudflare gave no address for ${name}.`); }
  config.live[id] = address;
  await save("config.json", config);
  console.log(`made ${address}`);
}

// 2. Secrets: a random signing key for each site, and the shops' private rules.
const rules = await read("secrets.example.json");
const secrets = existsSync(at("secrets.live.json")) ? await read("secrets.live.json") : {};
for (const id of Object.keys(rules)) secrets[id] ||= { SECRET: randomBytes(32).toString("hex"), POLICY: rules[id].POLICY || {} };
await save("secrets.live.json", secrets);

const built = spawnSync(process.execPath, [at("tools", "build.mjs"), "live"], { stdio: "inherit" });
if (built.status !== 0) throw new Error("The build failed.");

// 3. Upload.
await mkdir(at(".wrangler"), { recursive: true });
for (const [id, name] of Object.entries(NAMES)) {
  if (secrets[id]) {
    const file = path.join(".wrangler", `${id}.json`);
    await save(file, { SECRET: secrets[id].SECRET, POLICY: JSON.stringify(secrets[id].POLICY) });
    try { must(wrangler(["pages", "secret", "bulk", file, "--project-name", name]), `set ${id}'s secrets`); }
    finally { await rm(at(file), { force: true }); }
  }
  must(wrangler(["pages", "deploy", "public", "--project-name", name, "--branch", "main", "--commit-dirty=true"], at("dist-live", id)), `upload ${id}`);
  console.log(`live ${config.live[id]}`);
}
