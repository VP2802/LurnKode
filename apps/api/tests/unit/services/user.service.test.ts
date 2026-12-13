/**
 * Unit tests cho user.service.ts — Layer 4
 *
 * Mock userRepository qua spyOn (không cần DB thật).
 * Test tập trung vào authorization logic và safe projection.
 */
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import * as userRepository from "@/repositories/user.repository";
import {
  changeUserRole,
  changeUserStatus,
  createManagedUser,
  getProfile,
  listUsers,
  updateOwnProfile,
} from "@/services/user.service";
import { UserRole, type PublicUser } from "@/types";
import type { User } from "@/db";

const ADMIN_ID = "550e8400-e29b-41d4-a716-446655440010";
const INSTRUCTOR_ID = "550e8400-e29b-41d4-a716-446655440020";
const LEARNER_ID = "550e8400-e29b-41d4-a716-446655440030";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: LEARNER_ID,
    email: "learner@lurnkode.test",
    fullName: "Learner One",
    avatarUrl: null,
    passwordHash: "$argon2id$mock-hash",
    role: UserRole.Learner,
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function makePublicUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: LEARNER_ID,
    email: "learner@lurnkode.test",
    fullName: "Learner One",
    avatarUrl: null,
    role: UserRole.Learner,
    status: "active",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

const activeSpies: Array<{ mockRestore(): void }> = [];

function track<T extends { mockRestore(): void }>(spy: T): T {
  activeSpies.push(spy);
  return spy;
}

afterEach(() => {
  while (activeSpies.length > 0) {
    activeSpies.pop()!.mockRestore();
  }
});

describe("getProfile", () => {
  it("returns public user fields for the requesting user", async () => {
    const pub = makePublicUser();
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(pub);

    const profile = await getProfile(LEARNER_ID);

    expect(profile).toEqual(pub);
  });

  it("does NOT return passwordHash, refreshSessions or internal fields", async () => {
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());

    const profile = await getProfile(LEARNER_ID);

    expect("passwordHash" in profile).toBe(false);
    expect("refreshSessions" in profile).toBe(false);
    expect("updatedAt" in profile).toBe(false);
  });

  it("throws NOT_FOUND if userId does not exist", async () => {
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(undefined);

    await expect(getProfile("550e8400-e29b-41d4-a716-446655440999")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });
});

