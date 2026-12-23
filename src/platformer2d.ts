import platformer from "./platformer-data.json";
/** Always return an independent level and its original, embedded PNG atlases. */
export function platformerTemplate() {
  return structuredClone(platformer);
}
