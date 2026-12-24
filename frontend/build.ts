// Builds the card bundle into the integration, so the integration can serve it.
import pkg from "./package.json";
import manifest from "../custom_components/petkit_feeder/manifest.json";

if (pkg.version !== manifest.version) {
  console.error(
    `Version mismatch: frontend/package.json is ${pkg.version}, manifest.json is ${manifest.version}`,
  );
  process.exit(1);
}

const result = await Bun.build({
  entrypoints: ["src/card.ts"],
  outdir: "../custom_components/petkit_feeder/frontend",
  naming: "petkit-feeder-card.js",
  target: "browser",
  format: "esm",
  minify: true,
  define: { __CARD_VERSION__: JSON.stringify(pkg.version) },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
const bundle = await result.outputs[0].text();
if (bundle.includes("Lit is in dev mode")) {
  console.error(
    "The bundle has Lit's development build: run the build script, which sets NODE_ENV=production.",
  );
  process.exit(1);
}
console.log(`Built petkit-feeder-card.js ${pkg.version}`);