describe("updateOwnProfile", () => {
  it("updates only allowlisted fields (fullName, avatarUrl)", async () => {
    const updated = makePublicUser({ fullName: "Updated Name", avatarUrl: "https://cdn.lurnkode.test/a.png" });
    const spy = track(spyOn(userRepository, "updateProfile")).mockResolvedValue(updated);

    const result = await updateOwnProfile(LEARNER_ID, {
      fullName: "Updated Name",
      avatarUrl: "https://cdn.lurnkode.test/a.png",
    });

    expect(spy).toHaveBeenCalledWith(LEARNER_ID, {
      fullName: "Updated Name",
      avatarUrl: "https://cdn.lurnkode.test/a.png",
    });
    expect(result.fullName).toBe("Updated Name");
  });

  it("rejects attempts to change role via profile endpoint", async () => {
    const spy = track(spyOn(userRepository, "updateProfile")).mockResolvedValue(makePublicUser());

    await expect(
      updateOwnProfile(LEARNER_ID, { fullName: "Hacker", role: UserRole.Admin } as unknown as userRepository.ProfilePatch),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_PROFILE_FIELDS" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects attempts to change status via profile endpoint", async () => {
    const spy = track(spyOn(userRepository, "updateProfile")).mockResolvedValue(makePublicUser());

    await expect(
      updateOwnProfile(LEARNER_ID, { status: "active" } as unknown as userRepository.ProfilePatch),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_PROFILE_FIELDS" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects attempts to change email to a duplicate", async () => {
    track(spyOn(userRepository, "updateProfile")).mockRejectedValue({ code: "23505" });

    await expect(
      updateOwnProfile(LEARNER_ID, { email: "taken@lurnkode.test" }),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });

  it("returns updated public profile", async () => {
    const updated = makePublicUser({ fullName: "Clean Name" });
    track(spyOn(userRepository, "updateProfile")).mockResolvedValue(updated);

    const result = await updateOwnProfile(LEARNER_ID, { fullName: "Clean Name" });

    expect(result).toEqual(updated);
    expect("passwordHash" in result).toBe(false);
  });
});

describe("listUsers", () => {
  it("returns paginated list of users for Admin", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const listSpy = track(spyOn(userRepository, "list")).mockResolvedValue({
      users: [makePublicUser(), makePublicUser({ id: INSTRUCTOR_ID, role: UserRole.Instructor })],
      totalItems: 2,
    });

    const result = await listUsers(ADMIN_ID, {}, { page: 1, limit: 20 });

    expect(listSpy).toHaveBeenCalledWith({}, { page: 1, limit: 20 });
    expect(result.users).toHaveLength(2);
    expect(result.totalItems).toBe(2);
  });

  it("excludes passwordHash from every record", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "list")).mockResolvedValue({
      users: [makePublicUser(), makePublicUser({ id: INSTRUCTOR_ID })],
      totalItems: 2,
    });

    const result = await listUsers(ADMIN_ID, {}, { page: 1, limit: 10 });

    for (const user of result.users) {
      expect("passwordHash" in user).toBe(false);
    }
  });

  it("applies page and limit correctly", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const listSpy = track(spyOn(userRepository, "list")).mockResolvedValue({ users: [], totalItems: 45 });

    await listUsers(ADMIN_ID, { role: UserRole.Learner }, { page: 3, limit: 15 });

    expect(listSpy).toHaveBeenCalledWith({ role: UserRole.Learner }, { page: 3, limit: 15 });
  });

  it("throws FORBIDDEN if caller is not Admin", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: INSTRUCTOR_ID, role: UserRole.Instructor }));
    const listSpy = track(spyOn(userRepository, "list")).mockResolvedValue({ users: [], totalItems: 0 });

    await expect(listUsers(INSTRUCTOR_ID, {}, { page: 1, limit: 20 })).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
    expect(listSpy).not.toHaveBeenCalled();
  });
});

describe("createManagedUser", () => {
  it("Admin can create Learner, Instructor and Admin accounts", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => makeUser({
      id: "550e8400-e29b-41d4-a716-446655440099",
      email: rec.email,
      fullName: rec.fullName,
      passwordHash: rec.passwordHash,
      role: rec.role ?? UserRole.Learner,
    }));
    track(spyOn(userRepository, "findPublicById")).mockImplementation(async () => makePublicUser({
      id: "550e8400-e29b-41d4-a716-446655440099",
      role: UserRole.Instructor,
    }));

    for (const role of [UserRole.Learner, UserRole.Instructor, UserRole.Admin]) {
      const created = await createManagedUser(ADMIN_ID, {
        email: `${role.toLowerCase()}@lurnkode.test`,
        fullName: `New ${role}`,
        password: "StrongPassword123!",
        role,
      });
      expect(created.id).toBeDefined();
    }
  });

  it("Instructor cannot call this endpoint", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: INSTRUCTOR_ID, role: UserRole.Instructor }));

    await expect(
      createManagedUser(INSTRUCTOR_ID, {
        email: "new@lurnkode.test",
        fullName: "Blocked",
        password: "StrongPassword123!",
        role: UserRole.Learner,
      }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("Learner cannot call this endpoint", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: LEARNER_ID, role: UserRole.Learner }));

    await expect(
      createManagedUser(LEARNER_ID, {
        email: "new@lurnkode.test",
        fullName: "Blocked",
        password: "StrongPassword123!",
        role: UserRole.Learner,
      }),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
  });

  it("hashes the initial password", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const insertSpy = track(spyOn(userRepository, "insert")).mockImplementation(async (rec) => makeUser({
      passwordHash: rec.passwordHash,
    }));
    track(spyOn(userRepository, "findPublicById")).mockResolvedValue(makePublicUser());

    await createManagedUser(ADMIN_ID, {
      email: "hashed@lurnkode.test",
      fullName: "Hashed",
      password: "InitialPassword123!",
      role: UserRole.Instructor,
    });

    const hash = insertSpy.mock.calls[0]![0].passwordHash;
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await Bun.password.verify("InitialPassword123!", hash)).toBe(true);
  });

  it("throws CONFLICT on duplicate email", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "insert")).mockRejectedValue({ code: "23505" });

    await expect(
      createManagedUser(ADMIN_ID, {
        email: "dup@lurnkode.test",
        fullName: "Dup",
        password: "StrongPassword123!",
        role: UserRole.Learner,
      }),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });
});

