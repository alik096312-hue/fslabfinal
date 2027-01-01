const { verify, verifyOptimal } = require("../dist/verify");
const fs = require("node:fs");
if (process.argv.length < 3)
  throw Error("Pass one or more score/model/certificate JSON bundles");
const check = process.argv.includes("--optimal") ? verifyOptimal : verify;
for (const file of process.argv.slice(2).filter((f) => f !== "--optimal")) {
  const { score, model, certificate } = JSON.parse(
    fs.readFileSync(file, "utf8"),
  );
  console.log(file, check(score, model, certificate));
}
