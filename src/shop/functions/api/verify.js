import { answerVerify } from "../../lib/shop-api.js";
import { SHOP } from "../../lib/shop.js";
export const onRequestGet = (context) => answerVerify(context, SHOP);
