// Where a named picture comes from (screens/ai/pictures/): a Commons file, fetched through Commons' own question,
// or a file fetched as it is from a source that is not Commons (FlagCDN, the Art Institute of Chicago).

/** A file fetched as it is, with its credit and a name for the stored file. */
export interface Direct {
  readonly url: string;
  readonly credit: string;
  readonly name: string;
}

/** What a picture turned out to be. */
export type Source = { readonly commons: string } | { readonly direct: Direct };
