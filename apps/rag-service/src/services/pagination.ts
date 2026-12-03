import { InvalidInput } from "../domain/errors.ts";
import type { PageOptions } from "./ports/conversationRepository.ts";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export function pageOptions(page: PageOptions = {}): Required<PageOptions> {
  const limit = page.limit ?? DEFAULT_PAGE_SIZE;
  const offset = page.offset ?? 0;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_PAGE_SIZE ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new InvalidInput(
      "Invalid pagination; limit must be 1..100 and offset nonnegative",
    );
  }
  return { limit, offset };
}
