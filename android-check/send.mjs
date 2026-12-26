// Temporary: sends made-up news to the simulated phone through Google, the way the real function does.
import { readFileSync } from "node:fs";
import { sendToGoogle } from "../netlify/functions/push/google.mjs";
import { forGoogle } from "../netlify/functions/push/notification.mjs";

const { token, news, picture, groupPicture } = JSON.parse(readFileSync(0, "utf8"));
const push = forGoogle(news, { token });
if (picture) push.data.picture = picture;
if (groupPicture) push.data.groupPicture = groupPicture;
const [answer] = await sendToGoogle([push], JSON.parse(process.env.FIREBASE_KEY_JSON));
console.log(answer);
