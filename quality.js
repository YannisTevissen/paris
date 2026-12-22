// One place decides what the device can afford. Phones get smaller maps, no
// multisampling and a coarser mirror; everything else is the same picture.
const touch = matchMedia("(pointer: coarse)").matches;
export const phone = touch && Math.min(screen.width, screen.height) < 620;
export const quality = phone
  ? { maxRatio: 1.25, minRatio: 0.7, budget: 33.4, samples: 0, nearMap: 1024, midMap: 1024, farMap: 2048, soft: false, mirror: 0.3, dust: 90, occlusion: 0.4 }
  : { maxRatio: 1.5, minRatio: 0.75, budget: 16.7, samples: 4, nearMap: 2048, midMap: 2048, farMap: 4096, soft: true, mirror: 0.42, dust: 260, occlusion: 0.5 };
