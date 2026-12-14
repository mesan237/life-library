// Threshold check for search by meaning and Related Discoveries (M3 ticket 01).
// Not in CI: it needs the real model (`npm run model:fetch`). Run with
//   npx tsx scripts/embedding-eval.ts [modelDir]
// and record the results in docs/research/m3-thresholds.md.
//
// 12 topics, each with two Discoveries worded differently (mostly one French, one
// English), 6 Discoveries on their own, and one short question per topic.
import { createLocalEmbedder } from "../src/lib/server/retrieval/embedder.ts";

const topics: Array<{ name: string; texts: [string, string]; question: string }> = [
  {
    name: "magnesium-sleep",
    texts: [
      "Taking magnesium in the evening may help older adults fall asleep faster.",
      "Le magnésium pris le soir pourrait aider les personnes âgées à s'endormir plus vite.",
    ],
    question: "comment mieux dormir ?",
  },
  {
    name: "walk-after-meals",
    texts: [
      "A ten-minute walk after eating lowers the rise in blood sugar.",
      "Marcher dix minutes après le repas limite la montée de la glycémie.",
    ],
    question: "what helps with blood sugar after lunch",
  },
  {
    name: "morning-light",
    texts: [
      "Getting daylight in the first hour after waking sets the body clock.",
      "S'exposer à la lumière du jour le matin aide à régler l'horloge interne.",
    ],
    question: "lumière du matin et rythme circadien",
  },
  {
    name: "compound-interest",
    texts: [
      "Investing small amounts early grows more than larger amounts later, thanks to compound interest.",
      "Épargner tôt, même peu, rapporte plus grâce aux intérêts composés.",
    ],
    question: "why start saving young",
  },
  {
    name: "spaced-repetition",
    texts: [
      "Reviewing material at growing intervals helps you remember it for longer.",
      "Réviser à intervalles espacés améliore la mémorisation à long terme.",
    ],
    question: "how to learn vocabulary so it sticks",
  },
  {
    name: "screens-before-bed",
    texts: [
      "Using phones in bed delays sleep and shortens it.",
      "Les écrans au lit retardent l'endormissement.",
    ],
    question: "is my phone keeping me awake",
  },
  {
    name: "strength-training",
    texts: [
      "Lifting weights twice a week slows the loss of muscle with age.",
      "La musculation deux fois par semaine freine la perte musculaire liée à l'âge.",
    ],
    question: "garder ses muscles en vieillissant",
  },
  {
    name: "gratitude",
    texts: [
      "Writing down three good things each evening can lift your mood.",
      "Noter chaque soir trois choses positives améliore l'humeur.",
    ],
    question: "simple habit to feel happier",
  },
  {
    name: "sugary-drinks-tax",
    texts: [
      "A tax on sugary drinks in Mexico cut how much people bought.",
      "La taxe mexicaine sur les boissons sucrées a réduit leur consommation.",
    ],
    question: "do soda taxes work",
  },
  {
    name: "reading-empathy",
    texts: [
      "People who read fiction often score higher on tests of empathy.",
      "Lire des romans serait associé à plus d'empathie.",
    ],
    question: "benefits of reading novels",
  },
  {
    name: "deep-work",
    texts: [
      "Turning off notifications for long blocks helps you focus on hard work.",
      "Working in long uninterrupted blocks produces better results than constant switching.",
    ],
    question: "comment me concentrer au travail",
  },
  {
    name: "hydration",
    texts: [
      "Mild dehydration can make you tired and slow your thinking.",
      "Une légère déshydratation fatigue et ralentit la réflexion.",
    ],
    question: "why do I feel tired in the afternoon if I drink little",
  },
];

const loners = [
  "The Roman aqueducts carried water over long distances by gravity alone.",
  "Les impôts fonciers financent une grande partie des écoles locales.",
  "Cats sleep between 12 and 16 hours a day.",
  "Le compost réduit la quantité de déchets envoyés à la décharge.",
  "Learning to play chess improves planning in children.",
  "La rénovation énergétique des logements réduit les factures de chauffage.",
];

const modelDir = process.argv[2] ?? "models";
const embedder = await createLocalEmbedder(modelDir);
const passages = topics.flatMap((topic) =>
  topic.texts.map((text) => ({ topic: topic.name, text }))
);
const all = [...passages, ...loners.map((text) => ({ topic: "loner", text }))];
const vectors = await embedder.embed(
  all.map((item) => item.text),
  "passage"
);
const questions = await embedder.embed(
  topics.map((topic) => topic.question),
  "query"
);
const cosine = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

const related: number[] = [];
const unrelated: number[] = [];
for (let i = 0; i < all.length; i++)
  for (let j = i + 1; j < all.length; j++) {
    const a = all[i];
    const b = all[j];
    const score = cosine(vectors[i] ?? [], vectors[j] ?? []);
    if (a && a.topic === b?.topic && a.topic !== "loner") related.push(score);
    else unrelated.push(score);
  }

const queryOwn: number[] = [];
const queryOther: number[] = [];
for (const [q, topic] of topics.entries())
  for (const [i, item] of all.entries()) {
    const score = cosine(questions[q] ?? [], vectors[i] ?? []);
    (item.topic === topic.name ? queryOwn : queryOther).push(score);
  }

const describe = (name: string, scores: number[]) => {
  const sorted = [...scores].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  console.log(
    `${name.padEnd(28)} n=${String(sorted.length).padStart(3)}  min ${at(0).toFixed(3)}  p10 ${at(0.1).toFixed(3)}  median ${at(0.5).toFixed(3)}  p90 ${at(0.9).toFixed(3)}  max ${(sorted.at(-1) ?? 0).toFixed(3)}`
  );
};
const share = (scores: number[], threshold: number) =>
  `${String(Math.round((100 * scores.filter((s) => s >= threshold).length) / scores.length))}%`;

console.log(`Model ${embedder.model}`);
describe("Discovery pairs, same topic", related);
describe("Discovery pairs, other topics", unrelated);
describe("Question, its own topic", queryOwn);
describe("Question, other topics", queryOther);
for (const threshold of [0.78, 0.8, 0.81, 0.82, 0.83, 0.84, 0.85, 0.86, 0.87, 0.88]) {
  console.log(
    `threshold ${threshold.toFixed(2)}: pairs kept ${share(related, threshold)} same / ${share(unrelated, threshold)} other;  questions kept ${share(queryOwn, threshold)} own / ${share(queryOther, threshold)} other`
  );
}
