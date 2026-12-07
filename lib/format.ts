/** Dates are shown in Bhutan time, explicitly, so server and client agree. */
const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Thimphu",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}
