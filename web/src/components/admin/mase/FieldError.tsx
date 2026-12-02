/** Validation messages the actions return for a form field (shown under it instead of as a toast). */
const FIELD_MESSAGES = ["Vpišite, za koga je namen.", "Največ 200 znakov.", "Vpišite uro, npr. 19:00.", "Maša je že ob tej uri.", "Ta dan je v tej cerkvi ob tej uri že maša."];

export const fieldOf = (error: string) => FIELD_MESSAGES.includes(error);

/** The message under a `.field` control, in the alert colour. */
export function FieldError({ id, text }: { id?: string; text?: string }) {
  if (!text) return null;
  return (
    <small id={id} role="alert" className="font-semibold text-alert">
      {text}
    </small>
  );
}
