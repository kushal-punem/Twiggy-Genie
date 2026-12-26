import { DomainError } from "../domain/errors";

/** Whatever went wrong means the same to a caller: use another voice. */
export const voiceUnavailable = () =>
  new DomainError(
    "VOICE_UNAVAILABLE",
    "Our voice service is busy right now.",
    "Use your browser's own voice, or type.",
  );
