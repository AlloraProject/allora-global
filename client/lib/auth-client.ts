"use client";

import { createAuthClient } from "better-auth/react";

/** Better Auth client; it calls /api/auth/* on this origin, which proxies to the API. */
export const authClient = createAuthClient({ basePath: "/api/auth" });
