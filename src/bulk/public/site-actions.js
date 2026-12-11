import { catalogAction } from "./bulk-actions.js";
export function registerActions(actions) { actions.register(catalogAction()); }
