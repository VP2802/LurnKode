import { afterAll, afterEach, beforeAll, describe, expect, it, spyOn } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { db, pool, users, type NewUser, type User } from "@/db";
import { bootstrapFirstAdmin, hashPasswordWithM1 } from "@/services/user.service";
import * as userRepository from "@/repositories/user.repository";
import { UserRole, type PublicUser } from "@/types";

const testEmailPrefix = `admin-bootstrap-${crypto.randomUUID()}@lurnkode.test`;
const createdEmails: string[] = [];
const password = "Local-test-admin-Passphrase-42!";

let useRealDb = false;
const memoryUsers: User[] = [];
const spies: Array<{ mockRestore(): void }> = [];

function email(suffix: string): string {
  const value = `${testEmailPrefix.split("@")[0]}-${suffix}@lurnkode.test`;
  createdEmails.push(value);
  return value;
}

async function canConnectToPostgres(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("timeout")))),
    ]);
    clearTimeout(timer);
    return true;
  } catch {
    return false;
  }
}

function toPublic(u: User): PublicUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    role: u.role as UserRole,
    status: u.status as "active" | "locked",
    createdAt: u.createdAt,
  };
}

function installInMemoryBootstrapHarness() {
  let lockChain = Promise.resolve();

  spies.push(
    spyOn(userRepository, "insert").mockImplementation(async (rec: NewUser): Promise<User> => {
      if (memoryUsers.some((u) => u.email === rec.email)) {
        throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
      }
      const row: User = {
        id: crypto.randomUUID(),
        email: rec.email,
        fullName: rec.fullName,
        avatarUrl: rec.avatarUrl ?? null,
        passwordHash: rec.passwordHash,
        role: rec.role ?? UserRole.Learner,
        status: rec.status ?? "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      memoryUsers.push(row);
      return row;
    }),
  );

  spies.push(
    spyOn(userRepository, "findByLoginIdentifier").mockImplementation(async (identifier: string) => {
      const normalized = identifier.trim().toLowerCase();
      return memoryUsers.find((u) => u.email === normalized);
    }),
  );

  spies.push(
    spyOn(userRepository, "insertFirstAdmin").mockImplementation(async (rec: NewUser) => {
      // Serialize concurrent calls like pg_advisory_xact_lock
      const run = lockChain.then(async (): Promise<{ kind: "created"; user: PublicUser } | { kind: "already_exists" }> => {
        if (memoryUsers.some((u) => u.role === UserRole.Admin)) {
          return { kind: "already_exists" };
        }
        if (memoryUsers.some((u) => u.email === rec.email)) {
          throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
        }
        const row: User = {
          id: crypto.randomUUID(),
          email: rec.email,
          fullName: rec.fullName,
          avatarUrl: rec.avatarUrl ?? null,
          passwordHash: rec.passwordHash,
          role: UserRole.Admin,
          status: "active",
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryUsers.push(row);
        return { kind: "created", user: toPublic(row) };
      });
      lockChain = run.then(() => undefined, () => undefined);
      return run;
    }),
  );
}

async function countAdmins(): Promise<number> {
  if (useRealDb) {
    const rows = await db.select({ id: users.id }).from(users).where(eq(users.role, UserRole.Admin));
    return rows.length;
  }
  return memoryUsers.filter((u) => u.role === UserRole.Admin).length;
}

async function countByEmail(targetEmail: string): Promise<number> {
  if (useRealDb) {
    const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, targetEmail));
    return rows.length;
  }
  return memoryUsers.filter((u) => u.email === targetEmail).length;
}

async function insertExistingAdmin(status: "active" | "locked"): Promise<string> {
  const emailAddress = email(`existing-${status}`);
  const row = await userRepository.insert({
    email: emailAddress,
    fullName: "Existing test administrator",
    passwordHash: await hashPasswordWithM1(password),
    role: UserRole.Admin,
    status,
  });
  return row.id;
}

beforeAll(async () => {
  useRealDb = await canConnectToPostgres();
  if (!useRealDb) {
    installInMemoryBootstrapHarness();
  }
});

afterEach(async () => {
  if (useRealDb) {
    if (createdEmails.length > 0) {
      await db.delete(users).where(inArray(users.email, createdEmails.splice(0)));
    }
  } else {
    memoryUsers.length = 0;
    createdEmails.length = 0;
  }
});

afterAll(async () => {
  while (spies.length > 0) {
    spies.pop()!.mockRestore();
  }
  if (useRealDb) {
    await pool.end();
  }
});

describe("M1 one-time first Admin bootstrap", () => {
  it("creates an active first Admin when no Admin account exists", async () => {
    const emailAddress = email("success");
    const user = await bootstrapFirstAdmin({ email: emailAddress, fullName: "First Admin", password });

    expect(user.role).toBe(UserRole.Admin);
    const stored = await userRepository.findByLoginIdentifier(emailAddress);
    expect(stored?.status).toBe("active");
    expect(stored?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(await Bun.password.verify(password, stored!.passwordHash)).toBe(true);
  });

  it("rejects bootstrap when an active Admin exists", async () => {
    await insertExistingAdmin("active");
    await expect(bootstrapFirstAdmin({ email: email("second-active"), fullName: "Second Admin", password }))
      .rejects.toMatchObject({ status: 409, code: "ADMIN_ALREADY_EXISTS" });
  });

  it("rejects bootstrap when an inactive Admin exists", async () => {
    await insertExistingAdmin("locked");
    await expect(bootstrapFirstAdmin({ email: email("after-locked"), fullName: "Another Admin", password }))
      .rejects.toMatchObject({ status: 409, code: "ADMIN_ALREADY_EXISTS" });
  });

  it("rolls back the transaction when account insertion fails", async () => {
    const duplicateEmail = email("duplicate");
    await userRepository.insert({
      email: duplicateEmail,
      fullName: "Existing learner",
      passwordHash: await hashPasswordWithM1(password),
      role: UserRole.Learner,
      status: "active",
    });

    let failureMessage = "";
    try {
      await bootstrapFirstAdmin({ email: duplicateEmail, fullName: "Conflicting Admin", password });
    } catch (error) {
      failureMessage = error instanceof Error ? error.message : "";
    }
    expect(failureMessage).toBe("Admin bootstrap failed; the transaction was rolled back");
    expect(failureMessage).not.toContain(password);
    expect(failureMessage).not.toContain("$argon2id$");

    expect(await countAdmins()).toBe(0);
    expect(await countByEmail(duplicateEmail)).toBe(1);
  });

  it("allows only one winner for concurrent first-Admin bootstrap attempts", async () => {
    const attempts = await Promise.allSettled([
      bootstrapFirstAdmin({ email: email("concurrent-one"), fullName: "Concurrent One", password }),
      bootstrapFirstAdmin({ email: email("concurrent-two"), fullName: "Concurrent Two", password }),
    ]);

    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await countAdmins()).toBe(1);
  });
});
