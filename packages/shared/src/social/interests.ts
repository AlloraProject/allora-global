import type { GuildMode } from "../domain/vocabulary";
import type { CoverKey } from "./art";

export const INTEREST_CATEGORIES = [
  { slug: "move", label: "Sports and fitness" },
  { slug: "outdoors", label: "Outdoors" },
  { slug: "games", label: "Games" },
  { slug: "arts", label: "Arts and music" },
  { slug: "learn", label: "Learning" },
  { slug: "tech", label: "Tech and making" },
  { slug: "career", label: "Career" },
  { slug: "social", label: "Food and social" },
  { slug: "wellness", label: "Wellness" },
] as const;

export type InterestCategory = (typeof INTEREST_CATEGORIES)[number]["slug"];

export interface Interest {
  slug: string;
  label: string;
  category: InterestCategory;
  mode: GuildMode;
  /** lucide-react icon name, resolved in the web app. */
  icon: string;
  cover: CoverKey;
}

export const INTERESTS: readonly Interest[] = [
  { slug: "running", label: "Running", category: "move", mode: "play", icon: "Footprints", cover: "trail" },
  { slug: "cycling", label: "Cycling", category: "move", mode: "play", icon: "Bike", cover: "cycling" },
  { slug: "basketball", label: "Basketball", category: "move", mode: "play", icon: "Trophy", cover: "court" },
  { slug: "soccer", label: "Soccer", category: "move", mode: "play", icon: "Goal", cover: "court" },
  { slug: "racket", label: "Tennis and pickleball", category: "move", mode: "play", icon: "Target", cover: "court" },
  { slug: "climbing", label: "Climbing", category: "move", mode: "play", icon: "Mountain", cover: "trail" },
  { slug: "yoga", label: "Yoga", category: "move", mode: "play", icon: "Flower2", cover: "yoga" },
  { slug: "strength", label: "Strength training", category: "move", mode: "play", icon: "Dumbbell", cover: "court" },
  { slug: "swimming", label: "Swimming", category: "move", mode: "play", icon: "Waves", cover: "trail" },
  { slug: "hiking", label: "Hiking", category: "outdoors", mode: "play", icon: "MountainSnow", cover: "trail" },
  { slug: "camping", label: "Camping", category: "outdoors", mode: "social", icon: "Tent", cover: "trail" },
  { slug: "gardening", label: "Gardening", category: "outdoors", mode: "social", icon: "Sprout", cover: "potluck" },
  { slug: "birding", label: "Birdwatching", category: "outdoors", mode: "learn", icon: "Bird", cover: "trail" },
  { slug: "fishing", label: "Fishing", category: "outdoors", mode: "social", icon: "Fish", cover: "trail" },
  { slug: "boardgames", label: "Board games", category: "games", mode: "play", icon: "Dice5", cover: "boardgames" },
  { slug: "chess", label: "Chess", category: "games", mode: "play", icon: "Crown", cover: "chess" },
  { slug: "videogames", label: "Video games", category: "games", mode: "play", icon: "Gamepad2", cover: "coding" },
  { slug: "trivia", label: "Trivia nights", category: "games", mode: "social", icon: "Lightbulb", cover: "rooftop" },
  { slug: "tabletop", label: "Tabletop RPG", category: "games", mode: "play", icon: "Swords", cover: "boardgames" },
  { slug: "puzzles", label: "Puzzles", category: "games", mode: "play", icon: "Puzzle", cover: "boardgames" },
  { slug: "music", label: "Music jams", category: "arts", mode: "play", icon: "Guitar", cover: "music" },
  { slug: "singing", label: "Singing and choir", category: "arts", mode: "social", icon: "Mic", cover: "music" },
  { slug: "photography", label: "Photography", category: "arts", mode: "learn", icon: "Camera", cover: "photowalk" },
  { slug: "painting", label: "Painting and drawing", category: "arts", mode: "build", icon: "Palette", cover: "cafe" },
  { slug: "film", label: "Film club", category: "arts", mode: "social", icon: "Clapperboard", cover: "citynight" },
  { slug: "writing", label: "Writing", category: "arts", mode: "build", icon: "PenTool", cover: "cafe" },
  { slug: "dance", label: "Dance", category: "arts", mode: "play", icon: "Music2", cover: "rooftop" },
  { slug: "languages", label: "Language exchange", category: "learn", mode: "learn", icon: "Languages", cover: "cafe" },
  { slug: "books", label: "Book club", category: "learn", mode: "learn", icon: "BookOpen", cover: "bookclub" },
  { slug: "history", label: "History", category: "learn", mode: "learn", icon: "Landmark", cover: "bookclub" },
  { slug: "science", label: "Science", category: "learn", mode: "learn", icon: "FlaskConical", cover: "makerspace" },
  { slug: "astronomy", label: "Astronomy", category: "learn", mode: "learn", icon: "Telescope", cover: "citynight" },
  { slug: "study", label: "Study groups", category: "learn", mode: "learn", icon: "GraduationCap", cover: "cafe" },
  { slug: "coding", label: "Coding", category: "tech", mode: "build", icon: "Code", cover: "coding" },
  { slug: "ai", label: "AI and ML", category: "tech", mode: "build", icon: "Brain", cover: "coding" },
  { slug: "web3", label: "Web3 and crypto", category: "tech", mode: "build", icon: "Boxes", cover: "coding" },
  { slug: "hardware", label: "Hardware and makers", category: "tech", mode: "build", icon: "Cpu", cover: "makerspace" },
  { slug: "design", label: "Design", category: "tech", mode: "build", icon: "Brush", cover: "sprint" },
  { slug: "startups", label: "Startups", category: "career", mode: "work", icon: "Rocket", cover: "sprint" },
  { slug: "networking", label: "Networking", category: "career", mode: "work", icon: "Handshake", cover: "rooftop" },
  { slug: "mentoring", label: "Mentoring", category: "career", mode: "work", icon: "Compass", cover: "cafe" },
  { slug: "speaking", label: "Public speaking", category: "career", mode: "work", icon: "Presentation", cover: "sprint" },
  { slug: "coworking", label: "Coworking", category: "career", mode: "work", icon: "Briefcase", cover: "sprint" },
  { slug: "coffee", label: "Coffee chats", category: "social", mode: "social", icon: "Coffee", cover: "cafe" },
  { slug: "cooking", label: "Cooking", category: "social", mode: "social", icon: "ChefHat", cover: "cooking" },
  { slug: "food", label: "Food and restaurants", category: "social", mode: "social", icon: "Utensils", cover: "potluck" },
  { slug: "tasting", label: "Wine and tasting", category: "social", mode: "social", icon: "Wine", cover: "rooftop" },
  { slug: "volunteering", label: "Volunteering", category: "social", mode: "social", icon: "HandHeart", cover: "potluck" },
  { slug: "families", label: "Parents and families", category: "social", mode: "social", icon: "Baby", cover: "potluck" },
  { slug: "pets", label: "Dogs and pets", category: "social", mode: "social", icon: "PawPrint", cover: "trail" },
  { slug: "travel", label: "Travel", category: "social", mode: "social", icon: "Plane", cover: "citynight" },
  { slug: "nightlife", label: "Nights out", category: "social", mode: "social", icon: "Moon", cover: "citynight" },
  { slug: "meditation", label: "Meditation", category: "wellness", mode: "learn", icon: "Leaf", cover: "yoga" },
  { slug: "wellbeing", label: "Mental wellbeing", category: "wellness", mode: "social", icon: "Heart", cover: "cafe" },
];

const BY_SLUG: ReadonlyMap<string, Interest> = new Map(INTERESTS.map((interest) => [interest.slug, interest]));

export function interestBySlug(slug: string): Interest | undefined {
  return BY_SLUG.get(slug);
}

export function isInterest(slug: string): boolean {
  return BY_SLUG.has(slug);
}

const MODE_COVER: Record<GuildMode, CoverKey> = { work: "sprint", play: "court", learn: "cafe", social: "potluck", build: "makerspace" };

/** The first known interest decides the cover; otherwise the mode does. */
export function coverFor(interests: readonly string[], mode: GuildMode): CoverKey {
  for (const slug of interests) {
    const interest = BY_SLUG.get(slug);
    if (interest) return interest.cover;
  }
  return MODE_COVER[mode];
}
