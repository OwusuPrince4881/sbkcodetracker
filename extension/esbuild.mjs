// Bundles the extension (and, with --tests, the integration test suite) into
// self-contained CommonJS files so `vsce package --no-dependencies` works.
import * as esbuild from "esbuild";

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");
const tests = process.argv.includes("--tests");

const common = {
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node20",
  external: ["vscode", "mocha"],
  sourcemap: !production,
  minify: production,
  logLevel: "info",
};

const options = tests
  ? {
      ...common,
      entryPoints: ["test/integration/suite.test.ts"],
      outfile: "out/test/suite.test.js",
    }
  : { ...common, entryPoints: ["src/extension.ts"], outfile: "dist/extension.js" };

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
