import { expect, test } from "bun:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { AccessDenied } from "../src/domain/errors";
import { createM1Verifier } from "../src/integrations/lms/clients/m1Identity";

test("accepts M1 signed Learner tokens and enforces audience, expiry, signature and role", async () => {
  const keys = await generateKeyPair("RS256");
  const verifier = createM1Verifier(createLocalJWKSet({ keys: [await exportJWK(keys.publicKey)] }), "m1", "api");
  const id = crypto.randomUUID();
  const token = (role="Learner", aud="api", expiration="2m", key=keys.privateKey) => new SignJWT({role})
    .setProtectedHeader({alg:"RS256"}).setSubject(id).setIssuedAt().setJti(crypto.randomUUID())
    .setExpirationTime(expiration).setIssuer("m1").setAudience(aud).sign(key);
  expect(await verifier.verifyBearer(await token())).toEqual({learnerId:id});
  expect(await verifier.verifyBearer(await token("Learner","other"))).toBeNull();
  expect(await verifier.verifyBearer(await token("Learner","api","-1s"))).toBeNull();
  expect(await verifier.verifyBearer(await token("Learner","api","2m",(await generateKeyPair("RS256")).privateKey))).toBeNull();
  await expect(verifier.verifyBearer(await token("Instructor"))).rejects.toBeInstanceOf(AccessDenied);
});
