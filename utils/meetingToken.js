const crypto = require("crypto");

function getSecret() {
    if (!process.env.SECRET) {
        throw new Error("SECRET is required for meeting authorization.");
    }
    return process.env.SECRET;
}

function createMeetingToken({ bookingId, userId, role, ttlSeconds = 900 }) {
    const payload = {
        bookingId: String(bookingId),
        userId: String(userId),
        role,
        expiresAt: Date.now() + ttlSeconds * 1000,
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto
        .createHmac("sha256", getSecret())
        .update(encodedPayload)
        .digest("base64url");

    return `${encodedPayload}.${signature}`;
}

function verifyMeetingToken(token) {
    if (typeof token !== "string" || !token.includes(".")) {
        throw new Error("Meeting authorization token is required.");
    }

    const [encodedPayload, signature] = token.split(".");
    const expectedSignature = crypto
        .createHmac("sha256", getSecret())
        .update(encodedPayload)
        .digest("base64url");

    if (
        signature.length !== expectedSignature.length ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))
    ) {
        throw new Error("Invalid meeting authorization token.");
    }

    const payload = JSON.parse(
        Buffer.from(encodedPayload, "base64url").toString("utf8")
    );
    if (!payload.expiresAt || payload.expiresAt < Date.now()) {
        throw new Error("Meeting authorization token has expired.");
    }

    return payload;
}

module.exports = {
    createMeetingToken,
    verifyMeetingToken,
};
