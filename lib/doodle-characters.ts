// Ten drawing units per module. Wide characters register on their eyes
// at (0,0) and (10,0); square characters touch all four corners instead.
const eyes = "M0 0v.8 M10 0v.8 "
const smile = "M3 2 Q5 5 7 2 "
const beak = "M3 1 L5 3 L7 1 Z "
const wide = {
  kitten:
    "M-4 0 L-4 -6 L1 -3 Q5 -4 9 -3 L14 -6 L14 0 Q15 6 5 6 Q-5 6 -4 0Z M3 2 Q4 4 5 2 Q6 4 7 2",
  puppy:
    "M-2 -3 Q5 -7 12 -3 C18 3 13 6 12 2 Q11 6 5 6 Q-1 6 -2 2 C-4 7 -8 1 -2 -3Z M4 2h2 M5 2v2",
  bunny:
    "M-2 -2 C-7 -10 1 -8 2 -3 H8 C9 -9 16 -9 12 -2 C20 8 -10 8 -2 -2Z M4 2l2 2 M6 2L4 4",
  bear: "M-3 -1 C-8 -5 -1 -9 1 -4 Q5 -5 9 -4 C13 -9 17 -4 13 -1 C18 8 -9 8 -3 -1Z M4 1h2l-1 1Z M5 2v1",
  frog: "M-4 1 C-5 -7 3 -7 4 -3 H6 C8 -8 15 -6 14 1 C14 8 -4 8 -4 1Z M0 3 Q6 5 10 3",
  owl:
    "M-4 -5 Q5 -1 14 -5 L13 2 Q11 7 5 6 Q-4 6 -4 -5Z M-2 -2 Q2 -4 5 0 Q8 -4 12 -2 " +
    beak,
  chick:
    "M-4 1 Q-4 -4 3 -4 L2 -7 L6 -4 L9 -6 L8 -4 C19 -3 16 6 5 6 Q-4 6 -4 1Z " +
    beak,
  pig: "M-3 -2 L-2 -6 L2 -4 H8 L13 -6 L13 0 C16 8 -8 8 -3 -2Z M2 2 C2 -1 8 -1 8 2 C8 5 2 5 2 2Z",
  bat: "M-4 2 L-4 -5 L2 -3 Q5 -5 8 -3 L14 -5 V2 Q10 5 5 6 Q0 5 -4 2Z M2 1 L3 4 L4 1 H6 L7 4 L8 1",
  fox: "M-5 -6 L1 -3 H9 L15 -6 L13 1 L5 6 L-3 1 Z M3 2H7L5 4Z",
  seal: "M-4 1 C-4 -7 14 -7 14 1 C14 8 -4 8 -4 1Z M4 1H6 M1 3L-2 4 M9 3L12 4",
  crab:
    "M-3 1 L-5 -3 L-2 -2 L0 -5 V-2 H10 V-5 L12 -2 L15 -3 L13 1 Q11 5 5 5 Q-1 5 -3 1Z M0 4l-2 2 M10 4l2 2 " +
    smile,
  whale:
    "M-4 0 Q-3 -6 5 -4 Q10 -4 12 -1 L15 -4 L14 2 Q10 6 3 5 Q-4 5 -4 0Z M5 -4 Q4 -7 2 -7 M5 -4 Q6 -7 8 -7 " +
    smile,
  axolotl:
    "M-3 -2 C0 -6 10 -6 13 -2 V2 Q5 8 -3 2Z M-3 0l-3 -3 M-3 0h-3 M-3 0l-3 3 M13 0l3 -3 M13 0h3 M13 0l3 3 " +
    smile,
  ghost:
    "M-4 5 V0 C-4 -8 14 -8 14 0 V5 Q12 2 10 5 Q7 2 5 5 Q2 2 0 5Z M3 3 Q5 0 7 3",
  robot: "M-4 -4 H14 V5 H-4Z M5 -4V-7 M4 -7h2 M-4 0h-2 M14 0h2 M3 2h4",
  alien:
    "M-4 -1 C-4 -7 14 -7 14 -1 Q14 3 5 6 Q-4 3 -4 -1Z M-1 -1L2 1 M8 1L11 -1 M4 3h2",
  cyclopsShip: "M-4 0 Q5 -10 14 0 L16 2 Q5 7 -6 2Z M3 0 Q5 -3 7 0 Q5 3 3 0Z",
  cloud:
    "M-4 3 Q-7 -3 0 -3 Q4 -9 9 -4 C16 -6 18 6 10 5 Q6 7 2 5 Q-2 6 -4 3Z " +
    smile,
  crown: "M-3 4 L-5 -5 L1 -2 L5 -7 L9 -2 L15 -5 L13 4 Z M4 1h2",
  toast: "M-3 -1 C-8 -6 -1 -7 5 -5 C14 -7 18 -3 13 -1 V5 H-3Z " + smile,
  melon: "M-5 -3 H15 Q13 6 5 6 Q-3 6 -5 -3Z M-2 2 Q5 7 12 2 M5 -1v1",
  dumpling:
    "M-5 2 Q-3 -5 5 -5 Q13 -5 15 2 Q4 8 -5 2Z M1 -4l1 2 M5 -5v2 M9 -4l-1 2 " +
    smile,
  jellyfish:
    "M-4 3 C-4 -7 14 -7 14 3 Z M0 3q-2 2 0 3 M5 3q-2 2 0 3 M10 3q-2 2 0 3 M4 0h2",
  mushroom: "M-5 2 Q-5 -6 5 -6 Q15 -6 15 2 Q5 4 -5 2Z M2 3V6H8V3 M4 0h2",
  star: "M-5 0 L1 -2 L5 -7 L8 -2 L15 -1 L11 2 L12 6 L5 4 L-2 6 L-1 2Z M4 1h2",
  balloon:
    "M-4 0 C-4 -7 14 -7 14 0 Q14 4 6 5 L7 7 H3 L4 5 Q-4 4 -4 0Z " + smile,
  pirate: "M-4 -2 Q5 -8 14 -2 V2 Q5 9 -4 2Z M-4 -2H14 M3 -2L10 1 M8 0h4 M4 3h2",
  wizard:
    "M-4 -2 L2 -3 L9 -7 L8 -3 L14 -2 Q14 6 5 6 Q-4 6 -4 -2Z M-5 -2H15 M2 3L5 1L8 3",
  hedgehog:
    "M-4 2 L-5 -3 L-2 -2 L0 -6 L3 -4 L5 -7 L8 -4 L11 -6 L12 -2 L15 -3 L14 2 Q5 8 -4 2Z M4 2h2",
  butterfly:
    "M5 -1 C-9 -12 -6 4 -2 2 C-4 9 4 6 5 2 C7 7 14 8 12 2 C19 2 16 -11 5 -1Z M5 -1v3",
  snail:
    "M-3 1 V-4 Q0 -6 2 -2 H8 Q10 -6 13 -4 V1 Q12 6 5 6 Q-3 6 -3 1Z M0 -4v-3 M10 -4v-3 " +
    smile,
}

