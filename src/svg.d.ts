// An imported SVG is its address, once the build has copied it to
// dist/app/ under its hash.
declare module "*.svg" {
  const url: string;
  export default url;
}
