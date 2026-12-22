import { create } from 'zustand';

const SHOW_MS = 5000;
let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<{ text: string }>(() => ({ text: '' }));

export function showToast(text: string): void {
  clearTimeout(timer);
  useToast.setState({ text });
  timer = setTimeout(() => useToast.setState({ text: '' }), SHOW_MS);
}
