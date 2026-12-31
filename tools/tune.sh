#!/bin/sh
# tools/tune.sh <data folder> '<options>' : mean results on the eight reviews used for tuning
cd "$(dirname "$0")/.."
for g in "Donners_2021 Nelson_2002 Chou_2004 Oud_2018 Meijboom_2021" "Smid_2020 van_de_Schoot_2018" "Moran_2021"; do node test/bench.mjs "$1" --opt "$2" $g & done | node -e '
const r=require("fs").readFileSync(0,"utf8").trim().split("\n").map(JSON.parse), m=k=>(r.reduce((a,x)=>a+x[k],0)/r.length).toFixed(3);
console.log(process.argv[1], "read95", m("read95"), "read100", m("read100"), "recall10", m("recall10"), "first", r.map(x=>x.n.slice(0,5)+":"+x.first).join(" "), "avg ms", m("avg"), "max", Math.max(...r.map(x=>x.max)));' "$2"
