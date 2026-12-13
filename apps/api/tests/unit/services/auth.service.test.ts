/**
 * Unit tests cho auth.service.ts — Layer 4
 *
 * Mock userRepository, sessionService, tokenService qua spyOn (không cần DB thật).
 */
import { afterEach, beforeAll, describe, expect, it, spyOn } from "bun:test";
import { generateKeyPair } from "node:crypto";
import { promisify } from "node:util";
import * as userRepository from "@/repositories/user.repository";
import * as sessionService from "@/services/session.service";
import {
  authenticateCredentials,
  changePassword,
  claimsToPrincipal,
  getIdentityFromPrincipal,
  registerLearner,
} from "@/services/auth.service";
import { TokenService } from "@/services/token.service";
import { UserRole, type AuthPrincipal, type PublicUser } from "@/types";
import type { User } from "@/db";

const gen = promisify(generateKeyPair);

const USER_ID = "550e8400-e29b-41d4-a716-446655440000";

function makePublicUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: USER_ID,
    email: "learner@lurnkode.test",
    fullName: "Test Learner",
    avatarUrl: null,
    role: UserRole.Learner,
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

async function makeUserRecord(password = "SecurePass123!", overrides: Partial<User> = {}): Promise<User> {
  const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
  return {
    id: USER_ID,
    email: "learner@lurnkode.test",
    fullName: "Test Learner",
    avatarUrl: null,
    passwordHash,
    role: UserRole.Learner,
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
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
    keyId: "auth-unit-key",
    issuer: "https://lurnkode.local/m1",
    audience: "lurnkode-api",
  });
});

afterEach(() => {
  while (activeSpies.length > 0) {
    activeSpies.pop()!.mockRestore();
  }
});

