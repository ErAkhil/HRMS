/** Saves text built in the browser as a file. CSV by default; ECR files are plain text. */
export function downloadCsv(fileName: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const fileType = (fileName: string) => (fileName.endsWith(".txt") ? "text/plain;charset=utf-8" : "text/csv;charset=utf-8");
