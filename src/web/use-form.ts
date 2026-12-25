import { type FormEvent, useState } from "react";
import { messageOf } from "./api";

/** Runs a form's save, and keeps what was typed when it fails. */
export function useForm(save: (form: FormData) => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      await save(form);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSaving(false);
    }
  };
  return { error, saving, onSubmit };
}
