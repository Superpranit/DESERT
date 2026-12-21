// node tools/shoot.cjs <url-path-and-query> <out-prefix> <w> <h> <times...>
const fs=require('fs'),path=require('path'),http=require('http'),{chromium}=require('/home/claude/.npm-global/lib/node_modules/playwright');
const ROOT=process.env.SITE?path.resolve(process.env.SITE):path.resolve(__dirname,'../site'), NM=path.resolve(__dirname,'../node_modules');
const T={'.html':'text/html','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.mind':'application/octet-stream'};
const srv=http.createServer((q,s)=>{let u=decodeURIComponent(q.url.split('?')[0].split('#')[0]);if(u.endsWith('/'))u+='index.html';const f=path.join(ROOT,u);
 if(!f.startsWith(ROOT)||!fs.existsSync(f)){s.writeHead(404);return s.end();}s.setHeader('Content-Type',T[path.extname(f)]||'application/octet-stream');s.end(fs.readFileSync(f));});
(async()=>{const [,,url,out,w,h,...times]=process.argv;await new Promise(r=>srv.listen(0,r));const port=srv.address().port;
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const ctx=await b.newContext({viewport:{width:+w,height:+h}});
await ctx.route('https://cdn.jsdelivr.net/npm/**',r=>{const u=r.request().url();let f;
 if(u.includes('/three@0.160.0/'))f=path.join(NM,'three',u.split('/three@0.160.0/')[1]);
 if(u.includes('/mind-ar@1.2.5/'))f=path.join(NM,'mind-ar',u.split('/mind-ar@1.2.5/')[1]);
 return f&&fs.existsSync(f)?r.fulfill({path:f,contentType:'text/javascript'}):r.continue();});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push('PAGE '+e.stack));p.on('console',m=>{const x=m.text();if((m.type()==='error'||m.type()==='warning')&&!/ERR_TUNNEL|ReadPixels|GPU stall|favicon/.test(x))errs.push(x.slice(0,500))});
const t0=Date.now();await p.goto(`http://127.0.0.1:${port}/${url}`);
for(const s of times){const wt=(+s)*1000-(Date.now()-t0);if(wt>0)await p.waitForTimeout(wt);const pt=await p.evaluate(()=>(performance.now()/1000).toFixed(1));await p.screenshot({path:`${out}-${s}.png`});console.log('shot',s,'perf',pt);}
console.log(errs.length?errs.slice(0,10).join('\n'):'no errors');await b.close();srv.close();})();
