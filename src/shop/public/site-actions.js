import { pledgeAction } from "./shop-actions.js";
export function registerActions(actions) { actions.register(pledgeAction()); }
