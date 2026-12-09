// A .glb file brought in by the build as its raw bytes (see tools/build-compare.mjs).
declare module '*.glb' {
  const data: Uint8Array;
  export default data;
}
