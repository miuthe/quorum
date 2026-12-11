// Builds the five sites into <dist or dist-live>/<site>/{public,functions,lib}.
//   node tools/build.mjs local
//   node tools/build.mjs live      (needs a "live" block in config.json)
import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const mode = process.argv[2] || "local";
const origins = JSON.parse(await readFile(at("config.json"), "utf8"))[mode];
const folder = mode === "live" ? "dist-live" : "dist";
if (!origins) throw new Error(`config.json has no "${mode}" block.`);

const SKILL = at("vendor", "agentify-website");
const template = await readFile(path.join(SKILL, "templates", "network.hocon"), "utf8");

// The official template's shared rules, so every site stays in step with the kit.
function rule(name, readAction, cannot) {
  const match = new RegExp(`"${name}": """\\r?\\n([\\s\\S]*?)\\r?\\n"""`).exec(template);
  if (!match) throw new Error(`The template has no ${name}.`);
  return match[1]
    .split(/\r?\n/).map((line) => (line.startsWith("TODO:") ? cannot : line)).join("\n")
    .replaceAll("website_<read_action>", `website_${readAction}`);
}

export const SITES = {
  quorum: {
    brand: "Miu", network: "quorum", front: "quorum_host", color: "#2038d8",
    description: "I'm Miu. Tell me what you need and how many, and I'll find enough people to order it.",
    tools: ["get_quorum_state", "start_quorum", "add_pledge", "show_order"],
    read: "get_quorum_state",
    cannot: "This site cannot take payments, track deliveries, add suppliers or invite shops that are not listed.",
    queries: ["I need 120 shipping boxes. Can you get the group to 500?", "Who has joined so far?", "Start again with 40 tote bags.", "Can I pay by card here?"],
    peers: ["kiln", "suds", "stacks", "bulk"],
  },
  kiln: shop("Little Kiln", "little_kiln", "kiln_keeper", "#a63d1c", "KILN", "handmade cups, bowls and vases"),
  suds: shop("Suds Club", "suds_club", "suds_helper", "#7a3fb0", "SUDS", "small-batch soap"),
  stacks: shop("Paperback Alley", "paperback_alley", "alley_clerk", "#1d4d3a", "STACKS", "second-hand books by post"),
  bulk: {
    brand: "Bulk Brothers", network: "bulk_brothers", front: "bulk_clerk", color: "#1a1a1a",
    description: "I can tell you our prices and minimums, and take a group order.",
    tools: ["get_catalog", "place_group_order"], read: "get_catalog",
    cannot: "This site cannot take payments, sell below a minimum or change a price.",
    queries: ["What is the minimum for shipping boxes?", "How much is a tote bag?", "Can I buy just ten boxes?"],
    peers: [],
  },
};

function shop(brand, network, front, color, code, sells) {
  return {
    brand, network, front, color, code, sells, shop: true,
    description: `I can say whether ${brand} will join a group order.`,
    tools: ["ask_pledge"], read: "ask_pledge",
    cannot: "This site's assistant cannot sell, take payments or explain why the shop says no.",
    queries: ["Will you join a group order for BOX, round 7K2MQ4?", "Why did you say no?"],
    peers: [],
  };
}

function manifest(site) {
  return {
    brand: site.brand,
    networks: [{
      name: site.network, front_man: site.front, hocon: `./${site.network}.network.json`,
      description: site.description, tags: ["agentified-website", "group-order"], sample_queries: site.queries,
    }],
    llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
    allowed_peers: site.peers.map((id) => origins[id]),
    peer_policy: {
      mode: "closed", deny_origins: [],
      note: site.peers.length ? "Calls the sites in allowed_peers after the visitor agrees." : "Local agents and page-local actions only.",
    },
    agent_mcp: {
      protocol: "nsdeploy-agent-mcp/v1", network: site.network, front_man: site.front, available: false,
      reason: "This is a static bundle; a public MCP facade requires an application host.",
    },
    theme: { primary: site.color },
    linking: {
      protocol: "nsdeploy-link/v1",
      exports: [{ network: site.network, front_man: site.front, aliases: [site.network, site.front], url: site.network }],
      imports: [], link_updates: { mode: "browser-local" },
    },
    deployment: {
      mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true,
      direct_mcp_requires_cors: true, public_mcp_facade: false,
    },
    actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: site.tools },
  };
}

