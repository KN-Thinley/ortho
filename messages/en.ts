/**
 * English UI strings. Every user-visible interface string lives here so a
 * Dzongkha dictionary can be added later with the same shape.
 * Placeholders use {name}.
 */
export const en = {
  app: {
    name: "Tshangla Orthography",
  },
  common: {
    save: "Save",
    cancel: "Cancel",
    close: "Close",
    loading: "Loading…",
    error: "Something went wrong. Please try again.",
  },
  auth: {
    signIn: "Sign in",
    signOut: "Sign out",
    email: "Email",
    password: "Password",
  },
  stats: {
    wordsCount: "{count} words",
  },
} as const;

/** Same shape as `en`, every leaf a string: what other locales must satisfy. */
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