const gaze = " M2.8 4v.6 M7.2 4v.6 "
const grin = " M3.5 7 Q5 9 6.5 7 "
const square = {
  panda:
    "M0 0 C-2 -4 3 -4 3 -1 H7 C8 -4 13 -3 10 0 Q14 5 10 10 Q5 13 0 10 Q-4 5 0 0Z M1 5L3 3 M9 5L7 3 M4 7h2",
  tiger:
    "M0 0 Q5 -3 10 0 Q14 5 10 10 Q5 14 0 10 Q-4 5 0 0Z M5 -1V1 M-1 5h2 M11 5H9 M4 7h2",
  bunnyBean:
    "M0 0 Q1 -5 4 0 H6 Q9 -5 10 0 C14 4 12 8 10 10 Q5 13 0 10 Q-3 5 0 0Z M4 7l2 2 M6 7L4 9",
  octopus:
    "M0 0 Q5 -3 10 0 Q13 4 10 10 Q8 13 7 9 Q5 13 3 9 Q1 13 0 10 Q-3 3 0 0Z M4 7h2",
  dragon:
    "M0 0 L-1 -3 L3 0 L5 -2 L7 0 L11 -3 L10 0 Q14 6 10 10 Q5 13 0 10 Q-3 6 0 0Z M2 7H8L7 9L6 7 M2 7L3 9L4 7",
  monitor: "M0 0 H10 V10 H0Z M2 0L0 -3 M8 0l2 -3 M3 7h4",
  cactus:
    "M0 0 Q5 -3 10 0 V10 H0Z M0 6Q-3 7 -3 3 M10 6Q13 7 13 2 M5 -1V-3 " + grin,
  apple:
    "M0 0 Q2 -2 5 0 Q8 -2 10 0 Q14 5 10 10 Q8 12 5 10 Q2 12 0 10 Q-4 5 0 0Z M5 0 Q5 -3 8 -3 " +
    grin,
  teacup: "M0 0 H10 V10 Q5 12 0 10Z M10 2 Q16 4 10 7 M3 -3v1 M7 -3v1 " + grin,
  milk: "M0 0 L4 -3 H10 V10 H0Z M0 0H10 M5 0V-3 " + grin,
  penguin:
    "M0 0 Q5 -3 10 0 Q12 4 10 10 Q5 12 0 10 Q-2 4 0 0Z M0 2 Q5 -1 10 2 M3 6H7L5 8Z",
  toastBot: "M0 0 H10 V10 H0Z M-2 3V7 M12 3V7 M5 0V-3 M3 7H7",
  envelope: "M0 0 H10 V10 H0Z M0 0L5 2L10 0 M0 10L2 8 M10 10L8 8 " + grin,
  jelly: "M0 0 Q5 -2 10 0 L12 8 L10 10 Q5 12 0 10 L-2 8Z M-3 10H13 " + grin,
  sun:
    "M0 0 Q5 -3 10 0 Q13 5 10 10 Q5 13 0 10 Q-3 5 0 0Z M0 0L-2 -2 M10 0L12 -2 M0 10L-2 12 M10 10L12 12 " +
    grin,
  bag: "M0 0 H10 L11 8 L10 10 H0 L-1 8Z M2 0 Q5 -5 8 0 " + grin,
}

const casts = [Object.values(wide), Object.values(square)]
const cache = new Map<string, Path2D>()
export function character(block: boolean, seed: number, ordinal: number) {
  const cast = casts[Number(block)]
  const drawing = cast[((seed >>> 0) + ordinal * 7) % cast.length]
  let path = cache.get(drawing)
  if (!path) {
    path = new Path2D(block ? drawing + gaze : eyes + drawing)
    cache.set(drawing, path)
  }
  return path
}
