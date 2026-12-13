import { errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { AccessDenied, InvalidInput } from "../../../domain/errors";
import type { IdentityVerifier } from "../../../services/ports/lmsClient";
import { validateExternalId } from "../../../services/validation";

export function createM1Verifier(key: JWTVerifyGetKey, issuer: string, audience: string): IdentityVerifier {
  return {
    async verifyBearer(token) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ["RS256"], issuer, audience, requiredClaims: ["sub", "exp", "iat", "jti", "role"],
        });
        const learnerId = validateExternalId(payload.sub!);
        if (payload.role !== "Learner") throw new AccessDenied();
        return { learnerId };
      } catch (error) {
        if (error instanceof errors.JWTExpired || error instanceof errors.JWTClaimValidationFailed ||
            error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid ||
            error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JWKSNoMatchingKey ||
            error instanceof errors.JOSEAlgNotAllowed || error instanceof InvalidInput) return null;
        throw error;
      }
    },
  };
}
