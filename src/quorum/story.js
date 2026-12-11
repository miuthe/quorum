// The example on the home page. Click anywhere on the water and one more shop joins.
// Leave it alone and it plays by itself. Once Miu's chat starts a real order, it shows that.
import { Pond } from "./fish.js";
import "./chat.js";

const $ = (selector) => document.querySelector(selector);
const tank = $("#tank");
const pond = new Pond($("#pond"), $("#fish-zone"), { labels: $("#labels") });
const SHOPS = {
  you: { name: "You", color: getComputedStyle(tank).getPropertyValue("--you").trim() || "#2038d8" },
  kiln: { name: "Little Kiln", color: "#e4572e" },
  suds: { name: "Suds Club", color: "#ef86b3" },
  stacks: { name: "Paperback Alley", color: "#e2a21b" },
};
const STEPS = [
  ["you", 120, "You need 120 boxes. The supplier only sells 500 or more.", "Add a shop"],
  ["kiln", 150, "Little Kiln takes 150. Still 230 to go.", "Add another shop"],
  ["suds", 110, "Suds Club takes 110. Still 120 to go.", "Add one more"],
  ["stacks", 140, "Paperback Alley takes 140. That makes 520, so you can order!", "Start again"],
];
let step = 0;
let live = false;
let timer = 0;
let visible = false;

function draw(parts, minimum, words, point) {
  const total = parts.reduce((sum, [, quantity]) => sum + quantity, 0);
  const names = parts.map(([id, quantity]) => [id, quantity, SHOPS[id].name]);
  if (total < minimum) names.push(["missing", minimum - total, "to find"]);
  $("#labels").replaceChildren(...names.map(([id, quantity, name]) => {
    const label = document.createElement("span");
    label.dataset.part = id;
    const number = document.createElement("b");
    number.textContent = quantity;
    label.append(number, name);
    return label;
  }));
  const sources = point ? Object.fromEntries(parts.map(([id]) => [id, point])) : {};
  pond.fill(parts.map(([id, quantity]) => ({ id, color: SHOPS[id].color, share: quantity / minimum })), sources);
  const mood = total >= minimum ? "quorum" : "waiting";
  pond.setMood(mood);
  document.body.dataset.mood = mood;
  $("#count").textContent = total;
  $("#of").textContent = `of ${minimum}`;
  $("#line").textContent = words;
}

function show(count, point) {
  if (live) return;
  step = Math.max(1, Math.min(STEPS.length, count));
  draw(STEPS.slice(0, step).map(([id, quantity]) => [id, quantity]), 500, STEPS[step - 1][2], point);
  $("#add").textContent = STEPS[step - 1][3];
  wait(3600);
}

function next(point) {
  if (live) return;
  if (step < STEPS.length) { show(step + 1, point); return; }
  pond.setMood("lapsed"); // the fish falls apart, then starts small again
  clearTimeout(timer);
  timer = setTimeout(show, 900, 1);
}

function wait(ms) {
  clearTimeout(timer);
  if (!pond.still && visible && step < STEPS.length) timer = setTimeout(next, ms);
}

tank.addEventListener("click", (event) => {
  if (event.detail) pond.ping(event.clientX, event.clientY);
  next(event.detail ? { x: event.clientX, y: event.clientY } : undefined);
});

new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wait(2600); }, { threshold: 0.35 }).observe(tank);
show(pond.still ? STEPS.length : 1);

addEventListener("quorum-change", ({ detail: order }) => {
  live = true;
  clearTimeout(timer);
  $("#add").hidden = true;
  const joined = order.joined.map((shop) => [shop.id, shop.quantity]);
  const words = order.order ? "Ordered. Well done!" : order.lapsed ? "The order is cancelled. Nobody pays."
    : order.missing ? `Your order: ${order.quantity} ${order.product.name}. Still ${order.missing} to go.` : `Your group has ${order.total} ${order.product.name}. You can order!`;
  draw([["you", order.quantity], ...joined], order.product.minimum, words);
  if (order.lapsed) pond.setMood("lapsed");
});

// The order form at the end of the page.
const item = $("#item");
if (item) {
  const usual = { BOX: [120, 500], TOTE: [40, 200], WRAP: [20, 100] };
  const limit = () => { $("#quantity").max = usual[item.value][1]; };
  item.onchange = () => { $("#quantity").value = usual[item.value][0]; limit(); };
  addEventListener("pageshow", limit); // the browser may restore an earlier choice
}
