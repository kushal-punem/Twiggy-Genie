import { useCallback, useEffect, useState } from "react";
import type { Language } from "@/agent/language";
import { canDictate, createDictation, type Dictation, NOTICE } from "./dictation";
import { canSpeak, createSpeaker } from "./speaker";
import { browserEars, browserMouth } from "./voice-browser";

/** Voice in and out for the chat. The chat is only ever drawn in a browser, never on the server. */
export function useVoice(onText: (text: string) => void) {
  const [state, setState] = useState<Dictation>("idle");
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ears] = useState(browserEars);
  const [mouth] = useState(browserMouth);
  const [speaker] = useState(() =>
    createSpeaker(mouth, { onSpeaking: setSpeaking, onNotice: setNotice }),
  );
  const [dictation, setDictation] = useState<ReturnType<typeof createDictation> | null>(null);

  useEffect(() => {
    const created = createDictation(ears, { onState: setState, onNotice: setNotice, onText });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it owns the microphone
    setDictation(created);
    return () => created.close();
  }, [ears, onText]);
  useEffect(() => () => speaker.stop(), [speaker]);

  // Browsers load their voices late, and only then can we tell which replies they can read.
  const [, setVoicesLoaded] = useState(0);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const onChange = () => setVoicesLoaded((n) => n + 1);
    speechSynthesis.addEventListener("voiceschanged", onChange);
    return () => speechSynthesis.removeEventListener("voiceschanged", onChange);
  }, []);

  return {
    state,
    speaking,
    notice: canDictate(ears) ? notice : (notice ?? NOTICE.unsupported),
    canDictate: canDictate(ears),
    toggleMicrophone: (language: Language) => {
      speaker.stop();
      dictation?.toggle(language);
    },
    canSpeak: (text: string) => canSpeak(text, mouth),
    speak: speaker.speak,
    stopSpeaking: useCallback(() => speaker.stop(), [speaker]),
  };
}
