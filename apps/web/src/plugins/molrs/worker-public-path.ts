/**
 * Where the worker loads its chunks from: imported first by `parse.worker.ts`.
 *
 * The app is built with a relative asset prefix (`./`), which the page
 * resolves against its `<base href>`. A worker has no base: `./` resolves
 * against the worker's own URL (`…/static/js/async/`), and the WASM chunk was
 * asked for at `static/js/async/static/js/async/…`. The served root is the
 * part of the worker's URL before `static/js/`.
 */

declare let __webpack_public_path__: string;

const here = self.location.href;
const cut = here.indexOf("static/js/");
if (cut > 0) {
  __webpack_public_path__ = here.slice(0, cut);
}
