declare module "occt-import-js" {
  type StepImporter = {
    ReadStepFile: (content: Uint8Array, params: Record<string, unknown> | null) => unknown;
  };

  const initialize: () => Promise<StepImporter>;
  export default initialize;
}
