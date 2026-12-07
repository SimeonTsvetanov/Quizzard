// The part of jsdom the build uses (jsdom ships no type declarations): parse a page, change it, write it back.
declare module "jsdom" {
  /** A parsed HTML document; scripts do not run, so `<noscript>` holds elements. */
  export class JSDOM {
    constructor(html: string);
    readonly window: { readonly document: Document };
    /** The document as HTML text, doctype included. */
    serialize(): string;
  }
}
