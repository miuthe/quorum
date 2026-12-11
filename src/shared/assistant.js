import "./free-models.js";
// Boots the official agentic-web runtime in #agent-app.
let booting = null;

export function bootAssistant() {
  booting ||= start();
  return booting;
}

async function start() {
  const status = document.querySelector("#assistant-status");
  const base = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", {
      originUrl: base,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
    });
    const ask = engine.onConsent;
    engine.onConsent = async (info) => {
      const answer = ask(info);
      const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].pop();
      const title = card?.querySelector(".ns-consent-title");
      if (title) {
        card.setAttribute("role", "group");
        card.setAttribute("aria-label", title.textContent);
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
      const decision = await answer;
      if (document.activeElement === document.body) document.querySelector("#ns-input")?.focus({ preventScroll: true });
      return decision;
    };
    const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
    status.textContent = needsKey ? "The chat needs an AI account." : "Ready.";
    const root = document.querySelector("#agent-app");
    root.dataset.key = needsKey ? "missing" : "ready";
    plainText(root);
    const input = root.querySelector("#ns-input");
    const shorten = () => { if (/guidance/.test(input.placeholder)) input.placeholder = "Add a detail…"; };
    if (input) new MutationObserver(shorten).observe(input, { attributeFilter: ["placeholder"] });
    return engine;
  } catch (error) {
    status.textContent = "The chat could not load. The rest of the page still works.";
    console.error("Assistant startup failed", error);
    return null;
  }
}

// The official status line names functions. Say what is going on instead.
function plainStatus(words) {
  if (/^(Asking|Contacting) (?!Shop Scout)/.test(words)) return words;
  if (/place group order/i.test(words)) return "Waiting for you in Bulk Brothers’ window…";
  if (/add pledge/i.test(words)) return "Checking each promise with the shop…";
  if (/shop scout/i.test(words)) return "Asking the other shops…";
  if (/ask pledge|kiln|suds|alley|stacks/i.test(words)) return "The shops are answering…";
  if (/bulk/i.test(words)) return "Bulk Brothers is checking the order…";
  return "Miu is thinking…";
}

// The official chat decorates some messages with emoji. Show words only.
function plainText(root) {
  const strip = (node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = node.nodeType === Node.TEXT_NODE ? node : walker.nextNode(); text; text = walker.nextNode()) {
      const words = text.data.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+\s?/gu, "");
      const kind = text.parentElement?.className;
      const said = kind === "ns-turn-status-text" ? plainStatus(words) : words;
      if (said !== text.data) text.data = said;
    }
  };
  strip(root);
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === "characterData") strip(change.target);
      else change.addedNodes.forEach(strip);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}

// Load the runtime only when the visitor gets near it, or comes back from a sign-in.
const section = document.querySelector("#assistant");
if (section) {
  if (new URLSearchParams(location.search).has("code")) bootAssistant();
  else if (section.tagName === "DETAILS") section.addEventListener("toggle", bootAssistant, { once: true });
  else new IntersectionObserver((entries, observer) => {
    if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); bootAssistant(); }
  }, { rootMargin: "600px" }).observe(section);
}
