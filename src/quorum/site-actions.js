import { App } from "./app.js";

export function registerActions(actions) {
  actions.register({
    name: "get_quorum_state",
    description: "Read the items and minimums, and the current group order: round code, quantities, pledges, total, what is missing, and links to the shops and supplier. Changes nothing. Call it before answering about the order.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => App.page.state(),
  });
  actions.register({
    name: "start_quorum",
    description: "Start a group order on the page, only when the visitor asks. A new item starts a new round and drops earlier pledges; a new quantity of the same item keeps them. Returns the state.",
    effect: "write",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["item", "quantity"],
      properties: {
        item: { type: "string", enum: ["BOX", "TOTE", "WRAP"], description: "The item code." },
        quantity: { type: "integer", description: "How many the visitor needs for themselves." },
      },
    },
    execute: (args) => App.page.start(args),
  });
  actions.register({
    name: "add_pledge",
    description: "Add one shop's pledge to the page, only when the visitor asks for a group order and that shop gave a code. The page checks the code with the shop itself, so a wrong code is refused. Returns the state.",
    effect: "write",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["shop", "code"],
      properties: {
        shop: { type: "string", enum: ["little_kiln", "suds_club", "paperback_alley"], description: "The shop that gave the code." },
        code: { type: "string", maxLength: 80, description: "The pledge code, exactly as given." },
      },
    },
    execute: (args) => App.page.addPledge(args),
  });
  actions.register({
    name: "show_order",
    description: "Show a placed order on the page, only when the visitor asks to order and the supplier returned a reference. The page checks it with the supplier. Returns the state.",
    effect: "write",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["reference"],
      properties: { reference: { type: "string", maxLength: 20, description: "The supplier's order reference, exactly as given." } },
    },
    execute: (args) => App.page.showOrder(args),
  });
}
