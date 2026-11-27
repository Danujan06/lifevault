/** Content the user must explicitly confirm before it's saved (e.g. something that looks like a card number). */
export class NeedsConfirmationError extends Error {
  constructor(public warnings: string[]) {
    super("Please confirm before saving");
    this.name = "NeedsConfirmationError";
  }
}

/** Input that is never allowed, with a message safe to show the user. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
