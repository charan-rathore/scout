/** Whether a package.json "exports" map offers `subpath` (".", "./x"), as a literal key or a one-star pattern such as "./fixtures/*". */
export function exportsPath(exportsMap, subpath) {
  if (!exportsMap || typeof exportsMap !== "object") return false;
  if (Object.hasOwn(exportsMap, subpath)) return true;
  return Object.keys(exportsMap).some((key) => {
    const star = key.indexOf("*");
    if (star < 0 || key.indexOf("*", star + 1) >= 0) return false;
    const head = key.slice(0, star);
    const tail = key.slice(star + 1);
    return subpath.length > head.length + tail.length && subpath.startsWith(head) && subpath.endsWith(tail);
  });
}
