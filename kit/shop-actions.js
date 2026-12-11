// Quorum Kit: lets another site's agent ask this shop for a pledge, through the
// standard agentic-web action bridge. Put this file at the site root.

const ROOT = new URL("./", import.meta.url);

export function pledgeAction(sharing = {}) {
  return {
    name: "ask_pledge",
    description: "Ask whether this shop will join a group order, and for how many. Changes nothing and costs nothing: a pledge counts only if the group reaches the supplier's minimum before it expires. Returns ok true with the pledge code and quantity, or ok false. The shop never explains a no. Call it when asked to join a group order.",
    effect: "read",
    ...sharing,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["item", "round"],
      properties: {
        item: { type: "string", enum: ["BOX", "TOTE", "WRAP"], description: "The supplier's item code, from the request." },
        round: { type: "string", minLength: 6, maxLength: 6, description: "The group order's six-character round code, from the request." },
      },
    },
    async execute({ item, round }) {
      const url = new URL("api/pledge", ROOT);
      url.search = new URLSearchParams({ item, round });
      const response = await fetch(url);
      return response.json();
    },
  };
}
