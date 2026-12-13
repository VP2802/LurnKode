import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { Errors } from '../utils/errors';

type HeaderBag = Headers | Record<string, string | undefined>;

function readHeader(headers: HeaderBag, name: string): string | undefined {
  if (headers instanceof Headers) {
    return headers.get(name) ?? undefined;
  }
  const lower = name.toLowerCase();
  if (headers[lower] !== undefined) return headers[lower];
  if (headers[name] !== undefined) return headers[name];
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return undefined;
}

function constantTimeEquals(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a, 'utf8').digest();
  const digestB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}

export function verifyInternalServiceKey(
  headers: HeaderBag,
  expectedKey: string = process.env.INTERNAL_SERVICE_KEY?.trim() || env.INTERNAL_SERVICE_KEY,
) {
  const key = readHeader(headers, 'x-internal-service-key');
  if (!key || !expectedKey || !constantTimeEquals(key, expectedKey)) {
    throw Errors.Unauthorized('Invalid or missing X-Internal-Service-Key header.');
  }
}
