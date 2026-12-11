# Quorum: buy in bulk, together

**Live: https://quorum-miuthe.pages.dev** · [Test it in two minutes](https://quorum-miuthe.pages.dev/test.html)

You need 120 shipping boxes. The supplier only sells 500. Quorum's agents ask other shops, on
those shops' own agentic websites, to share the order. If the group reaches the minimum,
everyone gets the low price. If it doesn't, nobody pays.

Built for the Open Agentic Web Challenge. The shops, the supplier and the prices are made up,
and nothing is charged.

## Five websites, five origins

| Site | What it does |
| --- | --- |
| [Quorum](https://quorum-miuthe.pages.dev) | Miu, the host agent, and a shop scout agent |
| [Little Kiln](https://little-kiln-demo.pages.dev), [Suds Club](https://suds-club-demo.pages.dev), [Paperback Alley](https://paperback-alley-demo.pages.dev) | Shops whose agents answer "will you join?" |
| [Bulk Brothers](https://bulk-brothers-demo.pages.dev) | The supplier. Takes the order in its own window |

There is no central server. Each site publishes its own `agent-manifest.json` and network, runs
the official runtime in the browser, and shares its actions through the standard action bridge.

## How it works

1. **Ask.** With your yes each time, the scout contacts a shop. The shop hears the item and a
   random round code, never how many you want.
2. **Promise.** The shop's server applies its owner's private rules and answers with a signed
   code, such as `KILN-150-BOX-7K2MQ4-...`, or a plain no that never says why.
3. **Check.** The page never trusts a number that an AI model wrote. It asks the shop that
   signed the code. The supplier asks again before it accepts an order.
4. **All or nothing.** Promises last 30 minutes. Below the minimum, the supplier refuses.

## What the open agentic web spec asks for

| Spec | Here |
| --- | --- |
| Public JSON that describes the network | `/agent-manifest.json`, `/quorum.network.json`, `/.well-known/` |
| A runtime in the browser | `/runtime/`, the official one, unchanged |
| An interface for people | Miu's chat, and the same order without AI |
| Visitor's own model and key | OpenRouter, Otari or a pasted key, kept in the browser |
| Calls other agentic sites, with consent | Four partner sites, one yes for each |
| Can be called by other sites | The shops accept calls from any site |

## Run it

Needs Node.js 22 or newer. There is nothing to install.

```shell
npm start
```

Then open http://127.0.0.1:8101/. In a second terminal:

```shell
npm test
```

The 21 tests need Google Chrome. The agent test uses a scripted stand-in for the AI model: it
checks the wiring between the five sites, not a real model's judgement.

## Let your shop join

[Quorum Kit](kit/README.md) is three small files and two secrets, with no dependencies.

| Folder | What it holds |
| --- | --- |
| `src/quorum` | The main site, its chat, the fish and the two-agent network |
| `src/kiln`, `src/suds`, `src/stacks`, `src/shop` | The three shops |
| `src/bulk` | The supplier |
| `src/shared/free-models.js` | When a free OpenRouter model is busy, tries the next one |
| `kit` | Quorum Kit |
| `vendor/agentify-website` | The official kit and runtime, unchanged (Apache-2.0) |

## Limits

- A promise is not a payment. A shop cannot take one back early, and the supplier keeps no
  record of the orders it already filled.
- Free AI models can be slow, and have a daily limit.

## License

Apache-2.0. The fonts are under the SIL Open Font License: see `src/quorum/fonts/LICENSES.md`.
