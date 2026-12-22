import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

/** The Web Speech API is not in the TypeScript library. Only the parts that we use. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type Speech = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const { SpeechRecognition, webkitSpeechRecognition } = window as Speech;
const Recognizer = SpeechRecognition ?? webkitSpeechRecognition;
/** Firefox has no speech recognition: the mic is not shown there, and typing works as always. */
export const canListen = Recognizer !== undefined;

export type VoiceLang = 'en-IN' | 'hi-IN';

const ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings, or type your question.',
  'service-not-allowed': 'Voice does not work in this browser. Type your question.',
  'audio-capture': 'No microphone found. Type your question.',
  'no-speech': 'Nothing heard. Tap the microphone and try again.',
  network: 'The speech service of your browser cannot be reached. Type your question.',
};

/**
 * Listens to one question. `onText` gets the words while the fan speaks, `onDone` the final sentence.
 * The browser turns the sound into text (Chrome does that on Google's servers); our server only ever sees the text.
 */
export function useVoice(lang: VoiceLang, onText: (text: string) => void, onDone: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []); // leaving the tab switches the microphone off

  function start() {
    if (!Recognizer) return;
    speechSynthesis?.cancel(); // or the microphone hears our own answer
    const recognition = new Recognizer();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      const parts = Array.from(results);
      const text = parts.map((r) => r[0]!.transcript).join('');
      onText(text);
      if (parts.every((r) => r.isFinal)) onDone(text);
    };
    recognition.onerror = (event) => setError(event.error === 'aborted' ? '' : (ERRORS[event.error] ?? 'That did not work. Type your question.'));
    recognition.onend = () => setListening(false);
    current.current = recognition;
    setError('');
    setListening(true);
    recognition.start();
  }
  return { listening, error, start, stop: () => current.current?.stop() };
}

export const canSpeak = 'speechSynthesis' in window;
/** "Read answers aloud". Off until the fan switches it on. */
export const useReadAloud = create<{ on: boolean }>(() => ({ on: false }));

export function setReadAloud(on: boolean): void {
  useReadAloud.setState({ on });
  if (!on) speechSynthesis.cancel();
}

export function readAloud(text: string): void {
  if (!canSpeak || !useReadAloud.getState().on) return;
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = 'en-IN';
  speechSynthesis.speak(speech);
}
