import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { joinPieces } from './transcript';

/** The Web Speech API is not in the TypeScript library. Only the parts that we use. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onstart: () => void;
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

const OR_TYPE = 'Type your question, or use the microphone key of your keyboard.';
const ERRORS: Record<string, string> = {
  'not-allowed': `The microphone is blocked. Allow it for this site in your browser settings. ${OR_TYPE}`,
  'service-not-allowed': `Voice does not work in this browser. ${OR_TYPE}`,
  'audio-capture': `No microphone found. ${OR_TYPE}`,
  'no-speech': 'Nothing heard. Tap the microphone and try again.',
  network: `The speech service of your browser cannot be reached. ${OR_TYPE}`,
};
const NOT_STARTED = `The microphone did not start. ${OR_TYPE}`;

const START_MS = 15_000; // time to answer the browser's "allow the microphone?" question
const FIRST_WORD_MS = 8_000;
const SILENCE_MS = 2_000; // this long without a new word = the question is complete
const STOP_MS = 1_000; // time for the browser to deliver the last words after stop()

/**
 * Listens to one question. `onText` gets the words while the fan speaks, `onDone` the whole question, exactly once.
 * The browser turns the sound into text (Chrome does that on Google's servers); our server only ever sees the text.
 *
 * Phones do not follow the standard closely: some never mark a sentence as final, some mark every word as final,
 * and some never say that they stopped. So the question is sent when listening ENDS, and our own timer ends it.
 */
export function useVoice(lang: VoiceLang, onText: (text: string) => void, onDone: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<{ stop: () => void; cancel: () => void } | null>(null);
  useEffect(() => () => current.current?.cancel(), []); // leaving the tab switches the microphone off

  function start() {
    if (!Recognizer) return;
    window.speechSynthesis?.cancel(); // or the microphone hears our own answer
    const recognition = new Recognizer();
    let heard = '';
    let problem = NOT_STARTED;
    let ended = false;
    let timer = 0;

    /** Every way to stop comes here, and only the first one counts. */
    function end() {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      setListening(false);
      if (heard.trim()) onDone(heard);
      else setError(problem);
    }
    function stop() {
      clearTimeout(timer);
      recognition.stop();
      timer = window.setTimeout(() => {
        end();
        recognition.abort();
      }, STOP_MS);
    }
    function stopAfter(ms: number) {
      clearTimeout(timer);
      timer = window.setTimeout(stop, ms);
    }
    function cancel() {
      ended = true;
      clearTimeout(timer);
      recognition.abort();
    }

    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.onstart = () => {
      problem = ERRORS['no-speech']!;
      stopAfter(FIRST_WORD_MS);
    };
    recognition.onresult = ({ results }) => {
      if (ended) return;
      heard = joinPieces(Array.from(results, (r) => r[0]!.transcript));
      onText(heard);
      stopAfter(SILENCE_MS);
    };
    recognition.onerror = (event) => {
      problem = ERRORS[event.error] ?? `The microphone stopped. ${OR_TYPE}`;
    };
    recognition.onend = end;

    current.current = { stop, cancel };
    setError('');
    setListening(true);
    stopAfter(START_MS);
    try {
      recognition.start();
    } catch {
      end();
    }
  }
  return { listening, error, start, stop: () => current.current?.stop() };
}

export const canSpeak = 'speechSynthesis' in window;
/** "Read answers aloud". Off until the fan switches it on. */
export const useReadAloud = create<{ on: boolean }>(() => ({ on: false }));

function speak(text: string): void {
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = 'en-IN';
  speechSynthesis.speak(speech);
}

/** An iPhone stays silent until the page has spoken once during a tap. An answer comes later, so we speak right here. */
export function setReadAloud(on: boolean): void {
  useReadAloud.setState({ on });
  speechSynthesis.cancel();
  if (on) speak('Answers will be read aloud.');
}

export function readAloud(text: string): void {
  if (canSpeak && useReadAloud.getState().on) speak(text);
}
