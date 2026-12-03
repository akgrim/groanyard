/* Player names: a family-friendly filter and BO1-parody random names. */
// Checked anywhere in the name (after undoing leetspeak, spaces and repeated letters).
const BAD = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'slut', 'rape', 'nazi', 'hitler', 'dick', 'cock', 'pussy', 'penis', 'vagina', 'porn', 'sex', 'jizz', 'retard', 'killyourself', 'pedo', 'molest', 'twat', 'wank', 'bastard', 'asshole', 'tranny', 'dildo', 'horny', 'naked', 'cocaine', 'heroin', 'chink', 'kike'];
// Only rude as a whole word, so "Cassidy", "Scrappy", "Method" and "Canal" stay fine.
const BAD_WHOLE = ['ass', 'cum', 'hoe', 'tit', 'tits', 'fap', 'kkk', 'kys', 'arse', 'piss', 'crap', 'damn', 'anal', 'anus', 'boob', 'boobs', 'weed', 'meth', 'isis', 'spic', 'fag', 'nude', 'sexy', 'butt', 'poop', 'kill'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i' };
const ALLOW = ['scrap', 'cassid', 'hancock', 'peacock', 'dickens', 'assault', 'class', 'pass', 'grass', 'bass', 'mass', 'glass', 'essex', 'sussex', 'therapist', 'grape', 'drape', 'scrape'];

const unleet = (s: string) => s.toLowerCase().split('').map(c => LEET[c] || c).join('');
export function squash(s: string) { return unleet(s).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1'); }

export function isFamilyFriendly(name: string): boolean {
  let s = squash(name);
  for (const a of ALLOW) s = s.split(squash(a)).join('_');
  const words = unleet(name).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.some(w => BAD_WHOLE.includes(w) || BAD_WHOLE.includes(w.replace(/(.)\1+/g, '$1')))) return false;
  return !BAD.some(b => s.includes(squash(b)));
}

/** null when fine, otherwise the reason in plain words. */
export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (n.length < 3) return 'Names need at least 3 characters.';
  if (n.length > 16) return 'Names can be at most 16 characters.';
  if (!/^[A-Za-z0-9][A-Za-z0-9 _\-.']*$/.test(n)) return 'Use letters, numbers, spaces, - _ . or \' only.';
  if (/^guest/i.test(n)) return 'Names starting with "Guest" are kept for guests.';
  if (!isFamilyFriendly(n)) return 'Please pick a friendlier name.';
  return null;
}

const FIRST = ['Mace-on', 'Dempsy', 'Nikolai-ish', 'Takeo-san', 'Richtofun', 'Film Feel', 'Pack-a-Lunch', 'Ironhide', 'Quickhands', 'Rapidpulse', 'Keno', 'Groan', 'Crawler', 'Gremlin', 'Box', 'Teddy', 'Ray Gunn', 'Monkey', 'Nova', 'Hellhound'];
const LAST = ['Fan', 'Runner', 'Survivor', 'Kid', 'Hoarder', 'Camper', 'Trainer', 'Luncher', 'Hero', 'Ace', 'Chief', 'Boss', 'Gamer', 'Legend', 'Rookie', 'Pro'];
export function randomName(rand: () => number = Math.random): string {
  for (let i = 0; i < 20; i++) {
    const a = FIRST[Math.floor(rand() * FIRST.length)], b = LAST[Math.floor(rand() * LAST.length)];
    const n = rand() < 0.25 ? `${a}${Math.floor(rand() * 90 + 10)}` : `${a} ${b}`;
    if (n.length <= 16 && !nameProblem(n)) return n;
  }
  return 'Mace-on Fan';
}
export function guestName(rand: () => number = Math.random) { return 'Guest ' + FIRST[Math.floor(rand() * FIRST.length)].replace(/[^A-Za-z]/g, '').slice(0, 8) + Math.floor(rand() * 90 + 10); }
