/** Save something the page made (a table, a figure, a picture) as a file. */

/** Save what a URL (an object URL, a data URL) holds under `name`. */
export const downloadUrl = (url: string, name: string): void => {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
};

export const downloadText = (text: string, name: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  downloadUrl(url, name);
  URL.revokeObjectURL(url);
};
