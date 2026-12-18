import { onRequest } from "firebase-functions/v2/https";
import { healthResponse } from "@billmates/schemas";

export const health = onRequest({ invoker: "public" }, (req, res) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.set("Allow", "GET").status(405).end();
    return;
  }
  res.json(healthResponse.parse({ service: "billmates", ok: true }));
});
