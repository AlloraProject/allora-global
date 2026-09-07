/**
 * Public-feed ranking in the Hacker News family.
 * score = (likes + 2·comments + 1) / (ageHours + 2) ^ gravity
 * Gravity 1.6 is a little gentler than the original 1.8, so a useful post stays visible
 * through an evening without outrunning a new one forever. The candidate window is what
 * keeps this cheap: only recent posts are scored, then a later ranker can replace the window.
 */
export const FEED_GRAVITY = 1.6;
export const FEED_WINDOW_HOURS = 24 * 21;

export function feedScore(input: { likes: number; comments: number; ageHours: number }): number {
  const engagement = Math.max(0, input.likes) + 2 * Math.max(0, input.comments);
  const ageHours = Math.max(0, input.ageHours);
  return (engagement + 1) / (ageHours + 2) ** FEED_GRAVITY;
}
