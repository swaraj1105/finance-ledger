import { z } from "zod";
import {
  requireSession,
  type AuthenticatedSession,
} from "@/lib/session";

export function withSession(
  handler: (
    request: Request,
    session: AuthenticatedSession,
    context: { params: Promise<Record<string, string>> },
  ) => Promise<Response>,
): (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response> {
  return async (request, context) => {
    const session = await requireSession();
    if (session instanceof Response) return session;
    return handler(request, session, context);
  };
}

export async function parseJson<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
): Promise<
  | { success: true; data: z.output<TSchema> }
  | { success: false; response: Response }
> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return {
      success: false,
      response: Response.json({ error: "Invalid JSON body" }, { status: 400 }),
    };
  }

  const result = schema.safeParse(value);
  if (!result.success) {
    return {
      success: false,
      response: Response.json(
        { error: "Invalid request body", issues: result.error.issues },
        { status: 400 },
      ),
    };
  }
  return { success: true, data: result.data };
}

export function plaidConfigurationResponse(error: unknown): Response | null {
  if (
    error instanceof Error &&
    error.name === "PlaidConfigurationError"
  ) {
    return Response.json(
      { error: error.message, code: "PLAID_NOT_CONFIGURED" },
      { status: 503 },
    );
  }
  return null;
}
