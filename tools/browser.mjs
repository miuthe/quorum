// A tiny driver for headless Chrome, over the DevTools protocol. No dependencies.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const CHROMES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

export class Browser {
  static async open({ width = 1440, height = 900, mobile = false } = {}) {
    const self = new Browser();
    self.profile = await mkdtemp(path.join(os.tmpdir(), "quorum-chrome-"));
    const port = 9300 + Math.floor(Math.random() * 500);
    self.process = spawn(CHROMES.find(existsSync), [
      "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${self.profile}`,
      "--no-first-run", "--disable-popup-blocking", "--mute-audio", "about:blank",
    ], { stdio: "ignore" });
    for (let i = 0; i < 80 && !self.info; i += 1) {
      await new Promise((done) => setTimeout(done, 150));
      self.info = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
    }
    self.socket = new WebSocket(self.info.webSocketDebuggerUrl);
    await new Promise((done) => { self.socket.onopen = done; });
    self.id = 0; self.waiting = new Map(); self.logs = [];
    self.socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const pending = self.waiting.get(message.id);
        self.waiting.delete(message.id);
        message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result);
      } else if (message.method === "Runtime.exceptionThrown") {
        self.logs.push(`EXCEPTION ${message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text}`);
      } else if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) {
        self.logs.push(`${message.params.type} ${message.params.args.map((a) => a.value || a.description).join(" ")}`);
      } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        self.logs.push(`LOG ${message.params.entry.text} ${message.params.entry.url || ""}`);
      }
    };
    const { targetInfos } = await self.send("Target.getTargets");
    self.main = await self.attach(targetInfos.find((t) => t.type === "page").targetId);
    await self.size(width, height, mobile);
    return self;
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  async attach(targetId) {
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    for (const domain of ["Page", "Runtime", "Log"]) await this.send(`${domain}.enable`, {}, sessionId);
    return sessionId;
  }
  size(width, height, mobile = false) {
    return this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile }, this.main);
  }
  async go(url) { await this.send("Page.navigate", { url }, this.main); await this.wait(1500); }
  wait(ms) { return new Promise((done) => setTimeout(done, ms)); }
  async run(expression, session = this.main) {
    const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async until(expression, ms = 15000, session = this.main) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await this.run(expression, session).catch(() => false)) return true;
      await this.wait(150);
    }
    throw new Error(`Timed out: ${expression}`);
  }
  async page(match, ms = 10000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const { targetInfos } = await this.send("Target.getTargets");
      const found = targetInfos.find((t) => t.type === "page" && t.url.includes(match));
      if (found) return this.attach(found.targetId);
      await this.wait(150);
    }
    throw new Error(`No window for ${match}`);
  }
  async shot(file, session = this.main) {
    const { data } = await this.send("Page.captureScreenshot", { format: "png" }, session);
    await writeFile(file, Buffer.from(data, "base64"));
  }
  async close() {
    await this.send("Browser.close").catch(() => {});
    await this.wait(400);
    this.process.kill();
    await rm(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}
