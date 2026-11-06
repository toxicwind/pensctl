// src/commands/generate-all.ts
import { generateIgnore, runToolkit } from "../root.ts";
export default () => {
  generateIgnore();
  runToolkit("generate-pens-yaml.ts");
  runToolkit("generate-manifest.ts");
  runToolkit("generate-readme.ts", ["--update"]);
  runToolkit("generate-readme.ts", ["--update", "--ranch"]);
  return 0;
};
