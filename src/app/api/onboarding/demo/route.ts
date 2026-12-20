import { z } from "zod";
import { parseJson, withSession } from "@/lib/api";
import { seedDemoDataForUser } from "@/db/seed-helpers";

const requestSchema = z.object({}).strict();

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;
  await seedDemoDataForUser(session.user.id);
  return Response.json({ seeded: true });
});