describe("registerLearner", () => {
  it("creates a new user with role Learner", async () => {
    const insertSpy = track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => ({
      id: USER_ID,
      email: rec.email,
      fullName: rec.fullName,
      avatarUrl: null,
      passwordHash: rec.passwordHash,
      role: rec.role ?? "Learner",
      status: rec.status ?? "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "mock-access",
      refreshToken: "mock-refresh",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const result = await registerLearner(
      { email: "  Learner@LurnKode.test ", password: "Password123!", fullName: " Test Learner " },
      tokenService,
    );

    expect(insertSpy).toHaveBeenCalledTimes(1);
    const insertedArg = insertSpy.mock.calls[0]![0];
    expect(insertedArg.role).toBe("Learner");
    expect(insertedArg.email).toBe("learner@lurnkode.test");
    expect(insertedArg.fullName).toBe("Test Learner");
    expect(result.user.role).toBe(UserRole.Learner);
  });

  it("hashes the password before storing", async () => {
    const insertSpy = track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => ({
      id: USER_ID,
      email: rec.email,
      fullName: rec.fullName,
      avatarUrl: null,
      passwordHash: rec.passwordHash,
      role: "Learner",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    await registerLearner({ email: "hash@lurnkode.test", password: "MySecretPassword1!", fullName: "Hash User" }, tokenService);

    const storedHash = insertSpy.mock.calls[0]![0].passwordHash;
    expect(storedHash.startsWith("$argon2id$")).toBe(true);
    expect(await Bun.password.verify("MySecretPassword1!", storedHash)).toBe(true);
  });

  it("does not store plaintext password", async () => {
    const insertSpy = track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => ({
      id: USER_ID,
      email: rec.email,
      fullName: rec.fullName,
      avatarUrl: null,
      passwordHash: rec.passwordHash,
      role: "Learner",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const plain = "PlaintextMustNotAppear99!";
    await registerLearner({ email: "plain@lurnkode.test", password: plain, fullName: "Plain" }, tokenService);

    expect(insertSpy.mock.calls[0]![0].passwordHash).not.toBe(plain);
    expect(insertSpy.mock.calls[0]![0].passwordHash).not.toContain(plain);
  });

  it("throws CONFLICT on duplicate email", async () => {
    track(spyOn(userRepository, "insert")).mockRejectedValue({ code: "23505" });

    await expect(
      registerLearner({ email: "dup@lurnkode.test", password: "Password123!", fullName: "Dup" }, tokenService),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });

  it("error message for duplicate email does not distinguish from other errors (timing-safe)", async () => {
    track(spyOn(userRepository, "insert")).mockRejectedValue({ code: "23505" });

    let caught: unknown;
    try {
      await registerLearner({ email: "dup@lurnkode.test", password: "Password123!", fullName: "Dup" }, tokenService);
    } catch (err) {
      caught = err;
    }

    expect(caught).toMatchObject({ status: 409, code: "CONFLICT" });
    const message = (caught as Error).message;
    expect(message).not.toContain("dup@lurnkode.test");
    expect(message).not.toContain("23505");
  });

  it("ignores any role field in the input", async () => {
    const insertSpy = track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => ({
      id: USER_ID,
      email: rec.email,
      fullName: rec.fullName,
      avatarUrl: null,
      passwordHash: rec.passwordHash,
      role: rec.role ?? "Learner",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const inputWithRole = {
      email: "escalate@lurnkode.test",
      password: "Password123!",
      fullName: "Attacker",
      role: "Admin",
    } as Parameters<typeof registerLearner>[0];

    await registerLearner(inputWithRole, tokenService);

    expect(insertSpy.mock.calls[0]![0].role).toBe("Learner");
  });

  it("returns public user profile (no passwordHash)", async () => {
    track(spyOn(userRepository, "insert")).mockResolvedValue(await makeUserRecord());
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const result = await registerLearner({ email: "pub@lurnkode.test", password: "Password123!", fullName: "Pub" }, tokenService);

    expect("passwordHash" in result.user).toBe(false);
    expect(result.user.id).toBe(USER_ID);
  });
});

describe("authenticateCredentials", () => {
  it("returns tokens for valid email and password", async () => {
    const userRecord = await makeUserRecord("ValidPass123!");
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(userRecord);
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "signed-jwt",
      refreshToken: "opaque-refresh",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const result = await authenticateCredentials({ email: userRecord.email, password: "ValidPass123!" }, tokenService);

    expect(result.tokens.accessToken).toBe("signed-jwt");
    expect(result.tokens.refreshToken).toBe("opaque-refresh");
    expect(result.tokens.tokenType).toBe("Bearer");
  });

  it("throws generic error for non-existent email — same message as wrong password", async () => {
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(undefined);

    await expect(
      authenticateCredentials({ email: "ghost@lurnkode.test", password: "AnyPassword1!" }, tokenService),
    ).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Email or password is incorrect",
    });
  });

  it("throws generic error for wrong password — same message as non-existent email", async () => {
    const userRecord = await makeUserRecord("CorrectPassword1!");
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(userRecord);

    await expect(
      authenticateCredentials({ email: userRecord.email, password: "WrongPassword1!" }, tokenService),
    ).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Email or password is incorrect",
    });
  });

  it("throws if account is locked", async () => {
    const lockedUser = await makeUserRecord("ValidPass123!", { status: "locked" });
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(lockedUser);

    await expect(
      authenticateCredentials({ email: lockedUser.email, password: "ValidPass123!" }, tokenService),
    ).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" });
  });

  it("does not return password hash in success response", async () => {
    const userRecord = await makeUserRecord("ValidPass123!");
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(userRecord);
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());
    track(spyOn(sessionService, "createSession")).mockResolvedValue({
      accessToken: "jwt",
      refreshToken: "ref",
      tokenType: "Bearer",
      expiresIn: 900,
    });

    const result = await authenticateCredentials({ email: userRecord.email, password: "ValidPass123!" }, tokenService);

    expect("passwordHash" in result.user).toBe(false);
    expect(JSON.stringify(result)).not.toContain("$argon2id$");
  });

  it("issued access token contains correct userId and role", async () => {
    const instructorRecord = await makeUserRecord("InstPass123!", { role: UserRole.Instructor });
    track(spyOn(userRepository, "findByLoginIdentifier")).mockResolvedValue(instructorRecord);
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser({ role: UserRole.Instructor }));
    track(spyOn(userRepository, "findById")).mockResolvedValue(instructorRecord);
    const sessionRepo = await import("@/repositories/session.repository");
    track(spyOn(sessionRepo, "insertRefreshSession")).mockResolvedValue({
      id: "sess-1",
      userId: USER_ID,
      familyId: "fam-1",
      tokenHash: "hash",
      expiresAt: new Date(Date.now() + 604800_000),
      consumedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    });

    const result = await authenticateCredentials({ email: instructorRecord.email, password: "InstPass123!" }, tokenService);
    const claims = await tokenService.verifyAccessToken(result.tokens.accessToken);

    expect(claims.sub).toBe(USER_ID);
    expect(claims.role).toBe(UserRole.Instructor);
  });
});

describe("getIdentityFromPrincipal", () => {
  it("returns userId and role from verified principal", () => {
    const principal: AuthPrincipal = {
      userId: USER_ID,
      role: UserRole.Admin,
      issuer: "https://lurnkode.local/m1",
      audience: "lurnkode-api",
      tokenId: "jti-123",
    };

    const identity = getIdentityFromPrincipal(principal);

    expect(identity.userId).toBe(USER_ID);
    expect(identity.role).toBe(UserRole.Admin);
    expect(identity.issuer).toBe("https://lurnkode.local/m1");
    expect(identity.audience).toBe("lurnkode-api");
    expect(identity.tokenId).toBe("jti-123");
  });

  it("does not add extra claims beyond what the token contains", () => {
    const principal = {
      userId: USER_ID,
      role: UserRole.Learner,
      issuer: "https://lurnkode.local/m1",
      audience: "lurnkode-api",
      tokenId: "jti-456",
      extraSecret: "should-not-leak",
    } as unknown as AuthPrincipal;

    const identity = getIdentityFromPrincipal(principal);

    expect(Object.keys(identity).sort()).toEqual(["audience", "issuer", "role", "tokenId", "userId"]);
    expect("extraSecret" in identity).toBe(false);
  });

  it("throws if principal is null or missing userId", () => {
    expect(() => getIdentityFromPrincipal(null)).toThrow("Authentication is required");
    expect(() =>
      getIdentityFromPrincipal({
        userId: "",
        role: UserRole.Learner,
        issuer: "https://lurnkode.local/m1",
        audience: "lurnkode-api",
        tokenId: "jti",
      }),
    ).toThrow("Authentication is required");

    expect(() =>
      claimsToPrincipal({
        sub: "not-a-uuid",
        role: UserRole.Learner,
        iss: "https://lurnkode.local/m1",
        aud: "lurnkode-api",
        iat: 1,
        exp: 2,
        jti: "jti",
      }),
    ).toThrow("Access token is invalid");
  });
});

describe("changePassword", () => {
  it("updates password hash when current password is correct", async () => {
    const userRecord = await makeUserRecord("OldPassword123!");
    track(spyOn(userRepository, "findById")).mockResolvedValue(userRecord);
    const updateSpy = track(spyOn(userRepository, "updatePasswordAndRevokeSessions")).mockResolvedValue(true);

    await changePassword(USER_ID, "OldPassword123!", "NewPassword456!");

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const [calledUserId, newHash] = updateSpy.mock.calls[0]!;
    expect(calledUserId).toBe(USER_ID);
    expect(await Bun.password.verify("NewPassword456!", newHash)).toBe(true);
  });

  it("throws if current password is wrong", async () => {
    const userRecord = await makeUserRecord("OldPassword123!");
    track(spyOn(userRepository, "findById")).mockResolvedValue(userRecord);
    const updateSpy = track(spyOn(userRepository, "updatePasswordAndRevokeSessions")).mockResolvedValue(true);

    await expect(changePassword(USER_ID, "WrongOldPass!", "NewPassword456!")).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("revokes all refresh sessions after password change", async () => {
    const userRecord = await makeUserRecord("OldPassword123!");
    track(spyOn(userRepository, "findById")).mockResolvedValue(userRecord);
    const updateAndRevokeSpy = track(spyOn(userRepository, "updatePasswordAndRevokeSessions")).mockResolvedValue(true);

    await changePassword(USER_ID, "OldPassword123!", "NewPassword456!");

    expect(updateAndRevokeSpy).toHaveBeenCalledTimes(1);
    expect(updateAndRevokeSpy.mock.calls[0]![0]).toBe(USER_ID);
  });

  it("does not log new or old password", async () => {
    const userRecord = await makeUserRecord("OldSecretPass99!");
    track(spyOn(userRepository, "findById")).mockResolvedValue(userRecord);
    track(spyOn(userRepository, "updatePasswordAndRevokeSessions")).mockResolvedValue(true);

    const logSpy = track(spyOn(console, "log")).mockImplementation(() => {});
    const infoSpy = track(spyOn(console, "info")).mockImplementation(() => {});
    const warnSpy = track(spyOn(console, "warn")).mockImplementation(() => {});
    const errorSpy = track(spyOn(console, "error")).mockImplementation(() => {});

    await changePassword(USER_ID, "OldSecretPass99!", "BrandNewSecret88!");

    const allLogs = [
      ...logSpy.mock.calls,
      ...infoSpy.mock.calls,
      ...warnSpy.mock.calls,
      ...errorSpy.mock.calls,
    ].map((args) => args.join(" ")).join("\n");

    expect(allLogs).not.toContain("OldSecretPass99!");
    expect(allLogs).not.toContain("BrandNewSecret88!");
  });

  it("new password is stored as hash, not plaintext", async () => {
    const userRecord = await makeUserRecord("OldPassword123!");
    track(spyOn(userRepository, "findById")).mockResolvedValue(userRecord);
    const updateSpy = track(spyOn(userRepository, "updatePasswordAndRevokeSessions")).mockResolvedValue(true);

    const newPlain = "NeverStoreMePlain77!";
    await changePassword(USER_ID, "OldPassword123!", newPlain);

    const storedHash = updateSpy.mock.calls[0]![1];
    expect(storedHash).not.toBe(newPlain);
    expect(storedHash).not.toContain(newPlain);
    expect(storedHash.startsWith("$argon2id$")).toBe(true);
  });
});
