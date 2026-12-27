import type { Person } from "../../src/person.ts";

const GOLDEN_ANGLE = 137.508;
/** Gives the first member a blue. */
const FIRST_HUE = 262;

export function findPerson(people: Person[], name: string): Person | undefined {
  return people.find((person) => person.name.toLowerCase() === name.toLowerCase());
}

/** A colour that belongs to one member. Steps of the golden angle never land on a hue twice and keep members who joined
 * near each other far apart. A name that is not in the list gets a hue from its letters. */
export function hueOf(people: Person[], name: string): number {
  const place = people.findIndex((person) => person.name.toLowerCase() === name.toLowerCase());
  const letters = Array.from(name.toLowerCase());
  const step = place >= 0 ? place : letters.reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) % 9973, 0);
  return Math.round((FIRST_HUE + step * GOLDEN_ANGLE) % 360);
}
