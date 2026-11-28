/** `@carbon/icons` 는 타입 선언을 제공하지 않는다. */
declare module "@carbon/icons/es/*" {
  const descriptor: Parameters<typeof import("@carbon/icon-helpers").toSVG>[0];
  export default descriptor;
}
