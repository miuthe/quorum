import { answerPledge } from "../../lib/shop-api.js";
import { SHOP } from "../../lib/shop.js";
export const onRequestGet = (context) => answerPledge(context, SHOP);
