// Must match src/lib/theme.ts
try {
  document.documentElement.dataset.theme = localStorage.getItem('kb-theme') || 'auto';
} catch {
  // Storage is blocked: the page follows the device theme.
}
