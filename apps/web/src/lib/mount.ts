/** The embedding server mounts the web build and API together. */
const base = typeof document === "undefined" ? null : document.querySelector("base");
export const mountPath = base ? new URL(base.href).pathname.slice(0, -1) : "";
export const embedded =
  typeof location !== "undefined" && location.pathname.startsWith(`${mountPath}/embed/`);
export const workbenchUrl = (path: string) => mountPath + path;
export const openWorkbench = (path: string) =>
  window.open(workbenchUrl(path), "_blank", "noopener");
