// Prints a link that signs the app's owner in: works once, for 10 minutes. The way in while Google sign-in is off.
//   docker exec anyview-web node server/login-link.js
import { ownerLink } from "../admin/src/index.js";

if (!process.env.SESSION_SECRET || !process.env.OWNER_EMAILS?.trim()) {
  console.error("Thiếu SESSION_SECRET hoặc OWNER_EMAILS.");
  process.exit(1);
}
console.log(await ownerLink(process.env, process.env.APP_ORIGIN));
