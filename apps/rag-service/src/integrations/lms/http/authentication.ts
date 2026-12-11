import { Unauthenticated } from "../../../domain/errors.ts";

export function requireBearerToken(authorization?: string): string {
  const match = /^Bearer (\S+)$/.exec(authorization ?? "");
  if (!match) throw new Unauthenticated();
  return match[1];
}
