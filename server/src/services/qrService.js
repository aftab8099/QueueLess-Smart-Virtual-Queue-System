const crypto = require("crypto");
const QRCode = require("qrcode");
const Token = require("../models/Token");
const Counter = require("../models/Counter");
const Service = require("../models/Service");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { getQueueDate } = require("../utils/queueDate");
const { liveQueueNumbers } = require("./queueService");

/**
 * QR code token verification (Phase 8).
 *
 * Design: the QR code value is derived deterministically on the
 * server as HMAC-SHA256(QR_SECRET || JWT_SECRET,
 * "queueless-qr:<tokenId>:<queueDate>") in base64url. Only the
 * SHA-256 hash of that code is stored on the Token document
 * (qrTokenHash, select:false). Consequences:
 * - The owner payload can be regenerated on demand (join response,
 *   my-token) without storing the raw code anywhere.
 * - A database leak reveals only hashes, which cannot be turned
 *   back into a scannable code.
 * - The secret never leaves the server; the QR payload contains
 *   no JWT, password or email — only { app, v, tokenId, code }.
 * Verification is server-side with a timing-safe hash comparison,
 * staff/admin only, restricted to the staff member's assigned
 * counter service. Scanning records a check-in proof
 * (qrVerifiedAt / qrVerificationCount) and NEVER changes the
 * token's queue status.
 */

function qrSecret() {
  return process.env.QR_SECRET || process.env.JWT_SECRET || "";
}

function deriveCode(token) {
  return crypto
    .createHmac("sha256", qrSecret())
    .update(`queueless-qr:${token._id.toString()}:${token.queueDate}`)
    .digest("base64url");
}

function hashCode(code) {
  return crypto.createHash("sha256").update(String(code)).digest("hex");
}

/** Issue (or lazily backfill for legacy tokens) the stored QR hash. */
async function ensureQrHash(token) {
  if (token.qrTokenHash) return token;
  const hash = hashCode(deriveCode(token));
  const issuedAt = token.qrIssuedAt || new Date();
  await Token.updateOne(
    { _id: token._id },
    { $set: { qrTokenHash: hash, qrIssuedAt: issuedAt } }
  );
  token.qrTokenHash = hash;
  token.qrIssuedAt = issuedAt;
  return token;
}

/**
 * Owner-only QR payload + PNG image. Callers must only attach this
 * to responses for the token owner — never to shared/socket
 * payloads.
 */
async function buildQrForOwner(token) {
  await ensureQrHash(token);
  const payload = JSON.stringify({
    app: "QueueLess",
    v: 1,
    tokenId: token._id.toString(),
    code: deriveCode(token),
  });
  const imageDataUrl = await QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: { dark: "#0f172a", light: "#ffffff" },
  });
  return { payload, imageDataUrl, issuedAt: token.qrIssuedAt };
}

function parsePayload(body) {
  if (!body || typeof body !== "object") return null;
  let { tokenId, code } = body;
  if ((!tokenId || !code) && body.payload !== undefined) {
    let parsed = body.payload;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return null;
      }
    }
    if (parsed && typeof parsed === "object") {
      if (parsed.app !== undefined && parsed.app !== "QueueLess") return null;
      tokenId = parsed.tokenId;
      code = parsed.code;
    }
  }
  if (typeof tokenId !== "string" || typeof code !== "string") return null;
  if (!tokenId.trim() || !code.trim() || code.length > 200) return null;
  return { tokenId: tokenId.trim(), code: code.trim() };
}

function timingSafeEqualHex(a, b) {
  const bufA = Buffer.from(String(a), "hex");
  const bufB = Buffer.from(String(b), "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify a scanned QR code. Staff must be assigned to a counter of
 * the token's service; admins may verify any service (documented
 * decision — admins already operate every counter). Returns a
 * minimal token summary; never completes or mutates queue status.
 */
async function verifyQr(actor, body) {
  const parsed = parsePayload(body);
  if (!parsed) {
    throw new ApiError(400, "Invalid QR code. Please scan a QueueLess token QR.");
  }
  const mongoose = require("mongoose");
  if (!mongoose.isValidObjectId(parsed.tokenId)) {
    throw new ApiError(400, "Invalid QR code. Please scan a QueueLess token QR.");
  }
  const token = await Token.findById(parsed.tokenId).select("+qrTokenHash");
  if (!token) {
    throw new ApiError(404, "This QR code does not match any queue token.");
  }
  await ensureQrHash(token);
  if (!timingSafeEqualHex(hashCode(parsed.code), token.qrTokenHash)) {
    throw new ApiError(400, "Invalid QR code. This code does not match the token.");
  }

  // Authorization: staff only for their assigned counter's service.
  let staffCounter = null;
  if (actor.role === "staff") {
    staffCounter = await Counter.findOne({ assignedStaff: actor._id });
    if (!staffCounter) {
      throw new ApiError(403, "You are not assigned to any counter.");
    }
    if (staffCounter.service.toString() !== token.service.toString()) {
      throw new ApiError(
        403,
        "This token belongs to a different service than your assigned counter."
      );
    }
  }

  if (token.queueDate !== getQueueDate()) {
    throw new ApiError(
      410,
      `This QR code has expired. Token ${token.tokenNumber} was for ${token.queueDate}.`
    );
  }
  if (["cancelled", "skipped", "completed"].includes(token.status)) {
    throw new ApiError(
      409,
      `Token ${token.tokenNumber} is ${token.status} and cannot be verified as active.`
    );
  }

  const alreadyVerified = (token.qrVerificationCount || 0) > 0;
  const verifiedAt = new Date();
  await Token.updateOne(
    { _id: token._id },
    { $set: { qrVerifiedAt: verifiedAt }, $inc: { qrVerificationCount: 1 } }
  );

  const [service, customer, counter] = await Promise.all([
    Service.findById(token.service).select("name serviceCode averageServiceTime"),
    User.findById(token.user).select("fullName"),
    // Counter shown only when the token is actually being served at
    // it — never the verifying staff member's counter for a waiting
    // token (that would read as an assignment that does not exist).
    token.status === "serving" && token.counter
      ? Counter.findById(token.counter)
      : Promise.resolve(null),
  ]);
  const numbers =
    token.status === "waiting"
      ? await liveQueueNumbers(token, service)
      : {
          position: token.status === "serving" ? 0 : null,
          peopleAhead: token.status === "serving" ? 0 : null,
          estimatedWaitingTime: token.status === "serving" ? 0 : null,
        };

  return {
    valid: true,
    alreadyVerified,
    verifiedAt,
    verificationCount: (token.qrVerificationCount || 0) + 1,
    token: {
      id: token._id.toString(),
      tokenNumber: token.tokenNumber,
      status: token.status,
      queueDate: token.queueDate,
      service: service
        ? { id: service._id.toString(), name: service.name, serviceCode: service.serviceCode }
        : null,
      counter: counter
        ? { id: counter._id.toString(), name: counter.name, counterCode: counter.counterCode, status: counter.status }
        : null,
      customerName: customer ? customer.fullName : null,
      position: numbers.position,
      peopleAhead: numbers.peopleAhead,
      estimatedWaitingTime: numbers.estimatedWaitingTime ?? null,
      joinedAt: token.joinedAt,
      calledAt: token.calledAt,
    },
  };
}

module.exports = { deriveCode, hashCode, ensureQrHash, buildQrForOwner, verifyQr };
