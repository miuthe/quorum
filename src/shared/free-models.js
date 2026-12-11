// OpenRouter's free models are often busy. When one is, try the next free one, so the
// chat keeps working. Only applies when the visitor's chosen model is a free one.
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const FREE = [
  "google/gemma-4-31b-it:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-26b-a4b-it:free",
  "nvidia/nemotron-3.5-lightning:free",
];
const BUSY = new Set([404, 408, 429, 500, 502, 503, 529]);
const plain = window.fetch.bind(window);
const rested = new Map(); // model -> when to try it again

window.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  if ((request?.url || String(input)) !== ENDPOINT) return plain(input, init);
  let body;
  try { body = JSON.parse(request && !init?.body ? await request.clone().text() : init.body); } catch { return plain(input, init); }
  if (!String(body.model).endsWith(":free")) return plain(input, init);
  const all = [...new Set([body.model, ...FREE])];
  const now = Date.now();
  const ready = all.filter((model) => !(rested.get(model) > now));
  let response;
  for (const model of ready.length ? ready : all) {
    const options = { ...init, body: JSON.stringify({ ...body, model, ...(model.includes("ultra") && { reasoning: { effort: "medium" } }) }) };
    // A model that has not started to answer after 25 seconds counts as busy.
    const stop = new AbortController();
    const visitor = options.signal || request?.signal;
    visitor?.addEventListener("abort", () => stop.abort(visitor.reason), { once: true });
    options.signal = stop.signal;
    const late = setTimeout(() => stop.abort(), 25000);
    try {
      response = await plain(request ? new Request(request, options) : input, options);
    } catch (error) {
      if (visitor?.aborted) throw error;
      rested.set(model, now + 120000);
      response = Response.json({ error: { message: "The free AI models are busy.", code: 503 } }, { status: 503 });
      continue;
    } finally { clearTimeout(late); }
    if (!BUSY.has(response.status)) return response;
    console.info(`[free model] ${model} answered ${response.status}`);
    rested.set(model, now + 120000);
  }
  return response;
};
