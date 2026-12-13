/**
 * Unit tests cho session.service.ts — Layer 4
 *
 * Mock repositories qua spyOn (không cần DB thật).
 * Test tập trung vào business logic rotation, revocation và reuse detection.
 */
import { afterEach, beforeAll, describe, expect, it, spyOn } from "bun:test";
import { generateKeyPair } from "node:crypto";
import { promisify } from "node:util";
import * as sessionRepository from "@/repositories/session.repository";
import * as userRepository from "@/repositories/user.repository";
import {
  createSession,
  detectRefreshTokenReuse,
  revokeAllUserSessions,
  revokeSession,
  revokeSessionFamily,
  rotateSession,
} from "@/services/session.service";
import { hashRefreshToken, TokenService } from "@/services/token.service";
import { UserRole } from "@/types";
import type { RefreshSession, User } from "@/db";

const gen = promisify(generateKeyPair);

const USER_ID = "550e8400-e29b-41d4-a716-446655440001";
const FAMILY_ID = "660e8400-e29b-41d4-a716-446655440001";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    email: "session@lurnkode.test",
    fullName: "Session User",
    avatarUrl: null,
    passwordHash: "$argon2id$mock",
    role: UserRole.Learner,
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function makeSession(overrides: Partial<RefreshSession> = {}): RefreshSession {
  return {
    id: "770e8400-e29b-41d4-a716-446655440001",
    userId: USER_ID,
    familyId: FAMILY_ID,
    tokenHash: hashRefreshToken("raw-refresh-token-value"),
    expiresAt: new Date(Date.now() + 604800 * 1000),
    consumedAt: null,
    revokedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

let tokenService: TokenService;
const activeSpies: Array<{ mockRestore(): void }> = [];

function track<T extends { mockRestore(): void }>(spy: T): T {
  activeSpies.push(spy);
  return spy;
}

beforeAll(async () => {
  const { privateKey, publicKey } = await gen("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  tokenService = await TokenService.create({
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
    keyId: "session-unit-key",
    issuer: "https://lurnkode.local/m1",
    audience: "lurnkode-api",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 604800,
  });
});

afterEach(() => {
  while (activeSpies.length > 0) {
    activeSpies.pop()!.mockRestore();
  }
});

describe("createSession", () => {
  it("inserts a new refresh session record with tokenHash", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const insertSpy = track(spyOn(sessionRepository, "insertRefreshSession")).mockImplementation(async (s) => ({
      id: "sess-new",
      userId: s.userId,
      familyId: s.familyId,
      tokenHash: s.tokenHash,
      expiresAt: s.expiresAt,
      consumedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    }));

    const creds = await createSession(USER_ID, tokenService);

    expect(insertSpy).toHaveBeenCalledTimes(1);
    const inserted = insertSpy.mock.calls[0]![0];
    expect(inserted.userId).toBe(USER_ID);
    expect(inserted.tokenHash).toBe(hashRefreshToken(creds.refreshToken));
    expect(inserted.tokenHash).not.toBe(creds.refreshToken);
  });

  it("stores familyId as a new UUID", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const insertSpy = track(spyOn(sessionRepository, "insertRefreshSession")).mockResolvedValue(makeSession());

    await createSession(USER_ID, tokenService);

    const familyId = insertSpy.mock.calls[0]![0].familyId;
    expect(UUID_REGEX.test(familyId)).toBe(true);
  });

  it("expiresAt is approximately now + REFRESH_TOKEN_TTL", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const insertSpy = track(spyOn(sessionRepository, "insertRefreshSession")).mockResolvedValue(makeSession());

    const before = Date.now();
    await createSession(USER_ID, tokenService);
    const after = Date.now();

    const expiresAtMs = insertSpy.mock.calls[0]![0].expiresAt.getTime();
    const expectedTtlMs = tokenService.refreshTokenTtlSeconds * 1000;
    expect(expiresAtMs).toBeGreaterThanOrEqual(before + expectedTtlMs - 1000);
    expect(expiresAtMs).toBeLessThanOrEqual(after + expectedTtlMs + 1000);
  });

  it("returns the raw opaque token (not the hash)", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const insertSpy = track(spyOn(sessionRepository, "insertRefreshSession")).mockResolvedValue(makeSession());

    const creds = await createSession(USER_ID, tokenService);

    const storedHash = insertSpy.mock.calls[0]![0].tokenHash;
    expect(creds.refreshToken.length).toBeGreaterThanOrEqual(40);
    expect(creds.refreshToken).not.toBe(storedHash);
    expect(hashRefreshToken(creds.refreshToken)).toBe(storedHash);
  });

  it("does not log the raw token", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    track(spyOn(sessionRepository, "insertRefreshSession")).mockResolvedValue(makeSession());

    const logSpy = track(spyOn(console, "log")).mockImplementation(() => {});
    const infoSpy = track(spyOn(console, "info")).mockImplementation(() => {});

    const creds = await createSession(USER_ID, tokenService);

    const output = [...logSpy.mock.calls, ...infoSpy.mock.calls].map((a) => a.join(" ")).join("\n");
    expect(output).not.toContain(creds.refreshToken);
    expect(output).not.toContain(creds.accessToken);
  });
});

