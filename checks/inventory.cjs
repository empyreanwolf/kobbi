const ts=require('typescript'), fs=require('node:fs');
const paths=['App.tsx','index.ts',...fs.readdirSync('src').filter(p=>/\.tsx?$/.test(p)).map(p=>'src/'+p),'supabase/functions/gphotos/index.ts','supabase/functions/places/index.ts','studio/studio.html','studio/build.js'];
const app=fs.readFileSync('App.tsx','utf8');
const routes=new Set([...app.slice(app.indexOf('const ROUTES'),app.indexOf('const FULL')).matchAll(/(\w+): \w+/g)].map(x=>x[1]).filter(x=>x!=='ROUTES'));
const called=new Set();
for(const p of paths){
 let raw=fs.readFileSync(p,'utf8');
 if(p.endsWith('html'))raw=raw.split('<script>')[1].split('</script>')[0];
 const src=ts.createSourceFile(p,raw,ts.ScriptTarget.Latest,true,p.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 if(src.parseDiagnostics.length)throw Error(p+' syntax error');
 let functions=[];
 function visit(n){
  if(ts.isFunctionLike(n)&&n.body){
   const start=src.getLineAndCharacterOfPosition(n.getStart()).line+1;
   const name=n.name?.getText()||n.parent.name?.getText()||'(callback)';
   const body=n.body.getText();
   const flags=[/await /.test(body)&&!/(catch|\.error|throw )/.test(body)?'async':'', /Date\.now|new Date/.test(body)?'clock':'', /\.from\(|\.rpc\(|AsyncStorage/.test(body)?'storage':''].filter(Boolean);
   functions.push([start,name.slice(0,48),flags.join(' ')]);
  }
  if(ts.isCallExpression(n)&&/^(?:nav|n)\.(push|replace)$/.test(n.expression.getText())&&ts.isStringLiteral(n.arguments[0]))called.add(n.arguments[0].text);
  ts.forEachChild(n,visit);
 }
 visit(src);
 for(let i=0;i<functions.length;i+=60)console.log('FUNC '+JSON.stringify([p,functions.slice(i,i+60)]));
}
const unknown=[...called].filter(x=>!routes.has(x));
console.log('NAV',routes.size,called.size,unknown,[...routes].filter(x=>!called.has(x)));
if(unknown.length)process.exitCode=1;
