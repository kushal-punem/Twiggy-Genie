"use client";

import { useEffect, useRef } from "react";
import { api, type Profile } from "./api";
import { ProfileFields, readProfileFields } from "./profile-fields";
import { useForm } from "./use-form";

type Props = {
  profile: Profile;
  onSaved: (profile: Profile) => void;
  onLogOut: () => void;
  onConnect: () => void;
  onClose: () => void;
};

export function ProfileDialog({ profile, onSaved, onLogOut, onConnect, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const { error, saving, onSubmit } = useForm(async (form) => {
    onSaved(await api<Profile>("/api/profile", "PATCH", readProfileFields(form)));
    onClose();
  });

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="profile-title"
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-[28px] bg-pane p-6 text-ink backdrop:bg-black/50"
    >
      <form onSubmit={onSubmit} className="grid gap-4">
        <h2 id="profile-title" className="text-title font-semibold">
          Your food profile
        </h2>
        <ProfileFields profile={profile} />
        <button type="button" className="button-outlined justify-self-start" onClick={onConnect}>
          Connect an assistant
        </button>
        {error && (
          <p role="alert" className="text-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button-text mr-auto -ml-3" onClick={onLogOut}>
            Log out
          </button>
          <button type="button" className="button-text" onClick={onClose}>
            Cancel
          </button>
          <button className="button-filled" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
