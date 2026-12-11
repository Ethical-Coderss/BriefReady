// Questions are shown to the client. Reject wording that asks them to choose a build approach.
const TECHNICAL =
  /\b(native|cross-platform|cross platform|codebase|code base|apis?|backend|otp|bluetooth|sdk|stack|database|endpoint|framework|architecture|offline storage|os version)\b/i;

export function isClientLanguage(text: string): boolean {
  return text.trim().length > 0 && !TECHNICAL.test(text);
}
