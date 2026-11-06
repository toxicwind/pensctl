// src/commands/generate-pen-readmes.ts
import { runToolkit } from "../root.ts";
export default () => { runToolkit("readme-gen.ts", ["--all"]); return 0; };
