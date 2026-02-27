
import express from "express";
import cors from "cors";
import { generateUI } from "./uiGenerator";

const app = express();
app.use(cors());
app.use(express.json());

app.post("/generate-ui", async (req, res) => {
  try {
    const html = await generateUI(req.body.prompt);
    res.json({ html });
  } catch {
    res.status(500).json({ error: "LLM generation failed" });
  }
});

app.listen(3333, () => console.log("Local LLM UI server on :3333"));
