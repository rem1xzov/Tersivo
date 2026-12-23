import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import ico from "png-to-ico";
fs.mkdirSync("out", { recursive: true });
const images = [256, 128, 64, 48, 32, 24, 16].map((value) =>
  new Resvg(fs.readFileSync("assets/logo.svg"), { fitTo: { mode: "width", value } })
    .render()
    .asPng(),
);
fs.writeFileSync("out/logo.png", images[0]);
fs.writeFileSync("out/tersivo.ico", await ico(images));