describe("rotateSession", () => {
  it("consumes the old session and creates a new one atomically", async () => {
    const oldSession = makeSession();
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(oldSession);
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const rotateSpy = track(spyOn(sessionRepository, "consumeAndRotate")).mockResolvedValue(true);

    const creds = await rotateSession("raw-refresh-token-value", tokenService);

    expect(rotateSpy).toHaveBeenCalledTimes(1);
    const [consumedId, replacement] = rotateSpy.mock.calls[0]!;
    expect(consumedId).toBe(oldSession.id);
    expect(replacement.tokenHash).toBe(hashRefreshToken(creds.refreshToken));
  });

  it("returns new access token and new refresh token", async () => {
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(makeSession());
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    track(spyOn(sessionRepository, "consumeAndRotate")).mockResolvedValue(true);

    const creds = await rotateSession("raw-refresh-token-value", tokenService);

    expect(creds.tokenType).toBe("Bearer");
    expect(creds.expiresIn).toBe(900);
    expect(creds.refreshToken).not.toBe("raw-refresh-token-value");
    const claims = await tokenService.verifyAccessToken(creds.accessToken);
    expect(claims.sub).toBe(USER_ID);
  });

  it("new session shares the same familyId", async () => {
    const oldSession = makeSession({ familyId: FAMILY_ID });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(oldSession);
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const rotateSpy = track(spyOn(sessionRepository, "consumeAndRotate")).mockResolvedValue(true);

    await rotateSession("raw-refresh-token-value", tokenService);

    expect(rotateSpy.mock.calls[0]![1].familyId).toBe(FAMILY_ID);
  });

  it("old session is marked consumed after rotation", async () => {
    const oldSession = makeSession();
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(oldSession);
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    const rotateSpy = track(spyOn(sessionRepository, "consumeAndRotate")).mockImplementation(async (sessionId) => {
      if (sessionId === oldSession.id) {
        oldSession.consumedAt = new Date();
        return true;
      }
      return false;
    });

    await rotateSession("raw-refresh-token-value", tokenService);

    expect(rotateSpy).toHaveBeenCalledWith(oldSession.id, expect.any(Object));
    expect(oldSession.consumedAt).toBeInstanceOf(Date);
  });

  it("throws if session is not found", async () => {
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(undefined);

    await expect(rotateSession("unknown-token", tokenService)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });
  });

  it("throws if session is already consumed — triggers reuse detection", async () => {
    const consumedSession = makeSession({ consumedAt: new Date(Date.now() - 10_000) });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(consumedSession);
    const revokeFamilySpy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(2);

    await expect(rotateSession("reused-token", tokenService)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });

    expect(revokeFamilySpy).toHaveBeenCalledWith(FAMILY_ID, "refresh_token_reuse");
  });

  it("throws if session is already revoked", async () => {
    const revokedSession = makeSession({ revokedAt: new Date(Date.now() - 10_000) });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(revokedSession);
    const revokeFamilySpy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(1);

    await expect(rotateSession("revoked-token", tokenService)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });

    expect(revokeFamilySpy).toHaveBeenCalledWith(FAMILY_ID, "refresh_token_reuse");
  });

  it("throws if session is expired", async () => {
    const expiredSession = makeSession({ expiresAt: new Date(Date.now() - 1000) });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(expiredSession);
    const revokeSpy = track(spyOn(sessionRepository, "revokeSession")).mockResolvedValue(true);

    await expect(rotateSession("expired-token", tokenService)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });

    expect(revokeSpy).toHaveBeenCalledWith(expiredSession.id, "expired");
  });
});

