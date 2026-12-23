import "dotenv/config";
import app from "./src/app.js";

const PORT = Number(process.env.PORT) || 5000;

// On Vercel (NODE_ENV=production) the platform imports the default export and
// handles listening itself. Locally we start the HTTP server explicitly.
if (process.env.NODE_ENV !== "production") {
  app.listen(PORT, () => {
    console.log(`RoktoSetu API running at http://localhost:${PORT}`);
  });
}

export default app;
