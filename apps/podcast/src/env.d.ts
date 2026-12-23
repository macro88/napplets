declare const __STARTER_PUBLISHER__: string;

declare module "podcast-starter-bundle" {
  const bundle: import("./starters.ts").StarterBundle;
  export default bundle;
}
