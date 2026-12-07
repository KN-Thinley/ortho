import "server-only";
import { parseServerEnv, type ServerEnv } from "./env";

/** Server-only env, including the service role key. Never import from client code. */
export function serverEnv(): ServerEnv {
  return parseServerEnv(process.env);
}
