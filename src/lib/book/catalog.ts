import type { BookKind } from "./types";

export interface CatalogEntry {
  id: string;
  kind?: BookKind;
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

const gutenberg = (n: number) => ({
  source: `Project Gutenberg eBook #${n} (public domain)`,
  sourceUrl: `https://www.gutenberg.org/ebooks/${n}`,
});

const wikisource = (page: string) => ({
  source: "Telugu Wikisource, te.wikisource.org (public domain)",
  sourceUrl: `https://te.wikisource.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`,
});

export const CATALOG: CatalogEntry[] = [
  {
    id: "electricity-basics",
    kind: "textbook",
    title: "Electricity: Current, Resistance and Safety",
    author: "Voxera Pathshala",
    blurb: "A Class 10 science unit: current, voltage, Ohm's law, series and parallel circuits, power and safety at home.",
    language: "English",
    color: "#c2741f",
    file: "electricity-basics.txt",
    source: "Written for Voxera Pathshala",
    sourceUrl: "",
    markers: true,
  },
  {
    id: "constitution-fundamental-rights",
    kind: "textbook",
    title: "Fundamental Rights: Articles 14–21A",
    author: "Constitution of India",
    blurb: "The Right to Equality, the Right to Freedom and the right to life, liberty and education, in the Constitution's own words.",
    language: "English",
    color: "#1d5f8a",
    file: "constitution-fundamental-rights.txt",
    source: "Constitution of India, Part III (text as on 9 September 2020), via Wikisource (public domain)",
    sourceUrl: "https://en.wikisource.org/wiki/Constitution_of_India_(2020)/Part_III",
    markers: true,
  },
  {
    id: "alice",
    title: "Alice's Adventures in Wonderland",
    author: "Lewis Carroll",
    blurb: "A girl follows a rabbit down a hole into a world where nothing behaves.",
    language: "English",
    color: "#6d5ae6",
    file: "alice.txt",
    ...gutenberg(11),
    heading: /^CHAPTER [IVXLC]+\.$/,
  },
  {
    id: "wizard-of-oz",
    title: "The Wonderful Wizard of Oz",
    author: "L. Frank Baum",
    blurb: "A cyclone carries Dorothy to a strange land, and she must find her way home.",
    language: "English",
    color: "#1f8f6b",
    file: "wizard-of-oz.txt",
    ...gutenberg(55),
    heading: /^Chapter [IVXLC]+$/,
  },
  {
    id: "sherlock",
    title: "The Adventures of Sherlock Holmes",
    author: "Arthur Conan Doyle",
    blurb: "Twelve cases solved by the detective of Baker Street, told by Dr Watson.",
    language: "English",
    color: "#b4532a",
    file: "sherlock.txt",
    ...gutenberg(1661),
    heading: /^[IVXLC]+\. [A-Z][A-Z’' -]+$/,
  },
  {
    id: "time-machine",
    title: "The Time Machine",
    author: "H. G. Wells",
    blurb: "An inventor travels to the year 802,701 and finds what humanity became.",
    language: "English",
    color: "#2563c9",
    file: "time-machine.txt",
    ...gutenberg(35),
    heading: /^[IVXLC]+\.$/,
  },
  {
    id: "frankenstein",
    title: "Frankenstein",
    author: "Mary Shelley",
    blurb: "A young scientist creates life, then abandons what he has made.",
    language: "English",
    color: "#3c4658",
    file: "frankenstein.txt",
    ...gutenberg(84),
    heading: /^(Letter|Chapter) \d+$/,
  },
  {
    id: "bharata-neeti-kathalu",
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
