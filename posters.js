import { W, H } from "./press.js";
import { SHEETS as site } from "./bills-site.js";
import { SHEETS as voices, SMALL, small } from "./bills-voices.js";
export { SMALL };

// The bills on the columns: real work, told as if it needed selling. Each has
// its joke in English for the poster view, and the thing itself to click on.
const words = {
  site: ["No steps at all. Unlike the Trocadéro.", "yannistevissen.fr", "https://yannistevissen.fr/"],
  uptocure: ["Rare disease research, readable and sourced. Side effect: you start reading the footnotes.", "uptocure.com", "https://uptocure.com/"],
  encore: ["Ask an AI to draw a disabled person: a wheelchair, every time. This one at least does flips.", "The paper", "https://arxiv.org/abs/2406.14993"],
  parle: ["“Who’s speaking?” A comedy for several voices, all at once.", "The research", "https://yannistevissen.fr/research/#publications"],
  biais: ["A story of bias. This poster is straight, it’s the data that leans.", "The talk, in French", "https://www.youtube.com/watch?v=9M6xRLEkyV8"],
  ouvert: ["Open, even on Sundays, even in August: open data on spinal muscular atrophy.", "The data", "https://huggingface.co/collections/YannisTevissen/open-sma-research-data"],
};
const drawn = { ...site, ...voices };
export const POSTERS = Object.fromEntries(Object.entries(words).map(([key, [says, label, url]]) => [key, { ...drawn[key], says, link: [label, url] }]));
POSTERS.small = { draw: small };

export function paint(canvas, name) {
  const g = canvas.getContext("2d");
  g.save();
  g.scale(canvas.width / W, canvas.height / H);
  POSTERS[name].draw(g);
  g.restore();
}
