import crypto from "crypto";
import { AppError } from "../../common/errors";

const MAX_AGE_SECONDS = 300;

export function verifyWebhookSignature(
  headerValue: string | undefined,
  rawBody: Buffer | string,
  secret: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
): { timestamp: number } {
  if (!headerValue) {
    throw new AppError(401, "MISSING_SIGNATURE", "Missing X-Signature header");
  }

  const parts = Object.fromEntries(
    headerValue.split(",").map((segment) => {
      const idx = segment.indexOf("=");
      if (idx === -1) return [segment.trim(), ""];
      return [segment.slice(0, idx).trim(), segment.slice(idx + 1).trim()];
    })
  );

  const timestamp = Number(parts.t);
  const signature = parts.v1;

  if (!Number.isFinite(timestamp) || !signature) {
    throw new AppError(401, "INVALID_SIGNATURE_FORMAT", "Malformed X-Signature header");
  }

  if (Math.abs(nowUnixSec - timestamp) > MAX_AGE_SECONDS) {
    throw new AppError(401, "WEBHOOK_TIMESTAMP_EXPIRED", "Webhook timestamp outside allowed window");
  }

  const rawString = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawString}`)
    .digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expectedHex, "utf8");

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError(401, "INVALID_SIGNATURE", "Webhook HMAC signature mismatch");
  }

  return { timestamp };
}