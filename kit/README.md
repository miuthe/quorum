# Quorum Kit

Let your shop join group orders from any agentic website. There is no account and no
platform: your site answers for itself.

| File | Where it goes | What it does |
| --- | --- | --- |
| `pledge.js`, `shop-api.js` | your server | Makes signed pledges and confirms them later |
| `shop-actions.js` | your site's root | Lets other sites' agents ask, through the standard action bridge |

## 1. Two endpoints

Cloudflare Pages shown. Any server with Web Crypto works.

```js
// functions/api/pledge.js
import { answerPledge } from "../../lib/shop-api.js";
const me = { shop: "BAKERY", supplier: "https://supplier.example" };
export const onRequestGet = (context) => answerPledge(context, me);
```

```js
// functions/api/verify.js
import { answerVerify } from "../../lib/shop-api.js";
export const onRequestGet = (context) => answerVerify(context, { shop: "BAKERY" });
```

The supplier publishes `/catalog.json`: `{"items": [{"id": "BOX", "priceCents": 48}]}`.

## 2. Two secrets

- `SECRET`: any long random text. It signs your pledges.
- `POLICY`: your rules, such as `{"BOX": {"quantity": 150, "maxCents": 70}}`.

They stay on your server. A no never says why, and the price comes from the supplier's
public catalog rather than from the caller, so nobody can find your limit by guessing.

## 3. One action

```js
// bridge/bridge-actions.js
import { pledgeAction } from "../shop-actions.js";

export function registerActions(actions) {
  actions.register(pledgeAction({ availability: "bridge", callerOrigins: ["*"] }));
}
```

Add `ask_pledge` to `actions.agentTools` in your `agent-manifest.json`, and change the
item codes in `shop-actions.js` to the ones you buy.

## Limits

A pledge is a promise, not a payment. It stores nothing, so it lasts 30 minutes and cannot
be taken back early. A supplier should remember which rounds it has already filled.
