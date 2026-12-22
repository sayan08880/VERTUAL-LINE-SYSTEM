// One .env file for both places: project folder locally, Secret File on Render.
import dotenv from "dotenv";

if (process.env.NODE_ENV !== "test") {
  dotenv.config({ path: ".env" });
  dotenv.config({ path: "/etc/secrets/.env" }); // never overrides values already set
}