function headers(site) {
  const open = ["/agent-manifest.json", `/${site.network}.network.json`, "/links.json", "/agent-mcp.json",
    "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json", "/catalog.json"];
  return `${open.map((file) => `${file}\n  Access-Control-Allow-Origin: *`).join("\n")}
/runtime/sandbox-worker.js
  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`;
}

const TEXT = new Set([".html", ".js", ".css", ".json", ".hocon"]);
async function fill(folder, vars) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "runtime" && entry.name !== "fonts") await fill(file, vars);
    } else if (TEXT.has(path.extname(entry.name))) {
      const before = await readFile(file, "utf8");
      const after = before.replace(/__([A-Z_]+?)__/g, (whole, key) => (Object.hasOwn(vars, key) ? vars[key] : whole));
      if (after !== before) await writeFile(file, after);
    }
  }
}

await rm(at(folder), { recursive: true, force: true });
let failed = false;
for (const [id, site] of Object.entries(SITES)) {
  const out = at(folder, id);
  const pub = path.join(out, "public");
  await mkdir(path.join(pub, "fonts"), { recursive: true });
  await cp(at("src", "shared"), pub, { recursive: true });
  if (site.shop) await cp(at("src", "shop"), out, { recursive: true });
  await cp(at("src", id), id === "bulk" ? out : pub, { recursive: true });
  await cp(at("src", "quorum", "fonts"), path.join(pub, "fonts"), { recursive: true });
  await cp(path.join(SKILL, "runtime"), path.join(pub, "runtime"), { recursive: true });
  await mkdir(path.join(out, "lib"), { recursive: true });
  for (const file of ["pledge.js", "shop-api.js"]) await cp(at("kit", file), path.join(out, "lib", file));
  if (site.shop) await cp(at("kit", "shop-actions.js"), path.join(pub, "shop-actions.js"));
  if (id === "quorum") await cp(at("kit"), path.join(pub, "kit"), { recursive: true });
  if (id === "quorum") await cp(at("kit", "README.md"), path.join(pub, "kit", "README.txt"));
  if (site.shop) {
    const hocon = path.join(pub, "shop.hocon");
    await cp(hocon, path.join(pub, `${site.network}.hocon`));
    await rm(hocon);
  }
  await writeFile(path.join(pub, "agent-manifest.json"), `${JSON.stringify(manifest(site), null, 2)}\n`);
  await writeFile(path.join(pub, "links.json"), `${JSON.stringify({ version: 1, networks: { [site.network]: {} } }, null, 2)}\n`);
  await writeFile(path.join(pub, "_headers"), headers(site));
  const vars = {
    GROUNDING: rule("grounding_rules", site.read, site.cannot),
    PARTNER_RULES: rule("partner_rules", site.read, ""),
    CRUSE_RULES: rule("cruse_rules", site.read, ""),
    BRAND: site.brand, NETWORK: site.network, FRONT: site.front, CODE: site.code || "", SELLS: site.sells || "",
    QUERIES: JSON.stringify(site.queries), COLOR: site.color, DESCRIPTION: site.description,
  };
  for (const [key, origin] of Object.entries(origins)) vars[key.toUpperCase()] = origin;
  // Rules hold no __NAMES__, so one pass is enough.
  await fill(out, vars);
  const run = spawnSync(process.execPath, [
    path.join(SKILL, "scripts", "build_network.mjs"), path.join(pub, `${site.network}.hocon`),
    "--manifest", path.join(pub, "agent-manifest.json"),
  ], { encoding: "utf8" });
  const notes = `${run.stdout}${run.stderr}`.split(/\r?\n/).filter((line) => /^(WARNING|ERROR)/.test(line));
  console.log(`${run.status === 0 ? "ok  " : "FAIL"} ${id}`);
  for (const line of notes) console.log(`     ${line}`);
  if (run.status !== 0) { failed = true; console.log(run.stdout + run.stderr); }
}
if (failed) process.exitCode = 1;
