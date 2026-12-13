// A folder in an app's place, such as Notes' or Docs' (decision 32), on its
// own so API modules and their tests can name it without the folder UI in
// `place-folders.tsx`.

export interface PlaceFolder {
  id: string;
  name: string;
  /** The folder it's in, or null at the top of the place. */
  parent: string | null;
}
