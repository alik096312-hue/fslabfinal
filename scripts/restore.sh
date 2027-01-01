#!/usr/bin/env bash
# Run after festival.cjs premiere. No command records a result on the pending show before backup.
set -euo pipefail
export BASE_URL=${BASE_URL:-http://127.0.0.1:8080}
export ID=resume-$(date +%s)
export PUB=$(node -p "require('./evidence/premiere.json')[0].show")
export TMP_RESTORE=$(mktemp -d)
other=restore-$$
trap 'docker rm -f "$other-app" "$other" >/dev/null 2>&1 || true; rm -rf "$TMP_RESTORE"' EXIT
node --env-file=.env <<'JS'
const {login,request}=require('./scripts/rehearsal.cjs')
;(async()=>{
 const d=await login('director'),path='api/show/'+process.env.ID
 await request(path,d,{action:'open',version:0,key:'o'})
 const {plan}=await request(path+'/plan',d)
 await request(path,d,{action:'queue',version:1,key:'first',target:plan.path[0]})
 await request(path,await login('operator'),{action:'record',version:2,key:'stall',stall:0})
 const next=await request(path+'/plan',d)
 const pending=await request(path,d,{action:'queue',version:3,key:'q',target:next.plan.path[0]})
 require('fs').writeFileSync(process.env.TMP_RESTORE+'/pending.json',JSON.stringify(pending))
 console.log('Backup point',process.env.ID,pending.phase,pending.pending,pending.version)
})()
JS
docker compose exec -T db pg_dump -U stage -Fc stage > "$TMP_RESTORE/backup"
docker run -d --name "$other" --network none -e POSTGRES_USER=stage -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
for i in {1..60};do if docker exec "$other" pg_isready -h 127.0.0.1 -U stage >/dev/null;then break;fi;sleep 1;done
docker exec -i "$other" pg_restore -U stage -d stage --exit-on-error < "$TMP_RESTORE/backup"
for name in "$ID" "$PUB"; do
 docker exec "$other" psql -At -U stage -c "SELECT json_agg(json_build_object('version',version,'command',command::json,'actor',actor,'key',key,'show',show,'snapshot',snapshot::json,'at',\"at\") ORDER BY version) FROM decision WHERE show='$name'" > "$TMP_RESTORE/$name.json"
 docker exec "$other" psql -At -U stage -c "SELECT state FROM show WHERE id='$name'" > "$TMP_RESTORE/$name-head.json"
 node scripts/replay.cjs "$TMP_RESTORE/$name.json" > "$TMP_RESTORE/$name-view.json"
done
node --env-file=.env <<'JS'
const {ID,PUB,TMP_RESTORE:t}=process.env,assert=require('node:assert/strict')
const {solve,withScore}=require('./dist/stage')
for(const key of [ID,PUB]){
 const head=require(t+'/'+key+'-head.json'),view=require(t+'/'+key+'-view.json')
 for(const k in head)assert.deepEqual(head[k],view[k])
 const expected=key===ID?require(t+'/pending.json'):require('./evidence/premiere.json').at(-1).snapshot
 for(const k in expected)assert.deepEqual(expected[k],view[k])
 console.log('Restored and replayed',key,view.phase,view.version,view.energy,view.loss)
 if(key===ID){
 const result=withScore(view.score,()=>solve(view),view.model)
 assert.equal(view.phase,'Pending')
 assert(result.targets.some(t=>String(t)===String(view.pending)))
 console.log(JSON.stringify({cells:view.cells,previous:view.previous,wall:view.wall,stallUnused:!view.fault,pending:view.pending,root:result.certificate.nodes[result.certificate.root]}))
 }
}
JS
docker run -d --name "$other-app" --network container:"$other" --env-file .env -e DATABASE_URL=postgres://stage@127.0.0.1:5432/stage -e ID "${IMAGE:-parallax:local}" >/dev/null
docker exec -i "$other-app" node <<'JS'
const assert=require('node:assert/strict')
async function send(path,token,body){
 const r=await fetch('http://127.0.0.1:3000/'+path,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},method:body?'POST':'GET',body:JSON.stringify(body)})
 assert(r.ok,String(r.status))
 return r.json()
}
;(async()=>{
 for(let i=0;i<40;i++){
 try{await send('health');break}catch{await new Promise(r=>setTimeout(r,500))}
 }
 const auth=async name=>(await send('login','',{name,password:process.env[name.toUpperCase()+'_PASSWORD']})).token
 const d=await auth('director'),o=await auth('operator'),path='api/show/'+process.env.ID
 const events=await send(path+'/events',d)
 assert.equal(events.length,4)
 const state=await send(path,d)
 assert.deepEqual(await send(path,d,events[3].command),state)
 const after=await send(path,o,{action:'record',version:4,key:'after-restore',stall:-1})
 assert.equal(after.version,5)
 console.log('Restored API returned original queue v4. Operator resumed on copy',after.phase,after.version,after.cells)
})()
JS
