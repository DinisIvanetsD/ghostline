import { isNativeApp } from "./gps";

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Não foi possível preparar o ficheiro."));
    reader.readAsDataURL(blob);
  });

/** Hand a file to the rider: a download in browsers, the share sheet in the iPhone app. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  if (isNativeApp()) {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: await toBase64(blob),
      directory: Directory.Cache,
    });
    // Closing the share sheet rejects; the rider simply changed their mind.
    await Share.share({ files: [uri] }).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
