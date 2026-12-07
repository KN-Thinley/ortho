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
    checkForm: "Please check the highlighted fields.",
  },
  auth: {
    signIn: "Sign in",
    signOut: "Sign out",
    email: "Email",
    password: "Password",
    newPassword: "New password",
    confirmPassword: "Confirm new password",
    signInSubtitle: "Use the account an administrator created for you.",
    noSignup: "Accounts are created by administrators. Ask yours if you need one.",
    changeTitle: "Choose your password",
    changeSubtitle: "You signed in with a temporary password. Choose your own to continue.",
    savePassword: "Save password",
    passwordHint: "At least {min} characters. A short phrase is easy to remember.",
    passwordChanged: "Your password was changed. Sign in with your new password.",
    errors: {
      invalidCredentials: "Incorrect email or password.",
      inactive: "This account has been deactivated. Contact an administrator.",
      emailInvalid: "Enter a valid email address.",
      passwordRequired: "Enter your password.",
      passwordShort: "Use at least {min} characters.",
      passwordLong: "That password is too long.",
      mismatch: "Passwords don’t match.",
      samePassword: "Choose a password different from your temporary one.",
      weakPassword: "That password is too easy to guess. Try a longer one.",
    },
  },
  nav: {
    main: "Main",
    dashboard: "Dashboard",
    account: "Account",
  },
  dashboard: {
    greeting: "Welcome, {name}",
    roleAdmin: "Administrator",
    roleContributor: "Contributor",
    dialectsLabel: "You can add words in",
    noDialects: "No dialects assigned yet. Ask an administrator.",
    comingSoon: "Your word counts will appear here.",
  },
  stats: {
    wordsCount: "{count} words",
  },
} as const;

/** Same shape as `en`, every leaf a string: what other locales must satisfy. */
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
