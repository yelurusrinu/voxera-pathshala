import type { BookKind } from "./types";

export interface CatalogEntry {
  id: string;
  kind?: BookKind;
  subject?: string;
  grade?: string;
  title: string;
  author: string;
  blurb: string;
  language: string;
  color: string;
  file: string;
  source: string;
  sourceUrl: string;
  heading?: RegExp;
  markers?: boolean;
  verse?: boolean;
  start?: RegExp;
  end?: RegExp;
  maxChunkChars?: number;
  uploaded?: boolean;
}

const wikisource = (page: string) => ({
  source: "Telugu Wikisource, te.wikisource.org (public domain)",
  sourceUrl: `https://te.wikisource.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`,
});

export const CATALOG: CatalogEntry[] = [
  {
    id: "photosynthesis",
    kind: "textbook",
    subject: "Science",
    grade: "Class 7",
    title: "Photosynthesis: How Plants Make Food",
    author: "Voxera Pathshala",
    blurb: "Autotrophs, the leaf as a food factory, chlorophyll and stomata, the starch test, and why every food chain starts with sunlight.",
    language: "English",
    color: "#3f8a3a",
    file: "photosynthesis.txt",
    source: "Written for Voxera Pathshala (MIT)",
    sourceUrl: "",
    markers: true,
  },
  {
    id: "photosynthesis-telugu",
    kind: "textbook",
    subject: "Science",
    grade: "Class 7",
    title: "కిరణజన్య సంయోగక్రియ",
    author: "వాక్సెరా పాఠశాల",
    blurb: "The photosynthesis unit for Telugu-medium students: పత్రహరితం, పత్రరంధ్రాలు, the starch test and food chains.",
    language: "Telugu",
    color: "#2f7a3f",
    file: "photosynthesis-telugu.txt",
    source: "Written for Voxera Pathshala (MIT)",
    sourceUrl: "",
    markers: true,
    maxChunkChars: 1300,
  },
  {
    id: "percentages-interest",
    kind: "textbook",
    subject: "Maths",
    grade: "Class 7–8",
    title: "Percentages, Profit and Simple Interest",
    author: "Voxera Pathshala",
    blurb: "Marks, discounts, price rises, a fruit seller's profit, a bank deposit and a moneylender's loan, worked out step by step.",
    language: "English",
    color: "#7a4fc2",
    file: "percentages-interest.txt",
    source: "Written for Voxera Pathshala (MIT)",
    sourceUrl: "",
    markers: true,
  },
  {
    id: "electricity-basics",
    kind: "textbook",
    subject: "Science",
    grade: "Class 10",
    title: "Electricity: Current, Resistance and Safety",
    author: "Voxera Pathshala",
    blurb: "Current, voltage, Ohm's law, series and parallel circuits, power and safety at home.",
    language: "English",
    color: "#c2741f",
    file: "electricity-basics.txt",
    source: "Written for Voxera Pathshala (MIT)",
    sourceUrl: "",
    markers: true,
  },
  {
    id: "constitution-for-students",
    kind: "textbook",
    subject: "Social studies",
    grade: "Class 8–10 and exams",
    title: "Our Constitution: Preamble, Rights and Duties",
    author: "Constitution of India",
    blurb: "The Preamble, the Fundamental Rights (Articles 14–21A) and the Fundamental Duties (Article 51A), in the Constitution's own words.",
    language: "English",
    color: "#1d5f8a",
    file: "constitution-for-students.txt",
    source: "Constitution of India (text as on 9 September 2020), via Wikisource (public domain)",
    sourceUrl: "https://en.wikisource.org/wiki/Constitution_of_India_(2020)",
    markers: true,
  },
  {
    id: "bharata-neeti-kathalu",
    kind: "story",
    subject: "Telugu reading",
    grade: "Class 4 and up",
    title: "భారత నీతికథలు",
    author: "భోగరాజు నారాయణమూర్తి",
    blurb: "Twenty-four prose stories from the Mahabharata, each told for the lesson it teaches.",
    language: "Telugu",
    color: "#2f7a5f",
    file: "bharata-neeti-kathalu.txt",
    ...wikisource("భారత నీతికథలు"),
    markers: true,
    verse: true,
    maxChunkChars: 1300,
  },
  {
    id: "arya-katha-nidhi",
    kind: "story",
    subject: "Telugu reading",
    grade: "Class 4 and up",
    title: "ఆర్యకథానిధి",
    author: "వావిలికొలను సుబ్బారావు",
    blurb: "Short prose tales from the epics and Puranas: Harishchandra, Savitri, Sita, Dhruva, Markandeya and more, each with its moral.",
    language: "Telugu",
    color: "#8a4b9c",
    file: "arya-katha-nidhi.txt",
    ...wikisource("ఆర్యకథానిధి (తితిదే 2024)"),
    markers: true,
    verse: true,
    maxChunkChars: 1300,
  },
];
