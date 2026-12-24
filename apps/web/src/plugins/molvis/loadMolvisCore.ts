type Stage = typeof import("@molcrafts/molvis-stage");
type StageIo = typeof import("@molcrafts/molvis-stage/io");

export interface MolvisCore {
  mountMolvis: Stage["mountMolvis"];
  loadFileContent: StageIo["loadFileContent"];
  loadMrecSource: StageIo["loadMrecSource"];
  /** The stage's representation presets — the only models a view offers. */
  representations: ReturnType<Stage["listRepresentations"]>;
  findRepresentation: Stage["findRepresentation"];
  ColorByPropertyModifier: Stage["ColorByPropertyModifier"];
  fitCameraView: Stage["fitCameraView"];
  setCameraProjection: Stage["setCameraProjection"];
}

export const loadMolvisCore = async (): Promise<MolvisCore> => {
  const [stage, io] = await Promise.all([
    import("@molcrafts/molvis-stage"),
    import("@molcrafts/molvis-stage/io"),
  ]);
  return {
    mountMolvis: stage.mountMolvis,
    loadFileContent: io.loadFileContent,
    loadMrecSource: io.loadMrecSource,
    representations: stage.listRepresentations(),
    findRepresentation: stage.findRepresentation,
    ColorByPropertyModifier: stage.ColorByPropertyModifier,
    fitCameraView: stage.fitCameraView,
    setCameraProjection: stage.setCameraProjection,
  };
};
