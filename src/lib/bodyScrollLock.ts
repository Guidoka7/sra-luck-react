/** Shared ownership for overlapping drawers, dialogs and fullscreen views.
 * Restore the original overflow only after the last owner releases it.
 * Never restore unrelated styles changed while a dialog was open.
 */
const properties = ["overflow", "overflow-x", "overflow-y"] as const;
type Snapshot = { property: typeof properties[number]; value: string; priority: string }[];
type Lock = { owners: Set<symbol>; previous: Snapshot };
const locks = new WeakMap<HTMLElement, Lock>();

export function lockBodyScroll(targetDocument: Pick<Document, "body"> = document): () => void {
  const body = targetDocument.body;
  if (!body) return () => {};
  let lock = locks.get(body);
  if (!lock) {
    lock = {
      owners: new Set(),
      previous: properties.map(property => ({ property, value: body.style.getPropertyValue(property), priority: body.style.getPropertyPriority(property) })),
    };
    locks.set(body, lock);
  }
  const owner = Symbol("body-scroll-owner");
  lock.owners.add(owner);
  body.style.setProperty("overflow", "hidden", "important");
  return () => {
    if (!lock.owners.delete(owner) || lock.owners.size > 0) return;
    locks.delete(body);
    for (const property of properties) body.style.removeProperty(property);
    for (const { property, value, priority } of lock.previous) {
      if (value) body.style.setProperty(property, value, priority);
    }
  };
}
