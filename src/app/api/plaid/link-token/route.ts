import { z } from "zod";
import { parseJson, plaidConfigurationResponse, withSession } from "@/lib/api";
import { getPlaidClient } from "@/lib/providers/plaid-provider";

const requestSchema = z.object({}).strict();

export const POST = withSession(async (request, session) => {
  const parsed = await parseJson(request, requestSchema);
  if (!parsed.success) return parsed.response;

  try {
    const response = await getPlaidClient().link.createToken({
      client_name: "Personal Finance Ledger",
      language: "en",
      country_codes: ["US"],
      user: { client_user_id: session.user.id },
      products: ["transactions"],
    });
    return Response.json({ linkToken: response.link_token });
  } catch (error) {
    const configurationResponse = plaidConfigurationResponse(error);
    if (configurationResponse) return configurationResponse;
    throw error;
  }
});
