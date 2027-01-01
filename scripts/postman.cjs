// Install newman in a temporary prefix and set NODE_PATH (see API.md).
const newman = require("newman");
const envVar = [
  { key: "base", value: process.env.BASE_URL || "http://127.0.0.1:8080" },
];
for (const name of ["director", "operator", "critic"]) {
  const value = process.env[name.toUpperCase() + "_PASSWORD"];
  if (!value) throw Error("Missing " + name + " credential");
  envVar.push({ key: name + "Password", value });
}
newman.run(
  { collection: require("../ops/Parallax.postman_collection.json"), envVar },
  (err, summary) => {
    if (err) throw Error("Collection failed to start");
    console.log(
      "Newman",
      require("newman/package.json").version,
      envVar[0].value,
    );
    for (const execution of summary.run.executions)
      console.log(execution.item.name, execution.response?.code);
    console.log(summary.run.stats.assertions);
    if (summary.run.failures.length) process.exitCode = 1;
  },
);
