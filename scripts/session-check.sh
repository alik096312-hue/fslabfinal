#!/usr/bin/env bash
set -euo pipefail
id="expiry-$$"
docker compose run --no-deps --rm -d --name "$id" -e SESSION_SECONDS=2 -e INSTANCE_ID="$id" east >/dev/null
trap 'docker stop -t 1 "$id" >/dev/null' EXIT
docker exec -i "$id" node <<'JS'
const assert=require("node:assert/strict");
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const call=(host,path,opts={})=>fetch("http://"+host+":3000/"+path,opts);
(async()=>{
 for(let i=0;i<80;i++){
 if((await call("127.0.0.1","health").catch(()=>null))?.ok)break;
 await wait(250)
 }
 async function login(host){
 const r=await call(host,"login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"operator",password:process.env.OPERATOR_PASSWORD})});
 assert.equal(r.status,201);
 console.log("Authenticated by",r.headers.get("X-Node"));
 return {Authorization:"Bearer "+(await r.json()).token}
 }
 async function check(host,path,headers,expected){
 const r=await call(host,"api/"+path,{headers,method:path==="logout"?"POST":"GET"});
 console.log(r.headers.get("X-Node"),path,"expected",expected,"received",r.status);
 assert.equal(r.status,expected)
 }
 const short=await login("127.0.0.1");
 await check("west","score",short,200);
 await wait(2200);
 await check("west","score",short,401);
 const session=await login("west");
 await check("west","score",session,200);
 await check("west","show/session-role",{...session,"Content-Type":"application/json"},200);
 const deny=await call("west","api/show/session-role",{method:"POST",headers:{...session,"Content-Type":"application/json"},body:JSON.stringify({action:"open",version:0,key:"forbidden"})});
 console.log("Wrong role",deny.headers.get("X-Node"),deny.status);
 assert.equal(deny.status,403);
 await check("127.0.0.1","logout",session,201);
 await check("west","score",session,401);
})();
JS
