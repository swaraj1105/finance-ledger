import {
  createHash,
  createPublicKey,
  timingSafeEqual,
  verify,
} from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bankConnections } from "@/db/schema";
import {
  getPlaidClient,
  plaidBankSyncProvider,
} from "@/lib/providers/plaid-provider";

const webhookSchema = z
  .object({
    item_id: z.string().min(1),
    webhook_type: z.string().min(1),
    webhook_code: z.string().min(1),
  })
  .passthrough();

const tokenHeaderSchema = z.object({
  alg: z.literal("ES256"),
  kid: z.string().min(1),
});

const tokenPayloadSchema = z.object({
  iat: z.number(),
  request_body_sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  exp: z.number().optional(),
});

async function verifyPlaidWebhook(
  token: string | null,
  rawBody: string,
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let decodedHeader: unknown;
  let decodedPayload: unknown;
  try {
    decodedHeader = JSON.parse(
      Buffer.from(encodedHeader!, "base64url").toString("utf8"),
    );
    decodedPayload = JSON.parse(
      Buffer.from(encodedPayload!, "base64url").toString("utf8"),
    );
  } catch {
    return false;
  }
  const header = tokenHeaderSchema.safeParse(decodedHeader);
  const payload = tokenPayloadSchema.safeParse(decodedPayload);
  if (!header.success || !payload.success) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    payload.data.iat > nowSeconds + 60 ||
    nowSeconds - payload.data.iat > 5 * 60 ||
    (payload.data.exp !== undefined && payload.data.exp < nowSeconds)
  ) {
    return false;
  }

  const bodyHash = createHash("sha256").update(rawBody, "utf8").digest();
  const declaredHash = Buffer.from(payload.data.request_body_sha256, "hex");
  if (
    declaredHash.length !== bodyHash.length ||
    !timingSafeEqual(declaredHash, bodyHash)
  ) {
    return false;
  }

  const verificationKey = await getPlaidClient().webhook.getVerificationKey({
    key_id: header.data.kid,
  });
  if (
    verificationKey.key.alg !== "ES256" ||
    verificationKey.key.kid !== header.data.kid ||
    (verificationKey.key.expired_at !== null &&
      verificationKey.key.expired_at < nowSeconds)
  ) {
    return false;
  }
  const key = createPublicKey({
    key: {
      kty: verificationKey.key.kty,
      crv: verificationKey.key.crv,
      x: verificationKey.key.x,
      y: verificationKey.key.y,
    },
    format: "jwk",
  });
  return verify(
    "sha256",
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    { key, dsaEncoding: "ieee-p1363" },
    Buffer.from(encodedSignature!, "base64url"),
  );
}

export async function POST(request: Request): Promise<Response> {
  if (
    !process.env.PLAID_CLIENT_ID?.trim() ||
    !process.env.PLAID_SECRET?.trim()
  ) {
    return Response.json(
      { error: "Plaid webhooks are not configured", code: "PLAID_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = webhookSchema.safeParse(value);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid Plaid webhook payload", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const verified = await verifyPlaidWebhook(
    request.headers.get("plaid-verification"),
    rawBody,
  );
  if (!verified) {
    return Response.json({ error: "Invalid Plaid webhook signature" }, { status: 401 });
  }

  const [connection] = await db
    .select({ id: bankConnections.id, userId: bankConnections.userId })
    .from(bankConnections)
    .where(
      and(
        eq(bankConnections.plaidItemId, parsed.data.item_id),
        eq(bankConnections.provider, "plaid"),
      ),
    )
    .limit(1);
  if (!connection) return Response.json({ received: true });

  const result = await plaidBankSyncProvider.sync(connection.id, connection.userId);
  return Response.json({ received: true, sync: result });
}
