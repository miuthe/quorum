const ROOT = new URL("./", import.meta.url);
export function catalogAction(sharing = {}) {
  return {
    name: "get_catalog",
    description: "Read this supplier's items, prices, minimum quantities and how a group order works. Changes nothing. Call it before answering about prices or minimums.",
    effect: "read",
    ...sharing,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    async execute() {
      const catalog = await (await fetch(new URL("catalog.json", ROOT))).json();
      const money = (cents) => `$${(cents / 100).toFixed(2)}`;
      return {
        supplier: catalog.supplier,
        page: ROOT.href,
        note: catalog.note,
        items: catalog.items.map((item) => ({ item: item.id, name: item.name, detail: item.detail, minimum: item.minimum, price: money(item.priceCents), priceElsewhereLoose: money(item.looseCents) })),
        groupOrders: "Several buyers may combine to reach a minimum. We check each shop's pledge with that shop before we accept.",
      };
    },
  };
}
