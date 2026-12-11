// Miu's chat: a button in the bottom right corner that opens a panel on the same page.
import { art, lean } from "./miu.js";

const root = document.createElement("div");
root.id = "chat";
root.innerHTML = `
  <section id="assistant" role="dialog" aria-labelledby="ask-title" hidden>
    <div class="chat-head"><span class="face"></span><h2 id="ask-title" tabindex="-1">Miu</h2><div class="chat-tools"><button type="button" id="chat-new">New chat</button><button type="button" id="chat-settings" aria-pressed="false">Settings</button></div><button type="button" id="chat-close" aria-label="Close the chat"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16"/></svg></button></div>
    <div class="chat-body">
      <div class="hello"><span class="face"></span><p><b>Hi, I’m Miu!</b> Tell me what you need and how many. I’ll ask the other shops for you.</p></div>
      <p id="assistant-status" role="status">One second…</p>
      <div id="connect">
        <p>To talk, I need an AI account of yours. Pick one:</p>
        <button type="button" class="main" data-connect="openrouter">Connect OpenRouter</button>
        <button type="button" data-connect="otari">Connect Otari</button>
        <button type="button" data-connect="key">Paste an API key</button>
        <p class="small">OpenRouter is free. If its first model is busy, Miu tries other free ones. Please don’t type anything private.</p>
        <p class="small">No account? <a href="order.html">Order without the chat</a>, it takes a minute.</p>
      </div>
      <div id="suggestions"><p>Try one of these:</p><button type="button">I need 120 shipping boxes</button><button type="button">Get me 40 tote bags</button><button type="button">How does a group order work?</button></div>
      <div id="agent-app"><div data-ns-slot="header"></div><div class="assistant-panels"><div data-ns-slot="chat"></div><div data-ns-slot="agents"></div></div><div data-ns-slot="settings"></div></div>
    </div>
  </section>
  <p id="miu-says" hidden></p>
  <button type="button" id="miu" aria-expanded="false" aria-controls="assistant"><span class="face"></span><b>Chat<i> with Miu</i></b></button>`;
document.body.append(root);
for (const face of root.querySelectorAll(".face")) face.append(art("miu"));
lean(root.querySelector("#miu .face"));

const $ = (selector) => root.querySelector(selector);
const panel = $("#assistant");

/** A short message next to the button. An empty one hides it. */
export function say(words) {
  $("#miu-says").textContent = words;
  $("#miu-says").hidden = !words || !panel.hidden;
}

export function openChat(open = true) {
  panel.hidden = !open;
  $("#miu").setAttribute("aria-expanded", open);
  $("#miu").hidden = open;
  document.documentElement.classList.toggle("chat-open", open);
  if (open) $("#miu-says").hidden = true;
  try { sessionStorage.setItem("quorum-chat", open ? "1" : ""); } catch {}
  (open ? ($("#agent-app").dataset.key === "ready" && matchMedia("(hover: hover)").matches ? $("#ns-input") : $("#ask-title")) : $("#miu")).focus({ preventScroll: true });
}

$("#miu").onclick = () => openChat(panel.hidden);
$("#chat-close").onclick = () => openChat(false);
panel.addEventListener("keydown", (event) => { if (event.key === "Escape") openChat(false); });
document.addEventListener("click", (event) => {
  if (!event.target.closest("[data-open-chat]")) return;
  event.preventDefault();
  openChat();
});

$("#chat-new").onclick = () => { showSettings(false); $("#ns-newchat")?.click(); $("#ns-input")?.focus(); };
$("#chat-settings").onclick = () => showSettings(!panel.classList.contains("settings"));
function showSettings(open) {
  panel.classList.toggle("settings", open);
  $("#chat-settings").setAttribute("aria-pressed", open);
  $("#chat-settings").textContent = open ? "Back to chat" : "Settings";
  const settings = $("#agent-app .ns-settings");
  if (settings) settings.open = open;
}

// Plain buttons that press the official runtime's own connect buttons.
$("#connect").onclick = (event) => {
  const name = event.target.closest("button")?.dataset.connect;
  if (!name) return;
  const target = $(`#ns-connect-${name}`);
  if (target) { target.click(); return; }
  $("#agent-app").dataset.settings = "open";
  const settings = $("#agent-app .ns-settings");
  if (settings) settings.open = true;
  $("#ns-key")?.focus();
};
$("#suggestions").onclick = (event) => {
  const button = event.target.closest("button");
  const input = $("#ns-input");
  if (!button || !input) return;
  input.value = button.textContent;
  $("#ns-send").click();
};

// Asked for by a link, back from a sign-in, or reloaded by the runtime after a key was saved.
const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";
let wasOpen = false;
try { wasOpen = sessionStorage.getItem("quorum-chat") === "1"; } catch {}
const query = new URLSearchParams(location.search);
const signIn = query.has("code") || query.has("error");
if (signIn || query.has("chat") || (reloaded && wasOpen)) openChat();
// Keep the box above a phone's keyboard.
const fit = () => root.style.setProperty("--seen", `${visualViewport.height}px`);
if (window.visualViewport) { visualViewport.addEventListener("resize", fit); fit(); }
if (signIn) $("#agent-app").dataset.settings = "open"; // where the runtime says how the sign-in went
import("./assistant.js"); // finds #assistant, and loads the runtime when the panel first shows
