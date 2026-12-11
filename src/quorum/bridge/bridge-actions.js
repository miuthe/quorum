// Other sites may read what can be ordered as a group. Nothing about a visitor.
export function registerActions(actions) {
  actions.register({
    name: "get_quorum_state",
    description: "Read what can be ordered as a group through Quorum: items, minimums and prices, with links. It cannot see any visitor's order. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async execute() {
      const catalog = await (await fetch("__BULK__/catalog.json")).json();
      return { page: "__QUORUM__/", supplier: { name: catalog.supplier, page: "__BULK__/" }, items: catalog.items, note: catalog.note };
    },
  });
}
