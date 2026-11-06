// src/commands/generate-readme.ts
import { runToolkit } from "../root.ts";
export default () => { runToolkit("generate-readme.ts", ["--update"]); return 0; };
