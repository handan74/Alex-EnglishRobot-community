import {readFileSync,lstatSync} from "node:fs";
const json=path=>JSON.parse(readFileSync(path,"utf8"));
const lock=json("package-lock.json").packages;
for(const [path,entry] of Object.entries(lock)){
  if(!path||entry.dev||entry.optional)continue;
  if(!lstatSync(path).isDirectory()||json(path+"/package.json").version!==entry.version)
    throw Error("Missing or incompatible runtime dependency");
}
for(const name of Object.keys(json("package.json").dependencies))await import(name);
await import("./preview.js");
