export function downloadText(raw, type, filename) {
  const url = URL.createObjectURL(new Blob([raw], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
