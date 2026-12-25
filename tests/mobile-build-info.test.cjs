const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/index.template.html'),'utf8');
const version = require('../app.config.json').version;
test('existing build block is unique and the last Help scroll-body item',()=>{
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
 assert.doesNotMatch(main,/id="buildVersion"/);
 const help=html.match(/<dialog id="helpDialog"[^>]*>([\s\S]*?)<\/dialog>/)[1];
 const start=help.indexOf('<div class="dialog-body">');let depth=0,end=-1;
 for(const m of help.slice(start).matchAll(/<div\b[^>]*>|<\/div>/g)){depth+=m[0].startsWith('</')?-1:1;if(depth===0){end=start+m.index;break;}}
 assert.ok(end>start);const body=help.slice(start,end);
 assert.match(body, /<details data-bk-about class="build-details">[\s\S]*?<dt data-i18n="appVersion">[\s\S]*?<dd id="buildVersion">[^<]+<\/dd>[\s\S]*?<dt data-i18n="appLicense">[\s\S]*?<dd>MIT License<\/dd>[\s\S]*?<dt data-i18n="builtAt">[\s\S]*?<dd id="builtAt">[^<]+<\/dd>[\s\S]*?<\/details>\s*$/);
 assert.equal((body.match(/class="about-row"/g)||[]).length,3);
 assert.match(body, /class="about-icon"[^>]*[\s\S]*class="about-chevron"/);
 assert.match(body, /<details data-bk-license class="license-details">[\s\S]*?<pre[^>]*>MIT License[\s\S]*?THE SOFTWARE IS PROVIDED "AS IS"/);
 assert.ok(body.includes(`id="buildVersion">${version}</dd>`));
 for(const id of ["buildVersion", "builtAt"])assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1);
 assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0],/id="(?:versionBadge|buildVersion|footerVersion)"/);
});
test('only the informational footer is hidden at the existing phone breakpoint',()=>{
 const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
 const start=css.search(/@media\s*\(max-width:\s*600px\)[^{]*\{/);assert.ok(start>=0);
 const open=css.indexOf('{',start);let depth=1,end=open+1;for(;end<css.length&&depth;end++){if(css[end]==='{')depth++;if(css[end]==='}')depth--;}
 assert.match(css.slice(open+1,end-1),/(?:^|})\s*footer\s*\{\s*display:\s*none\s*;?\s*\}/);
});
test('keyboard disclosure clicks do not close Help; genuine backdrop clicks still do',()=>{
 const handler=html.match(/helpDialog\.addEventListener\('click',\s*event\s*=>\s*\{(.*?)\}\);/)[1];
 const dialog={closed:0,getBoundingClientRect(){return{left:20,right:300,top:20,bottom:400}},close(){this.closed++}};
 const run=new Function('helpDialog','event','closeHelp',handler);
 run(dialog,{target:{},clientX:0,clientY:0},()=>dialog.close());assert.equal(dialog.closed,0);
 run(dialog,{target:dialog,clientX:0,clientY:0},()=>dialog.close());assert.equal(dialog.closed,1);
});
