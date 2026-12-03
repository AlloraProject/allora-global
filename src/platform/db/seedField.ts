import { isPortraitFile } from "@allora-global/shared/field";
import type { Database } from "./client";
import { communityPosts, fieldPeople } from "./schema";
import { FIELD_INTROS, FIELD_PROFILES, fieldProfileById } from "../../application/field/directory";

/** Insert published field profiles and their introductions. Existing posts are left alone. */
export async function seedField(db: Database, now: Date): Promise<void> {
  for (const person of FIELD_PROFILES) {
    if (!person.portrait.startsWith("person:") && !isPortraitFile(person.portrait)) throw new Error(`Unknown portrait for ${person.handle}`);
    const values = {
      id: person.id,
      handle: person.handle,
      name: person.name,
      portrait: person.portrait,
      bio: person.bio,
      skill: person.skill,
      level: person.level,
      score: person.score,
      badges: person.badges,
      stateName: person.state,
      city: person.city,
      lon: person.lon,
      lat: person.lat,
      motion: person.motion,
      speedMps: person.speedMps,
      path: person.path,
    };
    await db
      .insert(fieldPeople)
      .values(values)
      .onConflictDoUpdate({
        target: fieldPeople.id,
        set: {
          name: values.name,
          portrait: values.portrait,
          bio: values.bio,
          skill: values.skill,
          level: values.level,
          score: values.score,
          badges: values.badges,
          stateName: values.stateName,
          city: values.city,
          lon: values.lon,
          lat: values.lat,
          motion: values.motion,
          speedMps: values.speedMps,
          path: values.path,
        },
      });
  }

  const posts = FIELD_INTROS.flatMap((intro) => {
    const person = fieldProfileById(intro.personId);
    if (!person) return [];
    return [
      {
        id: intro.id,
        userId: null,
        fieldPersonId: person.id,
        authorName: person.name,
        authorHandle: person.handle,
        body: intro.body,
        stateName: person.state,
        city: person.city,
        likeCount: 0,
        commentCount: 0,
        createdAt: new Date(now.getTime() - intro.hoursAgo * 3_600_000),
      },
    ];
  });
  if (posts.length > 0) await db.insert(communityPosts).values(posts).onConflictDoNothing();
}
