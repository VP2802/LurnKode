import { InvalidInput, AccessDenied } from "../domain/errors.ts";
import { validateExternalId } from "../services/validation.ts";

export function selectCollection(
  collections: readonly string[],
  requested?: string,
): string {
  const id =
    requested ?? (collections.length === 1 ? collections[0] : undefined);
  if (!id)
    throw new InvalidInput(
      "Select a collectionId for a multi-collection corpus",
    );
  const normalized = validateExternalId(id);
  if (!collections.includes(normalized)) throw new AccessDenied();
  return normalized;
}
