import { z } from "zod";

// Control characters (except tab and new line) and the Unicode "bidi override"
// characters, which can be used to make text read differently from what it is.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

export const stripHidden = (value: string): string => value.replace(HIDDEN, "");

// A single line of text such as a name: no hidden characters, spaces collapsed.
export const oneLine = (min: number, max: number) =>
  z.string().transform((v) => stripHidden(v).replace(/\s+/g, " ")).pipe(z.string().trim().min(min).max(max));

// Message text: new lines are allowed.
export const messageText = (max: number) =>
  z.string().transform(stripHidden).pipe(z.string().trim().min(1).max(max));
