import { catalogAction } from "../bulk-actions.js";
import { confirmOrder } from "../order.js";

export function registerActions(actions) {
  actions.register(catalogAction({ availability: "bridge", callerOrigins: ["*"] }));
  actions.register({
    name: "place_group_order",
    description: "Place a group order once the pledges reach the minimum. A window opens on this supplier's site, where every pledge is checked and the visitor confirms or cancels. Never ask for personal details. Returns ok true with the order reference, or ok false with the reason.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: ["__QUORUM__"],
    confirmsInWindow: true,
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["item", "quantity", "round", "codes"],
      properties: {
        item: { type: "string", enum: ["BOX", "TOTE", "WRAP"], description: "The item code from the request." },
        quantity: { type: "integer", minimum: 1, maximum: 5000, description: "The visitor's own quantity, without the pledges." },
        round: { type: "string", minLength: 6, maxLength: 6, description: "The round code from the request." },
        codes: { type: "array", maxItems: 10, items: { type: "string", maxLength: 80 }, description: "Every pledge code from the request, exactly as given." },
      },
    },
    execute: (order, context) => confirmOrder(order, context?.callerOrigin),
  });
}
