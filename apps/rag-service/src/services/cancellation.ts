import { RequestCancelled } from "../domain/errors.ts";
export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new RequestCancelled();
}
