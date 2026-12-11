// Miu, the small fish, and the shops' little icons: all drawn from squares.
const ART = {
  miu: ["....##....", "#..#####..", "##.######.", "########o#", "##.######.", "#..#####..", "....##...."],
  kiln: ["#######..", "#########", "#######.#", "#######.#", "#########", "#######..", ".#####..."],
  suds: ["..##...#.", "..##.....", ".....#...", ".#######.", "#########", "##ooooo##", "#########", ".#######."],
  stacks: ["########", "#o######", "#o#oooo#", "#o######", "#o#ooo##", "#o######", "########"],
};

export function art(name) {
  const lines = ART[name];
  const make = (tag, set) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(set)) element.setAttribute(key, value);
    return element;
  };
  const svg = make("svg", { viewBox: `0 -1 ${lines[0].length} ${lines.length + 2}`, class: `art ${name}`, "aria-hidden": "true" });
  for (let column = 0; column < lines[0].length; column += 1) {
    const strip = make("g", { style: `--i:${column}` });
    lines.forEach((line, row) => {
      if (line[column] === ".") return;
      const square = { x: column, y: row, width: 0.92, height: 0.92 };
      strip.append(make("rect", line[column] === "o" ? { ...square, class: "light" } : square));
    });
    svg.append(strip);
  }
  return svg;
}

for (const spot of document.querySelectorAll("[data-art]")) spot.append(art(spot.dataset.art));

// Miu leans towards the pointer, but never swims off: you have to be able to click.
export function lean(miu) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const box = miu.getBoundingClientRect();
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    const far = Math.hypot(x, y) || 1;
    const reach = far < 90 ? 0 : 5;
    miu.style.setProperty("--x", `${(x / far) * reach}px`);
    miu.style.setProperty("--y", `${(y / far) * reach}px`);
    if (far > 90) miu.style.setProperty("--face", x < 0 ? -1 : 1);
  }, { passive: true });
}
const link = document.querySelector("a#miu");
if (link) lean(link);
