/**
 * Sample people, trips, and posts for the field map. They are fixtures, not accounts:
 * nothing here is loaded from the database or from a location service.
 */
export interface DemoPerson {
  id: string;
  name: string;
  handle: string;
  state: string;
  skill: string;
  level: number;
  score: number;
  badges: string[];
}

export interface DemoRoute {
  id: string;
  personId: string;
  from: string;
  to: string;
  /** Seconds for one crossing. */
  seconds: number;
}

export interface DemoPost {
  id: string;
  personId: string;
  text: string;
}

export const DEMO_PEOPLE: DemoPerson[] = [
  { id: "mina", name: "Mina Cho", handle: "mina", state: "California", skill: "Match host", level: 6, score: 840, badges: ["Host", "Play"] },
  { id: "andre", name: "Andre Blake", handle: "andre", state: "Texas", skill: "Pickup player", level: 4, score: 610, badges: ["Play"] },
  { id: "leila", name: "Leila Haddad", handle: "leila", state: "New York", skill: "Language mentor", level: 7, score: 910, badges: ["Learn", "Mentor"] },
  { id: "samir", name: "Samir Shah", handle: "samir", state: "Illinois", skill: "Sprint facilitator", level: 5, score: 720, badges: ["Work"] },
  { id: "nora", name: "Nora Ellis", handle: "nora", state: "Colorado", skill: "Trail organizer", level: 3, score: 480, badges: ["Social"] },
  { id: "joaquin", name: "Joaquin Vega", handle: "joaquin", state: "Florida", skill: "Tabletop host", level: 5, score: 690, badges: ["Play", "Host"] },
  { id: "priya", name: "Priya Raman", handle: "priya", state: "Washington", skill: "Prototype designer", level: 8, score: 960, badges: ["Build", "Work"] },
  { id: "helen", name: "Helen Brooks", handle: "helen", state: "Massachusetts", skill: "Study-group learner", level: 2, score: 340, badges: ["Learn"] },
];

export const DEMO_ROUTES: DemoRoute[] = [
  { id: "r1", personId: "mina", from: "California", to: "Colorado", seconds: 18 },
  { id: "r2", personId: "andre", from: "Texas", to: "Illinois", seconds: 16 },
  { id: "r3", personId: "leila", from: "New York", to: "Massachusetts", seconds: 12 },
  { id: "r4", personId: "priya", from: "Washington", to: "California", seconds: 20 },
  { id: "r5", personId: "joaquin", from: "Florida", to: "Georgia", seconds: 14 },
  { id: "r6", personId: "nora", from: "Colorado", to: "Texas", seconds: 15 },
];

export const DEMO_POSTS: DemoPost[] = [
  { id: "p1", personId: "leila", text: "Looking for two learners for a Thursday conversation hour. Beginners are welcome." },
  { id: "p2", personId: "mina", text: "Riverside courts are open Saturday morning if we can fill a side." },
  { id: "p3", personId: "priya", text: "I can bring a prototype and a whiteboard. Six hours, afternoon, somewhere with a table." },
  { id: "p4", personId: "samir", text: "Holding a short planning sprint. I need a designer more than another facilitator." },
  { id: "p5", personId: "helen", text: "First week here. I would rather join a small group than host one." },
];

export function personById(id: string): DemoPerson | undefined {
  return DEMO_PEOPLE.find((person) => person.id === id);
}