describe("revokeSession", () => {
  it("marks the target session as revoked", async () => {
    const session = makeSession();
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(session);
    const revokeSpy = track(spyOn(sessionRepository, "revokeSession")).mockResolvedValue(true);

    const revoked = await revokeSession("raw-refresh-token-value");

    expect(revoked).toBe(true);
    expect(revokeSpy).toHaveBeenCalledWith(session.id, "logout");
  });

  it("does not affect other sessions of the same user", async () => {
    const target = makeSession({ id: "sess-target" });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(target);
    const revokeSingleSpy = track(spyOn(sessionRepository, "revokeSession")).mockResolvedValue(true);
    const revokeAllSpy = track(spyOn(sessionRepository, "revokeAllForUser")).mockResolvedValue(0);

    await revokeSession("raw-refresh-token-value", USER_ID);

    expect(revokeSingleSpy).toHaveBeenCalledWith("sess-target", "logout");
    expect(revokeAllSpy).not.toHaveBeenCalled();
  });

  it("does not throw if session is already revoked (idempotent)", async () => {
    const alreadyRevoked = makeSession({ revokedAt: new Date() });
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(alreadyRevoked);
    track(spyOn(sessionRepository, "revokeSession")).mockResolvedValue(false);

    const result = await revokeSession("raw-refresh-token-value");
    expect(result).toBe(false);
  });
});

describe("revokeSessionFamily", () => {
  it("revokes all sessions sharing the same familyId", async () => {
    const spy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(3);

    const count = await revokeSessionFamily(FAMILY_ID, "refresh_token_reuse");

    expect(count).toBe(3);
    expect(spy).toHaveBeenCalledWith(FAMILY_ID, "refresh_token_reuse");
  });

  it("does not revoke sessions of other families", async () => {
    const otherFamily = "660e8400-e29b-41d4-a716-446655449999";
    const spy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(2);

    await revokeSessionFamily(FAMILY_ID, "compromised");

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(FAMILY_ID);
    expect(spy.mock.calls[0]![0]).not.toBe(otherFamily);
  });

  it("records the revocation reason", async () => {
    const spy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(1);

    await revokeSessionFamily(FAMILY_ID, "security_incident");

    expect(spy).toHaveBeenCalledWith(FAMILY_ID, "security_incident");
  });
});

describe("revokeAllUserSessions", () => {
  it("revokes every active session for the user", async () => {
    const spy = track(spyOn(sessionRepository, "revokeAllForUser")).mockResolvedValue(4);

    const count = await revokeAllUserSessions(USER_ID, "manual_logout_all");

    expect(count).toBe(4);
    expect(spy).toHaveBeenCalledWith(USER_ID, "manual_logout_all");
  });

  it("can be triggered by password change", async () => {
    const spy = track(spyOn(sessionRepository, "revokeAllForUser")).mockResolvedValue(2);

    await revokeAllUserSessions(USER_ID, "password_change");

    expect(spy).toHaveBeenCalledWith(USER_ID, "password_change");
  });

  it("can be triggered by account lock", async () => {
    const spy = track(spyOn(sessionRepository, "revokeAllForUser")).mockResolvedValue(2);

    await revokeAllUserSessions(USER_ID, "account_locked");

    expect(spy).toHaveBeenCalledWith(USER_ID, "account_locked");
  });

  it("records the revocation reason", async () => {
    const spy = track(spyOn(sessionRepository, "revokeAllForUser")).mockResolvedValue(1);

    await revokeAllUserSessions(USER_ID, "admin_forced_signout");

    expect(spy).toHaveBeenCalledWith(USER_ID, "admin_forced_signout");
  });
});

describe("detectRefreshTokenReuse", () => {
  it("returns false for a valid unconsumed session", () => {
    const valid = makeSession({ consumedAt: null, revokedAt: null });
    expect(detectRefreshTokenReuse(valid)).toBe(false);
  });

  it("returns true when the session record is already consumed", () => {
    const consumed = makeSession({ consumedAt: new Date() });
    expect(detectRefreshTokenReuse(consumed)).toBe(true);
  });

  it("triggers family revocation on reuse detection", async () => {
    const active = makeSession();
    track(spyOn(sessionRepository, "findByTokenHash")).mockResolvedValue(active);
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser());
    // Simulate concurrent replay losing compare-and-set
    track(spyOn(sessionRepository, "consumeAndRotate")).mockResolvedValue(false);
    const revokeFamilySpy = track(spyOn(sessionRepository, "revokeFamily")).mockResolvedValue(2);

    await expect(rotateSession("raw-refresh-token-value", tokenService)).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });

    expect(revokeFamilySpy).toHaveBeenCalledWith(FAMILY_ID, "refresh_token_reuse");
  });
});
