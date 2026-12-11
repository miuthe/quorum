import { pledgeAction } from "../shop-actions.js";
// Any site may ask: a yes is conditional and a no never says why.
export function registerActions(actions) {
  actions.register(pledgeAction({ availability: "bridge", callerOrigins: ["*"] }));
}
