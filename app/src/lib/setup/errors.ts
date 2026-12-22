/** A setup rule was broken. The message is safe to show to the user. */
export class SetupError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** The signed-in school administrator making a setup change. */
export type SetupActor = { uid: string; schoolId: string };
