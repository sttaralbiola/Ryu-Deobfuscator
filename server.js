const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const ENGINE=process.env.ENGINE_DIR||'/engine', MAX=5*1024*1024, LIMIT=600000;
const VERSIONS=['auto','14.7','14.8','14.9','15.0','15.1','15.2'];
let busy=false;
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/health') return res.end('ok');
  if(req.method==='GET'&&url.pathname==='/'){res.setHeader('content-type','text/html; charset=utf-8');return fs.createReadStream(path.join(__dirname,'public/index.html')).pipe(res);}
  if(req.method!=='POST'||url.pathname!=='/deobfuscate'){res.statusCode=404;return res.end('Not found');}
  const fail=(c,m)=>{res.statusCode=c;res.end(JSON.stringify({type:'error',message:m})+'\n');};
  const name=url.searchParams.get('name')||'', ver=url.searchParams.get('version')||'auto';
  if(!/\.(lua|luau|txt)$/i.test(name)) return fail(400,'Lua, Luau or TXT files only.');
  if(!VERSIONS.includes(ver)) return fail(400,'Unknown version.');
  const chunks=[];let size=0;
  req.on('data',d=>{size+=d.length;if(size<=MAX)chunks.push(d);});
  req.on('end',()=>{
    if(size>MAX) return fail(413,'File is over 5 MB.');
    if(!size) return fail(400,'File is empty.');
    if(busy) return fail(429,'Another file is being processed. Try again in a minute.');
    busy=true;
    res.writeHead(200,{'content-type':'application/x-ndjson','cache-control':'no-store','x-accel-buffering':'no'});
    const send=o=>res.write(JSON.stringify(o)+'\n'), log=t=>send({type:'log',text:t});
    let dir,child,timer,beat,all='',timedOut=false;
    const kill=()=>{try{process.kill(-child.pid,'SIGKILL')}catch{}};
    const done=o=>{if(!busy)return;busy=false;clearTimeout(timer);clearInterval(beat);send(o);res.end();if(dir)fs.rmSync(dir,{recursive:true,force:true});};
    try{
      dir=fs.mkdtempSync(path.join(os.tmpdir(),'job-'));
      let src=Buffer.concat(chunks).toString('latin1').replace(/^\xEF\xBB\xBF/,'');
      const found=(src.slice(0,500).match(/Luraph Obfuscator v(\d+\.\d+)/)||[])[1];
      if(found) log('File header says Luraph v'+found+(ver!=='auto'&&ver!==found?' (using this, not v'+ver+')':''));
      else if(ver!=='auto'){src=`-- This file was protected using Luraph Obfuscator v${ver} [https://lura.ph/]\n`+src;log('No header found, treating as v'+ver);}
      const input=path.join(dir,'in.lua'), out=path.join(dir,'out.lua');
      fs.writeFileSync(input,src,'latin1');
      child=spawn('node',[path.join(ENGINE,'deob.js'),input,'-o',out],{detached:true,env:{PATH:process.env.PATH,HOME:os.tmpdir(),PYTHON_BIN:'python3'}});
      const onData=d=>{const t=d.toString().split(dir).join('');all=(all+t).slice(-20000);t.split('\n').filter(x=>x.trim()).forEach(x=>log(x.slice(0,300)));};
      child.stdout.on('data',onData);child.stderr.on('data',onData);
      timer=setTimeout(()=>{timedOut=true;kill();},LIMIT);
      beat=setInterval(()=>send({type:'ping'}),10000);
      child.on('error',e=>done({type:'error',message:e.message}));
      child.on('close',code=>{
        if(timedOut) return done({type:'error',message:'Stopped after 10 minutes. The file is too heavy for this server.'});
        if(code!==0||!fs.existsSync(out)||!fs.statSync(out).size)
          return done({type:'error',message:all.split('\n').filter(x=>/\[!\]|Error/.test(x)).slice(-4).join('\n')||'Engine exited with code '+code+' (possibly out of memory).'});
        done({type:'result',partial:/writing behaviour trace|unknown obfuscator/.test(all),code:fs.readFileSync(out,'utf8')});
      });
      res.on('close',()=>{if(busy&&!res.writableFinished){kill();busy=false;clearTimeout(timer);clearInterval(beat);}});
    }catch(e){done({type:'error',message:e.message});}
  });
}).listen(process.env.PORT||10000,'0.0.0.0');
