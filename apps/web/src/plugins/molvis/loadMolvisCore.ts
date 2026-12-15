import type { ZarrDirectorySource } from "./host-zarr";

type Stage = typeof import("@molcrafts/molvis-stage");
type Representation = ReturnType<Stage["findRepresentation"]>;
type LoadFileContent = typeof import("@molcrafts/molvis-stage/io")["loadFileContent"];
type MolvisApp = Parameters<LoadFileContent>[0];

type DirectoryLoader = (
  app: MolvisApp,
  source: ZarrDirectorySource,
  filename: string,
) => Promise<void>;

type MolvisIo = {
  loadFileContent: LoadFileContent;
  /** Current name. molvis 0.4 renamed the directory ingress. */
  loadMrecSource?: DirectoryLoader;
  /** Previous name, kept so an older stage build still opens a store. */
  loadZarrSource?: DirectoryLoader;
};

export const directoryLoader = (
  io: Pick<MolvisIo, "loadMrecSource" | "loadZarrSource">,
): DirectoryLoader | undefined => io.loadMrecSource ?? io.loadZarrSource;

export interface MolvisCore {
  mountMolvis: Stage["mountMolvis"];
  loadFileContent: LoadFileContent;
  loadDirectory: DirectoryLoader | undefined;
  /** The stage's representation presets — the only models a view offers. */
  representations: readonly Representation[];
  findRepresentation: Stage["findRepresentation"];
  ColorByPropertyModifier: Stage["ColorByPropertyModifier"];
}

export const loadMolvisCore = async (): Promise<MolvisCore> => {
  const [stage, ioModule] = await Promise.all([
    import("@molcrafts/molvis-stage"),
    import("@molcrafts/molvis-stage/io"),
  ]);
  const io = ioModule as unknown as MolvisIo;
  // The pinned stage exposes an array. A newer sibling checkout exposes a registry reader.
  const catalog: {
    listRepresentations?: () => readonly Representation[];
    REPRESENTATIONS?: readonly Representation[];
  } = stage;
  return {
    mountMolvis: stage.mountMolvis,
    loadFileContent: io.loadFileContent,
    loadDirectory: directoryLoader(io),
    representations: catalog.listRepresentations?.() ?? catalog.REPRESENTATIONS ?? [],
    findRepresentation: stage.findRepresentation,
    ColorByPropertyModifier: stage.ColorByPropertyModifier,
  };
};