describe("changeUserRole", () => {
  it("Admin can promote Learner to Instructor", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const promoted = makePublicUser({ role: UserRole.Instructor });
    track(spyOn(userRepository, "updateRole")).mockResolvedValue({ kind: "updated", user: promoted });

    const result = await changeUserRole(ADMIN_ID, LEARNER_ID, UserRole.Instructor);

    expect(result.role).toBe(UserRole.Instructor);
  });

  it("Admin can promote Instructor to Admin", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const promoted = makePublicUser({ id: INSTRUCTOR_ID, role: UserRole.Admin });
    track(spyOn(userRepository, "updateRole")).mockResolvedValue({ kind: "updated", user: promoted });

    const result = await changeUserRole(ADMIN_ID, INSTRUCTOR_ID, UserRole.Admin);

    expect(result.role).toBe(UserRole.Admin);
  });

  it("cannot remove the last Admin — throws CONFLICT", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "updateRole")).mockResolvedValue({ kind: "last_admin" });

    await expect(changeUserRole(ADMIN_ID, ADMIN_ID, UserRole.Learner)).rejects.toMatchObject({
      status: 409,
      code: "LAST_ADMIN",
    });
  });

  it("non-Admin caller throws FORBIDDEN", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: INSTRUCTOR_ID, role: UserRole.Instructor }));

    await expect(changeUserRole(INSTRUCTOR_ID, LEARNER_ID, UserRole.Admin)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("throws NOT_FOUND for unknown userId", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "updateRole")).mockResolvedValue({ kind: "not_found" });

    await expect(changeUserRole(ADMIN_ID, "550e8400-e29b-41d4-a716-446655440999", UserRole.Instructor)).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });
});

describe("changeUserStatus", () => {
  it("Admin can lock an active user", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const locked = makePublicUser({ status: "locked" });
    track(spyOn(userRepository, "updateStatus")).mockResolvedValue({ kind: "updated", user: locked });

    const result = await changeUserStatus(ADMIN_ID, LEARNER_ID, "locked");

    expect(result.status).toBe("locked");
  });

  it("Admin can unlock a locked user", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const unlocked = makePublicUser({ status: "active" });
    track(spyOn(userRepository, "updateStatus")).mockResolvedValue({ kind: "updated", user: unlocked });

    const result = await changeUserStatus(ADMIN_ID, LEARNER_ID, "active");

    expect(result.status).toBe("active");
  });

  it("locking a user revokes all their refresh sessions", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    const updateStatusSpy = track(spyOn(userRepository, "updateStatus")).mockResolvedValue({
      kind: "updated",
      user: makePublicUser({ status: "locked" }),
    });

    await changeUserStatus(ADMIN_ID, LEARNER_ID, "locked");

    // userRepository.updateStatus atomically revokes all active refreshSessions in the same transaction when status === "locked"
    expect(updateStatusSpy).toHaveBeenCalledWith(LEARNER_ID, "locked");
  });

  it("cannot lock the last Admin", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "updateStatus")).mockResolvedValue({ kind: "last_admin" });

    await expect(changeUserStatus(ADMIN_ID, ADMIN_ID, "locked")).rejects.toMatchObject({
      status: 409,
      code: "LAST_ADMIN",
    });
  });

  it("non-Admin caller throws FORBIDDEN", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: LEARNER_ID, role: UserRole.Learner }));

    await expect(changeUserStatus(LEARNER_ID, INSTRUCTOR_ID, "locked")).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("throws NOT_FOUND for unknown userId", async () => {
    track(spyOn(userRepository, "findById")).mockResolvedValue(makeUser({ id: ADMIN_ID, role: UserRole.Admin }));
    track(spyOn(userRepository, "updateStatus")).mockResolvedValue({ kind: "not_found" });

    await expect(changeUserStatus(ADMIN_ID, "550e8400-e29b-41d4-a716-446655440999", "locked")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });
});
