import { z } from "zod";
import { parseJson, plaidConfigurationResponse, withSession } from "@/lib/api";
import { plaidBankSyncProvider } from "@/lib/providers/plaid-provider";

const requestSchema = z.object({ connectionId: z.string().min(1).max(256) }).strict();

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;

  try {
    const result = await plaidBankSyncProvider.sync(
      parsed.data.connectionId,
      session.user.id,
    );
    return Response.json(result);
  } catch (error) {
    const configurationResponse = plaidConfigurationResponse(error);
    if (configurationResponse) return configurationResponse;
    throw error;
  }
});
