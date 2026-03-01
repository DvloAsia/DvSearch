import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Search, X, ShieldCheck, FileText, Video, Music,
  Archive, Package, Magnet, ArrowUpRight, Clock,
  ChevronLeft, ChevronRight, Lock, Eye, User, LogOut,
  Settings, AlertTriangle, Filter, HardDrive, CheckCircle2,
  ChevronDown, Star, ArrowLeft, Github, Copy, Check,
  Layers, Globe, RefreshCw, BookOpen, Zap, TrendingUp,
  Users, Activity, Shield, BarChart2, Ban, Download,
  Hash, Radio, Server, EyeOff
} from "lucide-react";

// ─── TYPES ────────────────────────────────────────────────────────────────────
type ResType = "all"|"magnet"|"pan"|"doc"|"video"|"audio"|"software"|"archive"|"github";
type SortMode = "relevance"|"time"|"size"|"stars";
type PageView  = "home"|"search"|"login"|"register"|"admin";
type SrcId     = "panhub"|"github"|"ddg"|"btdig"|"nyaa"|"archive"|"zlibrary";
type AdminTab  = "dashboard"|"users"|"logs"|"blacklist"|"sources"|"announcements";

interface Result {
  id:string; title:string; url:string; domain:string; desc:string;
  type:Exclude<ResType,"all">; size?:string; time:string;
  trusted:boolean; blocked:boolean; blockReason?:string;
  source:SrcId; stars?:number; lang?:string; seeds?:number;
}
interface AppUser { username:string; isAdmin:boolean; avatar:string; }
interface DBUser  { id:number; username:string; password:string; isAdmin:number; banned:number; createdAt:string; }

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const ADMIN_USER = "DvloAsia";
const ADMIN_PASS = "u7i8o9km";

const DEFAULT_BAD_DOMAINS = [
  "malware.example","phishing-site.xyz","trojan.ru","gamble-trap.com",
  "scam-link.net","virus-download.org","fraud-shop.cn","ransomware.io",
  "fake-bank.com","bet365-fake.com","casino-trap.net","slot-fraud.vip",
];
const DEFAULT_BAD_WORDS = ["诈骗","木马","钓鱼","博彩","赌场","病毒下载","非法赌博","网络赌博"];

const SOURCE_DEFS: Record<SrcId,{name:string;desc:string;types:ResType[];enabled:boolean}> = {
  panhub:   {name:"PanHub",     desc:"网盘资源聚合索引",         types:["pan","doc","video","audio","software","archive"], enabled:true},
  github:   {name:"GitHub",     desc:"全球最大开源代码仓库",      types:["github","software"],                              enabled:true},
  ddg:      {name:"DuckDuckGo", desc:"全网内容搜索",              types:["all"],                                            enabled:true},
  btdig:    {name:"BTDig",      desc:"BT/磁力种子搜索引擎",       types:["magnet","video","audio","software","archive"],    enabled:true},
  nyaa:     {name:"Nyaa",       desc:"动漫/字幕资源搜索",          types:["video","audio","archive"],                        enabled:true},
  archive:  {name:"Archive.org",desc:"互联网档案馆，开放内容",     types:["doc","video","audio","archive"],                  enabled:true},
  zlibrary: {name:"Z-Library",  desc:"电子书/学术文献",            types:["doc"],                                            enabled:true},
};

const C = {
  bg:"#F5F5F7", surface:"#FFFFFF",
  border:"rgba(0,0,0,0.09)", borderStrong:"rgba(0,0,0,0.18)",
  text:"#1D1D1F", textSec:"#6E6E73", textTer:"#AEAEB2",
};

const TM: Record<ResType,{label:string;Ic:React.FC<{sz?:number;cl?:string}>}> = {
  all:      {label:"全部",    Ic:p=><Filter    size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  magnet:   {label:"磁力",    Ic:p=><Magnet    size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  pan:      {label:"网盘",    Ic:p=><HardDrive size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  doc:      {label:"文档",    Ic:p=><FileText  size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  video:    {label:"视频",    Ic:p=><Video     size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  audio:    {label:"音频",    Ic:p=><Music     size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  software: {label:"软件",    Ic:p=><Package   size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  archive:  {label:"压缩包",  Ic:p=><Archive   size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
  github:   {label:"GitHub", Ic:p=><Github    size={p.sz??14} color={p.cl} strokeWidth={1.7}/>},
};

// ─── SQLITE WASM ──────────────────────────────────────────────────────────────
let _db:any=null, _dbReady=false;
const _esc=(s:string)=>s.replace(/'/g,"''");

async function initDB(){
  if(_dbReady) return;
  try {
    const SQL = await (window as any).initSqlJs({
      locateFile:(f:string)=>`https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}`
    });
    const saved=localStorage.getItem("dvs_db5");
    _db = saved
      ? new SQL.Database(Uint8Array.from(atob(saved),(c:string)=>c.charCodeAt(0)))
      : new SQL.Database();
    _db.run(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL,password TEXT NOT NULL,isAdmin INTEGER DEFAULT 0,banned INTEGER DEFAULT 0,createdAt TEXT DEFAULT CURRENT_TIMESTAMP)`);
    _db.run(`CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT,query TEXT,type TEXT,count INTEGER,sources TEXT,createdAt TEXT DEFAULT CURRENT_TIMESTAMP)`);
    _db.run(`CREATE TABLE IF NOT EXISTS blacklist(id INTEGER PRIMARY KEY AUTOINCREMENT,value TEXT UNIQUE,kind TEXT,createdAt TEXT DEFAULT CURRENT_TIMESTAMP)`);
    _db.run(`CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT,content TEXT,active INTEGER DEFAULT 1,createdAt TEXT DEFAULT CURRENT_TIMESTAMP)`);
    const ar=_db.exec(`SELECT id FROM users WHERE username='${ADMIN_USER}'`);
    if(!ar.length||!ar[0].values.length)
      _db.run(`INSERT OR IGNORE INTO users(username,password,isAdmin)VALUES('${ADMIN_USER}','${ADMIN_PASS}',1)`);
    for(const d of DEFAULT_BAD_DOMAINS) _db.run(`INSERT OR IGNORE INTO blacklist(value,kind)VALUES('${_esc(d)}','domain')`);
    for(const w of DEFAULT_BAD_WORDS)   _db.run(`INSERT OR IGNORE INTO blacklist(value,kind)VALUES('${_esc(w)}','keyword')`);
    _saveDB(); _dbReady=true;
  } catch(e){ console.warn("SQLite unavailable",e); }
}

function _saveDB(){
  if(!_db) return;
  try{ const d=_db.export(); localStorage.setItem("dvs_db5",btoa(String.fromCharCode(...d))); }catch{}
}
function _q(sql:string):any[][]{
  if(!_db) return [];
  try{ const r=_db.exec(sql); return r.length?r[0].values:[]; }catch{ return []; }
}

function dbGetUser(u:string):DBUser|null{
  const r=_q(`SELECT id,username,password,isAdmin,banned,createdAt FROM users WHERE username='${_esc(u)}'`);
  if(!r.length) return null;
  const [id,un,pw,ia,bn,ca]=r[0];
  return{id:id as number,username:un as string,password:pw as string,isAdmin:ia as number,banned:bn as number,createdAt:ca as string};
}
function dbCreate(u:string,p:string):{ok:boolean;err?:string}{
  if(dbGetUser(u)) return{ok:false,err:"用户名已存在"};
  if(_db){try{_db.run(`INSERT INTO users(username,password)VALUES('${_esc(u)}','${_esc(p)}')`);_saveDB();return{ok:true};}catch(e:any){return{ok:false,err:e.message};}}
  const ls=JSON.parse(localStorage.getItem("dvs_users")||"[]");
  ls.push({id:Date.now(),username:u,password:p,isAdmin:0,banned:0,createdAt:new Date().toISOString()});
  localStorage.setItem("dvs_users",JSON.stringify(ls));
  return{ok:true};
}
function dbAllUsers():DBUser[]{
  const r=_q("SELECT id,username,password,isAdmin,banned,createdAt FROM users ORDER BY id DESC");
  if(r.length) return r.map(([id,u,p,ia,bn,ca]:any[])=>({id,username:u,password:p,isAdmin:ia,banned:bn,createdAt:ca}));
  return JSON.parse(localStorage.getItem("dvs_users")||"[]");
}
function dbBanUser(u:string,ban:boolean){if(u===ADMIN_USER)return;if(_db){_db.run(`UPDATE users SET banned=${ban?1:0} WHERE username='${_esc(u)}'`);_saveDB();}}
function dbDelUser(u:string){if(u===ADMIN_USER)return;if(_db){_db.run(`DELETE FROM users WHERE username='${_esc(u)}'`);_saveDB();}else{const ls=JSON.parse(localStorage.getItem("dvs_users")||"[]");localStorage.setItem("dvs_users",JSON.stringify(ls.filter((x:DBUser)=>x.username!==u)));}}
function dbSetAdmin(u:string,ia:boolean){if(u===ADMIN_USER)return;if(_db){_db.run(`UPDATE users SET isAdmin=${ia?1:0} WHERE username='${_esc(u)}'`);_saveDB();}}
function dbLog(u:string,q:string,type:string,count:number,sources:string){if(_db)try{_db.run(`INSERT INTO logs(username,query,type,count,sources)VALUES('${_esc(u)}','${_esc(q)}','${type}',${count},'${_esc(sources)}')`);_saveDB();}catch{}}
function dbLogs():any[]{const r=_q("SELECT username,query,type,count,sources,createdAt FROM logs ORDER BY id DESC LIMIT 500");return r.map(([u,q,t,c,s,ca])=>({username:u,query:q,type:t,count:c,sources:s,createdAt:ca}));}
function dbStats():{total:number;today:number;topQ:{q:string;n:number}[]}{
  if(!_db)return{total:0,today:0,topQ:[]};
  const total=(_q("SELECT COUNT(*) FROM logs")[0]?.[0]as number)||0;
  const today=(_q(`SELECT COUNT(*) FROM logs WHERE date(createdAt)=date('now')`)[0]?.[0]as number)||0;
  const tq=_q("SELECT query,COUNT(*) n FROM logs GROUP BY query ORDER BY n DESC LIMIT 8");
  return{total,today,topQ:tq.map(([q,n])=>({q:q as string,n:n as number}))};
}
function dbBL():{id:number;value:string;kind:string}[]{return _q("SELECT id,value,kind FROM blacklist ORDER BY id DESC").map(([id,v,k])=>({id:id as number,value:v as string,kind:k as string}));}
function dbAddBL(v:string,k:string){if(_db){_db.run(`INSERT OR IGNORE INTO blacklist(value,kind)VALUES('${_esc(v)}','${k}')`);_saveDB();}}
function dbDelBL(id:number){if(_db){_db.run(`DELETE FROM blacklist WHERE id=${id}`);_saveDB();}}
function dbAnns():{id:number;content:string;active:number}[]{return _q("SELECT id,content,active FROM announcements ORDER BY id DESC").map(([id,c,a])=>({id:id as number,content:c as string,active:a as number}));}
function dbAddAnn(c:string){if(_db){_db.run(`INSERT INTO announcements(content)VALUES('${_esc(c)}')`);_saveDB();}}
function dbToggleAnn(id:number,a:boolean){if(_db){_db.run(`UPDATE announcements SET active=${a?1:0} WHERE id=${id}`);_saveDB();}}
function dbDelAnn(id:number){if(_db){_db.run(`DELETE FROM announcements WHERE id=${id}`);_saveDB();}}

function checkSafe(url:string,title:string):{ok:boolean;reason?:string}{
  const s=(url+title).toLowerCase();
  for(const{value,kind} of dbBL()){
    if(kind==="domain"&&s.includes(value))return{ok:false,reason:`恶意域名`};
    if(kind==="keyword"&&s.includes(value))return{ok:false,reason:`屏蔽词`};
  }
  return{ok:true};
}

// ─── SEARCH SOURCES ───────────────────────────────────────────────────────────
function detectType(url:string,t:string,d:string):Exclude<ResType,"all">{
  const s=(url+t+d).toLowerCase();
  if(/magnet:|\.torrent/.test(s)||s.includes("磁力")||s.includes("种子"))return"magnet";
  if(/pan\.baidu|aliyundrive|alipan|123pan|quark\.cn|cloud\.189|lanzou|pikpak|115\.com/i.test(s)||s.includes("网盘")||s.includes("云盘"))return"pan";
  if(/\.(mp4|mkv|avi|mov|flv|ts|rmvb|webm)/.test(s)||["视频","movie","film","电影","剧集"].some(k=>s.includes(k)))return"video";
  if(/\.(mp3|flac|aac|wav|ape|ogg|m4a)/.test(s)||["音乐","music","album","专辑"].some(k=>s.includes(k)))return"audio";
  if(/\.(zip|rar|7z|tar\.gz|tar\.bz2)/.test(s)||s.includes("压缩包"))return"archive";
  if(/\.(exe|dmg|apk|msi|pkg|deb|rpm|ipa)/.test(s)||["软件","安装包","app下载"].some(k=>s.includes(k)))return"software";
  if(/\.(pdf|epub|doc|docx|pptx|xlsx|txt|mobi|azw3)/.test(s)||["文档","电子书","论文","教材","ebook"].some(k=>s.includes(k)))return"doc";
  return"doc";
}

async function srcPanHub(q:string,pg:number):Promise<Result[]>{
  try{
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(`https://panhub.win/search?keyword=${encodeURIComponent(q)}&page=${pg}`)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(9000)});
    const j=await res.json();const html:string=j.contents??"";
    const out:Result[]=[],seen=new Set<string>();
    const sReg=/(\d+(?:\.\d+)?\s*(?:GB|MB|KB|TB))/i;
    const lReg=/<a\s+[^>]*href="(https?:\/\/[^"]+)"[^>]*>([^<]{4,120})<\/a>/g;
    let m:RegExpExecArray|null;
    while((m=lReg.exec(html))!==null&&out.length<15){
      const[,href,title]=m;
      if(seen.has(href)||title.length<4)continue;
      if(!q.split(/\s+/).some(w=>title.toLowerCase().includes(w.toLowerCase())))continue;
      seen.add(href);
      let domain="";try{domain=new URL(href).hostname.replace("www.","");}catch{}
      const szm=sReg.exec(html.slice(Math.max(0,m.index-200),m.index+200));
      const safe=checkSafe(href,title);
      out.push({id:`ph-${Date.now()}-${out.length}`,title,url:href,domain,desc:"",type:detectType(href,title,""),size:szm?szm[1]:undefined,time:"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"panhub"});
    }
    return out;
  }catch(e){console.warn("PanHub:",e);return[];}
}

async function srcGitHub(q:string,pg:number):Promise<Result[]>{
  try{
    const res=await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=15&page=${pg}`,{headers:{"Accept":"application/vnd.github.v3+json"},signal:AbortSignal.timeout(9000)});
    if(!res.ok)throw new Error(`GH ${res.status}`);
    const data=await res.json();
    return(data.items??[]).map((r:any,i:number)=>({
      id:`gh-${r.id}`,title:r.full_name,url:r.html_url,domain:"github.com",
      desc:r.description||"",type:"github" as const,
      time:r.updated_at?new Date(r.updated_at).toLocaleDateString("zh-CN"):"",
      trusted:true,blocked:false,source:"github" as SrcId,
      stars:r.stargazers_count,lang:r.language,
      size:r.size?`${(r.size/1024).toFixed(1)} MB`:undefined,
    }));
  }catch(e){console.warn("GitHub:",e);return[];}
}

async function srcDDG(q:string,type:ResType):Promise<Result[]>{
  try{
    const hints:Record<ResType,string>={all:"下载 资源",magnet:"magnet 磁力 torrent 种子",pan:"网盘 百度网盘 阿里云盘 分享",doc:"PDF 文档 电子书 下载",video:"视频 下载 mp4 mkv 电影",audio:"音乐 mp3 flac 下载 专辑",software:"软件 下载 安装 免费",archive:"压缩包 zip rar 7z 下载",github:"github 开源 项目 代码"};
    const fq=q+" "+hints[type];
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(`https://api.duckduckgo.com/?q=${encodeURIComponent(fq)}&format=json&no_html=1&skip_disambig=1`)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(8000)});
    const j=await res.json();const data=JSON.parse(j.contents??"{}");
    const out:Result[]=[],seen=new Set<string>();
    for(const t of [...(data.RelatedTopics??[]),...(data.Results??[])].slice(0,12)){
      const url=t.FirstURL||t.firstURL||"",text=t.Text||"";
      if(!url||seen.has(url)||!text)continue;
      seen.add(url);
      let domain="";try{domain=new URL(url).hostname.replace("www.","");}catch{}
      const safe=checkSafe(url,text);
      out.push({id:`ddg-${Date.now()}-${out.length}`,title:text.slice(0,90)||url,url,domain,desc:text,type:detectType(url,text,""),time:"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"ddg"});
    }
    return out;
  }catch(e){console.warn("DDG:",e);return[];}
}

async function srcBTDig(q:string,pg:number):Promise<Result[]>{
  try{
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(`https://btdig.com/search?q=${encodeURIComponent(q)}&p=${pg-1}`)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(9000)});
    const j=await res.json();const html:string=j.contents??"";
    const out:Result[]=[],seen=new Set<string>();
    const magReg=/magnet:\?xt=urn:btih:[a-fA-F0-9]{40}[^"'\s]*/g;
    const nameReg=/<div[^>]*class="[^"]*torrent_name[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
    const sizeReg2=/<div[^>]*class="[^"]*torrent_size[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
    const names:string[]=[],sizes:string[]=[],magnets:string[]=[];
    let nm:RegExpExecArray|null;
    while((nm=nameReg.exec(html))!==null)names.push(nm[1].replace(/<[^>]+>/g,"").trim());
    while((nm=sizeReg2.exec(html))!==null)sizes.push(nm[1].replace(/<[^>]+>/g,"").trim());
    while((nm=magReg.exec(html))!==null)magnets.push(nm[0]);
    for(let i=0;i<Math.min(magnets.length,12);i++){
      const mag=magnets[i];if(seen.has(mag))continue;seen.add(mag);
      const title=names[i]||`磁力资源 #${i+1}`;
      const safe=checkSafe(mag,title);
      out.push({id:`bt-${Date.now()}-${i}`,title,url:mag,domain:"btdig.com",desc:"BTDig 磁力搜索",type:"magnet",size:sizes[i]||undefined,time:"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"btdig"});
    }
    return out;
  }catch(e){console.warn("BTDig:",e);return[];}
}

async function srcNyaa(q:string,pg:number):Promise<Result[]>{
  try{
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(`https://nyaa.si/?f=0&c=0_0&q=${encodeURIComponent(q)}&p=${pg}`)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(9000)});
    const j=await res.json();const html:string=j.contents??"";
    const out:Result[]=[],seen=new Set<string>();
    const rowReg=/<tr[^>]*class="[^"]*(?:default|success|danger)[^"]*"[^>]*>([\s\S]*?)<\/tr>/g;
    let rm:RegExpExecArray|null;
    while((rm=rowReg.exec(html))!==null&&out.length<12){
      const row=rm[1];
      const nameM=/<a[^>]+href="\/view\/\d+"[^>]*>([^<]+)<\/a>/.exec(row);
      const magM=/magnet:\?xt=urn:btih:[a-fA-F0-9]{40}[^"'\s]*/.exec(row);
      const sizeM=/<td[^>]*class="text-center"[^>]*>([^<]+)<\/td>/.exec(row);
      const title=nameM?nameM[1].trim():"";
      const url=magM?magM[0]:"";
      if(!title||!url||seen.has(url))continue;
      seen.add(url);
      const safe=checkSafe(url,title);
      out.push({id:`ny-${Date.now()}-${out.length}`,title,url,domain:"nyaa.si",desc:"Nyaa 动漫资源",type:detectType(url,title,""),size:sizeM?sizeM[1].trim():undefined,time:"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"nyaa"});
    }
    return out;
  }catch(e){console.warn("Nyaa:",e);return[];}
}

async function srcArchive(q:string,pg:number):Promise<Result[]>{
  try{
    const url=`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title,description,mediatype,item_size,publicdate&rows=12&page=${pg}&output=json`;
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(9000)});
    const j=await res.json();const data=JSON.parse(j.contents??"{}");
    return((data.response?.docs)??[]).map((d:any)=>{
      const iurl=`https://archive.org/details/${d.identifier}`;
      const typeMap:any={texts:"doc",movies:"video",audio:"audio",software:"software"};
      const safe=checkSafe(iurl,d.title||"");
      return{id:`arc-${d.identifier}`,title:d.title||d.identifier,url:iurl,domain:"archive.org",desc:d.description||"",type:typeMap[d.mediatype]||"doc",size:d.item_size?`${(d.item_size/1048576).toFixed(1)} MB`:undefined,time:d.publicdate?d.publicdate.slice(0,10):"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"archive" as SrcId};
    });
  }catch(e){console.warn("Archive:",e);return[];}
}

async function srcZLib(q:string,pg:number):Promise<Result[]>{
  try{
    const proxy=`https://api.allorigins.win/get?url=${encodeURIComponent(`https://z-lib.id/s/${encodeURIComponent(q)}?page=${pg}`)}`;
    const res=await fetch(proxy,{signal:AbortSignal.timeout(9000)});
    const j=await res.json();const html:string=j.contents??"";
    const out:Result[]=[],seen=new Set<string>();
    const lReg=/<a[^>]+href="(\/book\/[^"]+)"[^>]*>([^<]{5,120})<\/a>/g;
    let lm:RegExpExecArray|null;
    while((lm=lReg.exec(html))!==null&&out.length<10){
      const href=`https://z-lib.id${lm[1]}`,title=lm[2].trim();
      if(out.some(r=>r.url===href))continue;
      if(seen.has(href))continue;seen.add(href);
      const safe=checkSafe(href,title);
      out.push({id:`zl-${Date.now()}-${out.length}`,title,url:href,domain:"z-lib.id",desc:"Z-Library 电子书",type:"doc",time:"",trusted:safe.ok,blocked:!safe.ok,blockReason:safe.reason,source:"zlibrary"});
    }
    return out;
  }catch(e){console.warn("ZLib:",e);return[];}
}

async function multiSearch(q:string,exact:string,exclude:string,type:ResType,sort:SortMode,pg:number):Promise<{results:Result[];sources:string[];error?:string}>{
  const fq=exact?`${q} "${exact}"`:q;
  const jobs:Promise<Result[]>[]=[];const snames:string[]=[];
  const need=(t:ResType[])=>type==="all"||t.includes(type);
  if(need(["github","software"])){jobs.push(srcGitHub(fq,pg));snames.push("GitHub");}
  if(need(["pan","doc","video","audio","software","archive"])){jobs.push(srcPanHub(fq,pg));snames.push("PanHub");}
  if(need(["magnet","video","audio","software","archive"])){jobs.push(srcBTDig(fq,pg));snames.push("BTDig");}
  if(need(["video","audio","archive"])){jobs.push(srcNyaa(fq,pg));snames.push("Nyaa");}
  if(need(["doc","video","audio","archive"])){jobs.push(srcArchive(fq,pg));snames.push("Archive.org");}
  if(need(["doc"])){jobs.push(srcZLib(fq,pg));snames.push("Z-Library");}
  jobs.push(srcDDG(fq,type));snames.push("DuckDuckGo");

  const settled=await Promise.allSettled(jobs);
  let all:Result[]=[],active:string[]=[];
  settled.forEach((r,i)=>{if(r.status==="fulfilled"&&r.value.length>0){all.push(...r.value);active.push(snames[i]);}});

  if(type!=="all"){const typed=all.filter(r=>r.type===type);if(typed.length>3)all=typed;}
  if(exclude.trim()){const ex=exclude.trim().toLowerCase().split(/\s+/);all=all.filter(r=>!ex.some(w=>(r.title+r.desc).toLowerCase().includes(w)));}
  const seen=new Set<string>();all=all.filter(r=>{if(seen.has(r.url))return false;seen.add(r.url);return true;});
  if(sort==="time")all.sort((a,b)=>b.time.localeCompare(a.time));
  else if(sort==="size"){const ps=(s?:string)=>{if(!s)return 0;const n=parseFloat(s);return/TB/i.test(s)?n*1e12:/GB/i.test(s)?n*1e9:/MB/i.test(s)?n*1e6:n*1e3;};all.sort((a,b)=>ps(b.size)-ps(a.size));}
  else if(sort==="stars")all.sort((a,b)=>(b.stars??0)-(a.stars??0));
  if(type==="all"){const gh=all.filter(r=>r.source==="github").sort((a,b)=>(b.stars??0)-(a.stars??0));const rest=all.filter(r=>r.source!=="github");all=[...gh,...rest];}
  return{results:all,sources:active,error:all.length===0?"未找到相关资源，请换个关键词试试":undefined};
}

// ─── APP ──────────────────────────────────────────────────────────────────────
export default function DvSearch(){
  const [view,setView]=useState<PageView>("home");
  const [user,setUser]=useState<AppUser|null>(null);
  const [dbOk,setDbOk]=useState(false);
  const [q,setQ]=useState("");const [exact,setExact]=useState("");const [exclude,setExclude]=useState("");
  const [resType,setResType]=useState<ResType>("all");const [sort,setSort]=useState<SortMode>("relevance");
  const [pg,setPg]=useState(1);const [results,setResults]=useState<Result[]>([]);
  const [loading,setLoading]=useState(false);const [srchErr,setSrchErr]=useState("");
  const [sources,setSources]=useState<string[]>([]);const [elapsed,setElapsed]=useState(0);
  const [showAdv,setShowAdv]=useState(false);const [visIdx,setVisIdx]=useState(0);
  const [announcement,setAnnouncement]=useState("");
  const [lUser,setLUser]=useState("");const [lPass,setLPass]=useState("");const [showLP,setShowLP]=useState(false);
  const [rUser,setRUser]=useState("");const [rPass,setRPass]=useState("");const [rConf,setRConf]=useState("");const [showRP,setShowRP]=useState(false);
  const [authErr,setAuthErr]=useState("");const [authOk,setAuthOk]=useState("");const [authLoading,setAuthLoading]=useState(false);
  const [aTab,setATab]=useState<AdminTab>("dashboard");
  const [aUsers,setAUsers]=useState<DBUser[]>([]);const [aLogs,setALogs]=useState<any[]>([]);
  const [aStats,setAStats]=useState<any>({total:0,today:0,topQ:[]});
  const [aBL,setABL]=useState<{id:number;value:string;kind:string}[]>([]);
  const [aAnns,setAAnns]=useState<{id:number;content:string;active:number}[]>([]);
  const [newBLVal,setNewBLVal]=useState("");const [newBLKind,setNewBLKind]=useState("domain");
  const [newAnn,setNewAnn]=useState("");
  const [menuOpen,setMenuOpen]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);
  const [isMobile,setIsMobile]=useState(window.innerWidth<640);
  const [isTablet,setIsTablet]=useState(window.innerWidth<1024);

  useEffect(()=>{const h=()=>{setIsMobile(window.innerWidth<640);setIsTablet(window.innerWidth<1024);};window.addEventListener("resize",h);return()=>window.removeEventListener("resize",h);},[]);
  useEffect(()=>{
    if(!(window as any).initSqlJs){const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.min.js";s.onload=async()=>{await initDB();setDbOk(true);loadAnn();};s.onerror=()=>setDbOk(true);document.head.appendChild(s);}else{initDB().then(()=>{setDbOk(true);loadAnn();});}
    const sv=localStorage.getItem("dvs_session5");if(sv)try{setUser(JSON.parse(sv));}catch{}
  },[]);
  useEffect(()=>{const h=(e:MouseEvent)=>{if(menuRef.current&&!menuRef.current.contains(e.target as Node))setMenuOpen(false);};document.addEventListener("mousedown",h);return()=>document.removeEventListener("mousedown",h);},[]);
  useEffect(()=>{if(results.length>0){setVisIdx(0);let i=0;const iv=setInterval(()=>{i++;setVisIdx(i);if(i>=results.length)clearInterval(iv);},38);return()=>clearInterval(iv);}},[results]);

  function loadAnn(){const a=dbAnns().find(a=>a.active);if(a)setAnnouncement(a.content);}

  const doSearch=useCallback(async(query:string,page=1,type=resType,s=sort)=>{
    if(!query.trim())return;
    setLoading(true);setSrchErr("");setResults([]);setSources([]);setView("search");setPg(page);setVisIdx(0);
    const t0=Date.now();
    const{results:res,sources:src,error}=await multiSearch(query,exact,exclude,type,s,page);
    setElapsed((Date.now()-t0)/1000);setResults(res);setSources(src);setLoading(false);
    if(error)setSrchErr(error);
    if(user&&dbOk)dbLog(user.username,query,type,res.length,src.join(","));
  },[exact,exclude,resType,sort,user,dbOk]);

  const onKey=(e:React.KeyboardEvent)=>{if(e.key==="Enter"){setPg(1);doSearch(q,1);}};

  const login=async()=>{
    setAuthErr("");if(!lUser||!lPass){setAuthErr("请填写用户名和密码");return;}
    setAuthLoading(true);await new Promise(r=>setTimeout(r,700));
    const u=dbGetUser(lUser);
    if(!u){setAuthErr("用户不存在");setAuthLoading(false);return;}
    if(u.password!==lPass){setAuthErr("密码错误");setAuthLoading(false);return;}
    if(u.banned){setAuthErr("账号已被封禁");setAuthLoading(false);return;}
    const nu:AppUser={username:u.username,isAdmin:u.isAdmin===1,avatar:u.username[0].toUpperCase()};
    setUser(nu);localStorage.setItem("dvs_session5",JSON.stringify(nu));
    setAuthLoading(false);setAuthOk("登录成功");
    setTimeout(()=>{setView("home");setAuthOk("");setLUser("");setLPass("");},900);
  };

  const register=async()=>{
    setAuthErr("");if(!rUser||!rPass||!rConf){setAuthErr("请填写所有字段");return;}
    if(rPass!==rConf){setAuthErr("两次密码不一致");return;}
    if(rUser.length<3){setAuthErr("用户名至少3位");return;}
    if(rPass.length<6){setAuthErr("密码至少6位");return;}
    setAuthLoading(true);await new Promise(r=>setTimeout(r,700));
    const res=dbCreate(rUser,rPass);setAuthLoading(false);
    if(!res.ok){setAuthErr(res.err??"注册失败");return;}
    setAuthOk("注册成功！即将跳转…");
    setTimeout(()=>{setView("login");setAuthOk("");setRUser("");setRPass("");setRConf("");},1200);
  };

  const logout=()=>{setUser(null);localStorage.removeItem("dvs_session5");setView("home");setMenuOpen(false);};
  const openAdmin=()=>{if(!user?.isAdmin)return;refreshAdmin();setView("admin");setMenuOpen(false);};
  const refreshAdmin=()=>{setAUsers(dbAllUsers());setALogs(dbLogs());setAStats(dbStats());setABL(dbBL());setAAnns(dbAnns());};

  const visResults=useMemo(()=>results.filter(r=>!r.blocked),[results]);
  const blockedCnt=useMemo(()=>results.filter(r=>r.blocked).length,[results]);

  // ── CSS ───────────────────────────────────────────────────────────────────
  const css=`
    @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');
    *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
    html{-webkit-text-size-adjust:100%;}
    body{background:${C.bg};color:${C.text};font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','Noto Sans SC',sans-serif;-webkit-font-smoothing:antialiased;min-height:100dvh;}
    ::-webkit-scrollbar{width:4px;height:4px;}::-webkit-scrollbar-thumb{background:rgba(0,0,0,0.14);border-radius:99px;}
    input,button,textarea,select{font-family:inherit;}input:focus,textarea:focus,select:focus{outline:none;}
    button{cursor:pointer;-webkit-tap-highlight-color:transparent;}
    .dv-input{flex:1;background:transparent;border:none;color:${C.text};font-size:16px;caret-color:${C.text};padding:0 10px;}
    .dv-input::placeholder{color:${C.textTer};}
    .pill{display:inline-flex;align-items:center;gap:4px;padding:6px 13px;border-radius:99px;font-size:13px;border:1px solid ${C.border};background:${C.surface};color:${C.textSec};transition:all .15s;white-space:nowrap;-webkit-tap-highlight-color:transparent;}
    .pill:hover{border-color:${C.borderStrong};color:${C.text};}
    .pill.on{background:${C.text};color:#fff;border-color:${C.text};}
    .pill-sm{padding:4px 10px;font-size:12px;}
    .rcard{background:${C.surface};border:1px solid ${C.border};border-radius:14px;padding:16px;opacity:0;transform:translateY(6px);transition:opacity .25s ease,transform .25s cubic-bezier(.25,.8,.25,1),border-color .15s;}
    .rcard.vis{opacity:1;transform:none;}.rcard:hover{border-color:${C.borderStrong};}
    .type-bar{display:flex;gap:6px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding-bottom:2px;}
    .type-bar::-webkit-scrollbar{display:none;}
    .src-badge{display:inline-flex;align-items:center;gap:3px;font-size:10px;padding:2px 6px;border-radius:5px;border:1px solid ${C.border};color:${C.textSec};background:${C.bg};font-family:'DM Mono',monospace;white-space:nowrap;}
    .skel{background:linear-gradient(90deg,#EBEBEB 25%,#F5F5F5 50%,#EBEBEB 75%);background-size:1200px 100%;animation:shimmer 1.4s infinite;border-radius:6px;}
    @keyframes shimmer{0%{background-position:-600px 0}100%{background-position:600px 0}}
    .adm-table{width:100%;border-collapse:collapse;}
    .adm-table th,.adm-table td{padding:11px 14px;text-align:left;font-size:13px;border-bottom:1px solid ${C.border};}
    .adm-table th{font-size:11px;color:${C.textSec};font-weight:500;}
    @media(max-width:480px){.hide-xs{display:none!important;}}

    /* ── BEAUTIFUL AUTH ANIMATIONS ── */
    @keyframes cardSlide{from{opacity:0;transform:translateY(24px) scale(.97);}to{opacity:1;transform:none;}}
    .auth-card{animation:cardSlide .45s cubic-bezier(.34,1.2,.64,1) both;}

    /* Floating label field */
    .fl-wrap{position:relative;margin-bottom:18px;}
    .fl-input{width:100%;height:58px;padding:22px 48px 8px 16px;border:1.5px solid ${C.border};border-radius:14px;background:${C.surface};color:${C.text};font-size:15px;transition:border-color .2s,box-shadow .2s;-webkit-appearance:none;appearance:none;}
    .fl-input::placeholder{color:transparent;}
    .fl-label{position:absolute;left:16px;top:50%;transform:translateY(-50%);font-size:15px;color:${C.textTer};pointer-events:none;transition:top .2s cubic-bezier(.25,.46,.45,.94),font-size .2s,color .2s,transform .2s;transform-origin:left;}
    .fl-input:focus,.fl-input:not(:placeholder-shown){border-color:${C.borderStrong};}
    .fl-input:focus~.fl-label,.fl-input:not(:placeholder-shown)~.fl-label{top:12px;font-size:11px;color:${C.textSec};transform:none;}
    .fl-input:focus{box-shadow:0 0 0 4px rgba(0,0,0,0.05);}
    .fl-icon{position:absolute;right:14px;top:50%;transform:translateY(-50%);color:${C.textTer};display:flex;align-items:center;}

    /* Submit button */
    .auth-btn{width:100%;height:54px;border-radius:14px;border:none;background:${C.text};color:#fff;font-size:16px;font-weight:500;position:relative;overflow:hidden;transition:opacity .15s,transform .12s;cursor:pointer;}
    .auth-btn:active{transform:scale(.98);}
    .auth-btn-inner{display:flex;align-items:center;justify-content:center;gap:8px;}

    /* Ripple */
    @keyframes ripple{0%{transform:scale(0);opacity:.35;}100%{transform:scale(4);opacity:0;}}
    .ripple-el{position:absolute;border-radius:50%;background:rgba(255,255,255,.38);pointer-events:none;transform-origin:center;animation:ripple .65s ease-out forwards;}

    /* Spinner */
    @keyframes spin{to{transform:rotate(360deg);}}
    .btn-spin{width:19px;height:19px;border:2px solid rgba(255,255,255,.28);border-top-color:#fff;border-radius:50%;animation:spin .72s linear infinite;}

    /* Progress bar */
    @keyframes prog{0%{width:0%;opacity:1;}85%{width:88%;opacity:1;}100%{width:100%;opacity:0;}}
    .auth-prog{position:absolute;bottom:0;left:0;height:3px;border-radius:99px;background:rgba(255,255,255,.55);animation:prog .72s ease forwards;}

    /* Success checkmark */
    @keyframes circlePop{0%{transform:scale(0);opacity:0;}65%{transform:scale(1.12);}100%{transform:scale(1);opacity:1;}}
    @keyframes checkDraw{to{stroke-dashoffset:0;}}
    .ck-circle{animation:circlePop .42s cubic-bezier(.34,1.56,.64,1) both;}
    .ck-path{stroke-dasharray:50;stroke-dashoffset:50;animation:checkDraw .35s ease .22s forwards;}

    /* Shake on error */
    @keyframes shake{0%,100%{transform:translateX(0);}15%{transform:translateX(-7px);}30%{transform:translateX(7px);}45%{transform:translateX(-5px);}60%{transform:translateX(5px);}75%{transform:translateX(-3px);}90%{transform:translateX(3px);}}
    .err-shake{animation:shake .44s ease;}

    /* Password strength bar */
    @keyframes barGrow{from{width:0}to{width:var(--w)}}
    .str-bar{height:3px;border-radius:99px;background:${C.text};transition:width .4s cubic-bezier(.25,.8,.25,1);}

    /* Announcement */
    @keyframes slideDown{from{transform:translateY(-100%);opacity:0;}to{transform:none;opacity:1;}}
    .ann-bar{animation:slideDown .38s ease;}

    @keyframes pageIn{from{opacity:0;transform:translateY(10px);}to{opacity:1;transform:none;}}
    .page-in{animation:pageIn .4s ease both;}
  `;

  // ── NAVBAR ────────────────────────────────────────────────────────────────
  const Navbar=({compact=false}:{compact?:boolean})=>(
    <header style={{position:"sticky",top:0,zIndex:100,background:"rgba(245,245,247,0.88)",backdropFilter:"blur(20px) saturate(180%)",WebkitBackdropFilter:"blur(20px) saturate(180%)",borderBottom:`1px solid ${C.border}`}}>
      <div style={{maxWidth:1040,margin:"0 auto",padding:isMobile?"10px 14px":"10px 20px",display:"flex",alignItems:"center",gap:isMobile?10:14}}>
        <button onClick={()=>setView("home")} style={{background:"none",border:"none",display:"flex",alignItems:"center",gap:7,flexShrink:0}}>
          <div style={{width:30,height:30,borderRadius:8,background:C.text,display:"flex",alignItems:"center",justifyContent:"center"}}><Search size={14} strokeWidth={2.2} color="#fff"/></div>
          {!isMobile&&<span style={{fontSize:15,fontWeight:600,color:C.text,letterSpacing:"-0.2px"}}>DvSearch</span>}
        </button>
        {compact&&(
          <div style={{flex:1,display:"flex",alignItems:"center",background:C.surface,border:`1px solid ${C.border}`,borderRadius:10,padding:"0 12px",height:40,minWidth:0}}>
            <Search size={15} strokeWidth={1.8} color={C.textTer}/>
            <input className="dv-input" style={{fontSize:15}} value={q} onChange={e=>setQ(e.target.value)} onKeyDown={onKey} placeholder="搜索资源…"/>
            {q&&<button onClick={()=>setQ("")} style={{background:"none",border:"none",color:C.textTer,display:"flex",flexShrink:0}}><X size={14} strokeWidth={2}/></button>}
          </div>
        )}
        <div style={{flex:compact?0:1}}/>
        <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
          {user?(
            <div ref={menuRef} style={{position:"relative"}}>
              <button onClick={()=>setMenuOpen(!menuOpen)} style={{display:"flex",alignItems:"center",gap:6,background:C.surface,border:`1px solid ${C.border}`,borderRadius:99,padding:"5px 10px 5px 5px"}}>
                <div style={{width:26,height:26,borderRadius:"50%",background:C.text,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:600,flexShrink:0}}>{user.avatar}</div>
                {!isMobile&&<span style={{fontSize:13,color:C.text,maxWidth:80,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{user.username}</span>}
                <ChevronDown size={11} strokeWidth={2} color={C.textSec}/>
              </button>
              {menuOpen&&(
                <div style={{position:"absolute",top:"calc(100% + 6px)",right:0,background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:6,minWidth:160,boxShadow:"0 8px 32px rgba(0,0,0,0.10)",zIndex:200}}>
                  {user.isAdmin&&<MBtn icon={<Settings size={14} strokeWidth={1.8} color={C.textSec}/>} label="官方后台" onClick={openAdmin}/>}
                  <MBtn icon={<LogOut size={14} strokeWidth={1.8} color={C.textSec}/>} label="退出登录" onClick={logout}/>
                </div>
              )}
            </div>
          ):(
            <>
              <button onClick={()=>{setView("login");setAuthErr("");}} className="pill"><User size={13} strokeWidth={1.8}/>{!isMobile&&"登录"}</button>
              <button onClick={()=>{setView("register");setAuthErr("");}} style={{display:"flex",alignItems:"center",gap:5,padding:"6px 14px",borderRadius:99,fontSize:13,background:C.text,color:"#fff",border:"none",whiteSpace:"nowrap"}}>注册</button>
            </>
          )}
        </div>
      </div>
    </header>
  );
  const MBtn=({icon,label,onClick}:{icon:React.ReactNode;label:string;onClick:()=>void})=>(
    <button onClick={onClick} style={{width:"100%",padding:"9px 12px",border:"none",background:"none",color:C.text,fontSize:14,display:"flex",alignItems:"center",gap:8,borderRadius:8,textAlign:"left"}}
      onMouseEnter={e=>(e.currentTarget.style.background=C.bg)} onMouseLeave={e=>(e.currentTarget.style.background="none")}>
      {icon}{label}
    </button>
  );

  // ── AUTH BUTTON ───────────────────────────────────────────────────────────
  const AuthBtn=({label,onClick,ld,ok}:{label:string;onClick:()=>void;ld:boolean;ok:boolean})=>{
    const ref=useRef<HTMLButtonElement>(null);
    const ripple=(e:React.MouseEvent)=>{
      const btn=ref.current;if(!btn)return;
      const rect=btn.getBoundingClientRect();
      const size=Math.max(rect.width,rect.height)*2;
      const el=document.createElement("span");el.className="ripple-el";
      Object.assign(el.style,{width:`${size}px`,height:`${size}px`,left:`${e.clientX-rect.left-size/2}px`,top:`${e.clientY-rect.top-size/2}px`});
      btn.appendChild(el);setTimeout(()=>el.remove(),700);
    };
    return(
      <button ref={ref} className="auth-btn" onClick={e=>{ripple(e);onClick();}}>
        <div className="auth-btn-inner">
          {ld?<div className="btn-spin"/>:ok?(
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="2" className="ck-circle"/>
              <path d="M7 12.5l3.5 3.5 6-7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="ck-path"/>
            </svg>
          ):label}
        </div>
        {ld&&<div className="auth-prog"/>}
      </button>
    );
  };

  // ── FLOATING LABEL FIELD ──────────────────────────────────────────────────
  const Field=({lbl,val,onChange,type="text",icon}:{lbl:string;val:string;onChange:(v:string)=>void;type?:string;icon?:React.ReactNode})=>(
    <div className="fl-wrap">
      <input className="fl-input" type={type} value={val} placeholder=" " onChange={e=>onChange(e.target.value)}/>
      <label className="fl-label">{lbl}</label>
      {icon&&<div className="fl-icon">{icon}</div>}
    </div>
  );

  // ── AUTH SHELL ────────────────────────────────────────────────────────────
  const AuthShell=({title,sub,children}:{title:string;sub:string;children:React.ReactNode})=>(
    <div style={{minHeight:"100dvh",background:C.bg}}>
      <style>{css}</style><Navbar/>
      <div style={{maxWidth:420,margin:"0 auto",padding:isMobile?"24px 16px":"52px 20px"}}>
        <div className="auth-card" style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:20,padding:isMobile?"24px 20px":"36px 32px",boxShadow:"0 8px 40px rgba(0,0,0,0.07)"}}>
          <button onClick={()=>setView("home")} style={{background:"none",border:"none",color:C.textSec,display:"flex",alignItems:"center",gap:4,fontSize:13,marginBottom:24}}><ArrowLeft size={14} strokeWidth={1.8}/>返回首页</button>
          <h2 style={{fontSize:24,fontWeight:700,color:C.text,marginBottom:5,letterSpacing:"-0.4px"}}>{title}</h2>
          <p style={{fontSize:14,color:C.textSec,marginBottom:28}}>{sub}</p>
          {authErr&&<div className="err-shake" style={{background:"#FAFAFA",border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 14px",marginBottom:20,display:"flex",gap:8,alignItems:"center"}}><AlertTriangle size={14} strokeWidth={1.8} color={C.textSec}/><span style={{fontSize:13,color:C.textSec}}>{authErr}</span></div>}
          {authOk&&<div style={{background:"#FAFAFA",border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 14px",marginBottom:20,display:"flex",gap:8,alignItems:"center"}}><CheckCircle2 size={14} strokeWidth={1.8} color={C.textSec}/><span style={{fontSize:13,color:C.text,fontWeight:500}}>{authOk}</span></div>}
          {children}
        </div>
      </div>
    </div>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // HOME
  // ══════════════════════════════════════════════════════════════════════════
  if(view==="home") return(
    <div style={{minHeight:"100dvh",background:C.bg}}>
      <style>{css}</style>
      {announcement&&(
        <div className="ann-bar" style={{background:C.text,color:"#fff",padding:"8px 16px",textAlign:"center",fontSize:13,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
          <Radio size={12} strokeWidth={2}/><span>{announcement}</span>
          <button onClick={()=>setAnnouncement("")} style={{background:"none",border:"none",color:"rgba(255,255,255,0.6)",display:"flex",marginLeft:4}}><X size={14} strokeWidth={2}/></button>
        </div>
      )}
      <Navbar/>
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:`calc(100dvh - ${announcement?99:57}px)`,padding:isMobile?"32px 16px 48px":"52px 24px 64px"}}>
        <div className="page-in" style={{textAlign:"center",marginBottom:isMobile?32:44}}>
          <div style={{width:isMobile?64:76,height:isMobile?64:76,borderRadius:isMobile?18:22,background:C.text,display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 18px",boxShadow:"0 6px 28px rgba(0,0,0,0.16)"}}><Search size={isMobile?28:34} strokeWidth={1.8} color="#fff"/></div>
          <h1 style={{fontSize:isMobile?34:44,fontWeight:700,letterSpacing:"-1.2px",color:C.text,marginBottom:8}}>DvSearch</h1>
          <p style={{fontSize:14,color:C.textSec}}>全网资源聚合 · 磁力 · 网盘 · GitHub · 电子书 · 动漫 · 无广告</p>
        </div>
        <div className="page-in" style={{width:"100%",maxWidth:isMobile?"100%":640,animationDelay:".08s"}}>
          <div style={{display:"flex",alignItems:"center",background:C.surface,border:`1px solid ${C.border}`,borderRadius:isMobile?14:16,padding:isMobile?"0 14px":"0 18px",height:isMobile?54:62,boxShadow:"0 2px 16px rgba(0,0,0,0.07)"}}>
            <Search size={19} strokeWidth={1.8} color={C.textSec} style={{flexShrink:0}}/>
            <input className="dv-input" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={onKey}
              placeholder={isMobile?"搜索磁力、网盘、GitHub…":"搜索磁力链接、网盘、GitHub、电子书、动漫资源…"}
              autoComplete="off" autoCorrect="off" spellCheck={false} style={{fontSize:16}} autoFocus={!isMobile}/>
            {q&&<button onClick={()=>setQ("")} style={{background:"none",border:"none",color:C.textTer,display:"flex",marginRight:8}}><X size={16} strokeWidth={2}/></button>}
            <button onClick={()=>doSearch(q)} style={{background:C.text,color:"#fff",border:"none",borderRadius:isMobile?10:12,padding:isMobile?"0 14px":"0 22px",height:isMobile?40:44,fontSize:14,fontWeight:500,flexShrink:0}}>搜索</button>
          </div>
          <button onClick={()=>setShowAdv(!showAdv)} style={{display:"flex",alignItems:"center",gap:4,background:"none",border:"none",color:C.textSec,fontSize:12,marginTop:10,marginLeft:2,padding:"4px 0"}}>
            <Filter size={11} strokeWidth={1.8}/>高级搜索<ChevronDown size={11} strokeWidth={2} style={{transform:showAdv?"rotate(180deg)":"none",transition:"transform .2s"}}/>
          </button>
          {showAdv&&(
            <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:14,marginTop:8,display:"flex",flexDirection:"column",gap:10}}>
              <div><label style={{fontSize:11,color:C.textSec,display:"block",marginBottom:4}}>精准词</label><input style={{width:"100%",height:40,padding:"0 12px",border:`1px solid ${C.border}`,borderRadius:9,background:C.surface,fontSize:14,color:C.text}} value={exact} onChange={e=>setExact(e.target.value)} placeholder="完整短语精确匹配"/></div>
              <div><label style={{fontSize:11,color:C.textSec,display:"block",marginBottom:4}}>排除词（空格分隔）</label><input style={{width:"100%",height:40,padding:"0 12px",border:`1px solid ${C.border}`,borderRadius:9,background:C.surface,fontSize:14,color:C.text}} value={exclude} onChange={e=>setExclude(e.target.value)} placeholder="广告 低清 破解版"/></div>
            </div>
          )}
        </div>
        <div className="type-bar page-in" style={{marginTop:isMobile?16:22,maxWidth:isMobile?"100%":640,width:"100%",justifyContent:isMobile?"flex-start":"center",animationDelay:".16s"}}>
          {(Object.keys(TM) as ResType[]).map(t=>{const{label,Ic}=TM[t];return(<button key={t} className={`pill${resType===t?" on":""}`} style={{padding:"5px 13px",fontSize:12}} onClick={()=>setResType(t)}><Ic sz={12} cl={resType===t?"#fff":C.textSec}/>{label}</button>);})}</div>
        <div className="page-in" style={{display:"flex",gap:6,marginTop:16,flexWrap:"wrap",justifyContent:"center",animationDelay:".22s"}}>
          {Object.values(SOURCE_DEFS).map(s=><span key={s.name} className="src-badge">{s.name}</span>)}</div>
        <div className="page-in" style={{display:"flex",gap:isMobile?14:22,marginTop:12,flexWrap:"wrap",justifyContent:"center",animationDelay:".28s"}}>
          {[{I:Lock,l:"不追踪"},{I:ShieldCheck,l:"恶意拦截"},{I:Eye,l:"不收集"},{I:Zap,l:"七源聚合"}].map(({I,l})=>(
            <div key={l} style={{display:"flex",alignItems:"center",gap:4,color:C.textTer,fontSize:11}}><I size={11} strokeWidth={1.8}/>{l}</div>
          ))}
        </div>
      </div>
    </div>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // RESULTS
  // ══════════════════════════════════════════════════════════════════════════
  if(view==="search") return(
    <div style={{minHeight:"100dvh",background:C.bg}}>
      <style>{css}</style><Navbar compact/>
      <div style={{background:"rgba(245,245,247,0.9)",backdropFilter:"blur(12px)",borderBottom:`1px solid ${C.border}`,padding:isMobile?"8px 14px":"8px 20px"}}>
        <div style={{maxWidth:1040,margin:"0 auto"}}>
          <div className="type-bar">
            {(Object.keys(TM) as ResType[]).map(t=>{const{label,Ic}=TM[t];return(<button key={t} className={`pill pill-sm${resType===t?" on":""}`} onClick={()=>{setResType(t);doSearch(q,1,t,sort);}}><Ic sz={11} cl={resType===t?"#fff":C.textSec}/>{label}</button>);})}<div style={{width:1,background:C.border,flexShrink:0,margin:"2px 4px"}}/>
            {([["relevance","相关",Star],["time","时间",Clock],["size","大小",Filter],["stars","Star",Star]] as [SortMode,string,any][]).map(([sv,sl,SI])=>(
              <button key={sv} className={`pill pill-sm${sort===sv?" on":""}`} onClick={()=>{setSort(sv);doSearch(q,pg,resType,sv);}}><SI size={11} strokeWidth={1.8} color={sort===sv?"#fff":C.textSec}/>{sl}</button>
            ))}
          </div>
        </div>
      </div>
      <div style={{maxWidth:1040,margin:"0 auto",padding:isMobile?"16px 14px":"20px 20px",display:"flex",gap:24,alignItems:"flex-start"}}>
        <main style={{flex:1,minWidth:0}}>
          {!loading&&results.length>0&&(
            <div style={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:6,marginBottom:14,fontSize:12,color:C.textSec}}>
              <span>找到 <span style={{color:C.text,fontWeight:500}}>{visResults.length}</span> 条（{elapsed.toFixed(2)}s）</span>
              {blockedCnt>0&&<span style={{display:"flex",alignItems:"center",gap:3}}><ShieldCheck size={11} strokeWidth={1.8}/>已屏蔽 {blockedCnt} 条</span>}
              <div style={{marginLeft:"auto",display:"flex",gap:4,flexWrap:"wrap"}}>{sources.map(s=><span key={s} className="src-badge">{s}</span>)}</div>
            </div>
          )}
          {loading&&Array.from({length:6}).map((_,i)=>(
            <div key={i} style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:14,padding:16,marginBottom:8}}>
              <div className="skel" style={{height:10,width:"30%",marginBottom:10}}/><div className="skel" style={{height:16,width:"65%",marginBottom:8}}/><div className="skel" style={{height:12,width:"88%",marginBottom:5}}/><div className="skel" style={{height:12,width:"70%"}}/>
            </div>
          ))}
          {!loading&&srchErr&&(
            <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:14,padding:"40px 20px",textAlign:"center"}}>
              <Search size={28} strokeWidth={1.4} color={C.textTer} style={{marginBottom:10}}/>
              <p style={{fontSize:14,color:C.textSec,marginBottom:6}}>{srchErr}</p>
              <p style={{fontSize:12,color:C.textTer,marginBottom:16}}>搜索源依赖外部 API，网络不稳定时请重试</p>
              <button onClick={()=>doSearch(q,pg)} style={{display:"inline-flex",alignItems:"center",gap:5,background:"none",border:`1px solid ${C.border}`,borderRadius:8,padding:"7px 16px",fontSize:13,color:C.textSec}}><RefreshCw size={12} strokeWidth={1.8}/>重试</button>
            </div>
          )}
          {!loading&&visResults.map((r,i)=><ResCard key={r.id} r={r} idx={i} visible={i<visIdx} isMobile={isMobile}/>)}
          {!loading&&visResults.length>0&&(
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginTop:24,paddingBottom:"calc(16px + env(safe-area-inset-bottom,0px))"}}>
              <button className="pill" style={{padding:"6px 10px"}} onClick={()=>{const p=Math.max(1,pg-1);setPg(p);doSearch(q,p);}}><ChevronLeft size={14} strokeWidth={1.8}/></button>
              {Array.from({length:isMobile?3:5}).map((_,i)=>{const base=pg<=2?1:pg-Math.floor((isMobile?3:5)/2);const p2=base+i;return(<button key={i} className={`pill${pg===p2?" on":""}`} style={{padding:"6px 12px",minWidth:36}} onClick={()=>{setPg(p2);doSearch(q,p2);}}>{p2}</button>);})}
              <button className="pill" style={{padding:"6px 10px"}} onClick={()=>{const p=pg+1;setPg(p);doSearch(q,p);}}><ChevronRight size={14} strokeWidth={1.8}/></button>
            </div>
          )}
        </main>
        {!isTablet&&(
          <aside style={{width:200,flexShrink:0,display:"flex",flexDirection:"column",gap:10}}>
            <SCard title="七大搜索源" icon={<Layers size={13} strokeWidth={1.8} color={C.textSec}/>}>
              {Object.values(SOURCE_DEFS).map(s=>(
                <div key={s.name} style={{marginBottom:7}}><div style={{fontSize:12,fontWeight:500,color:C.text}}>{s.name}</div><div style={{fontSize:11,color:C.textSec,lineHeight:1.4}}>{s.desc}</div></div>
              ))}
            </SCard>
            <SCard title="安全机制" icon={<Shield size={13} strokeWidth={1.8} color={C.textSec}/>}>
              {["动态黑名单过滤","诈骗/木马拦截","外链二步确认","不追踪行为"].map(s=>(
                <div key={s} style={{display:"flex",gap:5,marginBottom:5,alignItems:"flex-start"}}><CheckCircle2 size={11} strokeWidth={1.8} color={C.textSec} style={{flexShrink:0,marginTop:2}}/><span style={{fontSize:11,color:C.textSec,lineHeight:1.5}}>{s}</span></div>
              ))}
            </SCard>
            <SCard title="语法提示" icon={<BookOpen size={13} strokeWidth={1.8} color={C.textSec}/>}>
              {[{c:'"词组"',d:"精准"},{c:"-排除",d:"过滤"},{c:"类型栏",d:"筛选"}].map(({c,d})=>(
                <div key={c} style={{marginBottom:6,display:"flex",gap:5,alignItems:"baseline"}}><code style={{fontFamily:"'DM Mono',monospace",fontSize:11,color:C.text,background:C.bg,padding:"1px 5px",borderRadius:4}}>{c}</code><span style={{fontSize:11,color:C.textSec}}>{d}</span></div>
              ))}
            </SCard>
          </aside>
        )}
      </div>
    </div>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // LOGIN
  // ══════════════════════════════════════════════════════════════════════════
  if(view==="login") return(
    <AuthShell title="欢迎回来" sub="登录你的 DvSearch 账号">
      <Field lbl="用户名" val={lUser} onChange={setLUser} icon={<User size={16} strokeWidth={1.8}/>}/>
      <Field lbl="密码" val={lPass} onChange={setLPass} type={showLP?"text":"password"}
        icon={<button onClick={()=>setShowLP(!showLP)} style={{background:"none",border:"none",color:C.textTer,display:"flex",padding:0,cursor:"pointer"}}>{showLP?<EyeOff size={16} strokeWidth={1.8}/>:<Eye size={16} strokeWidth={1.8}/>}</button>}/>
      <div style={{marginTop:4}}><AuthBtn label="登录" onClick={login} ld={authLoading} ok={!!authOk}/></div>
      <p style={{textAlign:"center",fontSize:13,color:C.textSec,marginTop:20}}>
        没有账号？ <button onClick={()=>{setView("register");setAuthErr("");setAuthOk("");}} style={{background:"none",border:"none",color:C.text,fontWeight:500}}>注册</button>
      </p>
    </AuthShell>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // REGISTER
  // ══════════════════════════════════════════════════════════════════════════
  if(view==="register") return(
    <AuthShell title="创建账号" sub="加入 DvSearch 社区">
      <Field lbl="用户名（至少3位）" val={rUser} onChange={setRUser} icon={<User size={16} strokeWidth={1.8}/>}/>
      <Field lbl="密码（至少6位）" val={rPass} onChange={setRPass} type={showRP?"text":"password"}
        icon={<button onClick={()=>setShowRP(!showRP)} style={{background:"none",border:"none",color:C.textTer,display:"flex",padding:0,cursor:"pointer"}}>{showRP?<EyeOff size={16} strokeWidth={1.8}/>:<Eye size={16} strokeWidth={1.8}/>}</button>}/>
      <Field lbl="确认密码" val={rConf} onChange={setRConf} type="password"/>
      {rPass.length>0&&(
        <div style={{marginTop:-10,marginBottom:16}}>
          <div style={{display:"flex",gap:3,marginBottom:4}}>
            {[1,2,3,4].map(i=>{const str=rPass.length>=10?4:rPass.length>=8?3:rPass.length>=6?2:1;return(<div key={i} style={{flex:1,height:3,borderRadius:99,background:i<=str?C.text:"#EBEBEB",transition:"background .3s"}}/>);})}
          </div>
          <span style={{fontSize:11,color:C.textSec}}>{rPass.length<6?"太短":rPass.length<8?"弱":rPass.length<10?"中":"强"}</span>
        </div>
      )}
      <div style={{marginTop:4}}><AuthBtn label="创建账号" onClick={register} ld={authLoading} ok={!!authOk}/></div>
      <p style={{textAlign:"center",fontSize:13,color:C.textSec,marginTop:20}}>
        已有账号？ <button onClick={()=>{setView("login");setAuthErr("");setAuthOk("");}} style={{background:"none",border:"none",color:C.text,fontWeight:500}}>登录</button>
      </p>
    </AuthShell>
  );

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN
  // ══════════════════════════════════════════════════════════════════════════
  if(view==="admin"&&user?.isAdmin) return(
    <div style={{minHeight:"100dvh",background:C.bg}}>
      <style>{css}</style><Navbar/>
      <div style={{maxWidth:1040,margin:"0 auto",padding:isMobile?"14px 14px":"24px 20px",display:"flex",gap:24,alignItems:"flex-start"}}>
        {!isMobile&&(
          <nav style={{width:190,flexShrink:0,background:C.surface,border:`1px solid ${C.border}`,borderRadius:14,padding:"10px 8px",position:"sticky",top:76}}>
            {([["dashboard","仪表盘",BarChart2],["users","用户管理",Users],["logs","搜索日志",Activity],["blacklist","黑名单",Ban],["sources","搜索源管理",Server],["announcements","公告管理",Radio]] as [AdminTab,string,any][]).map(([k,l,I])=>(
              <button key={k} onClick={()=>setATab(k)} style={{width:"100%",display:"flex",alignItems:"center",gap:8,padding:"9px 12px",border:"none",borderRadius:9,background:aTab===k?C.bg:"none",color:aTab===k?C.text:C.textSec,fontSize:13,fontWeight:aTab===k?500:400,transition:"all .15s",marginBottom:2}}>
                <I size={14} strokeWidth={1.8}/>{l}
              </button>
            ))}
          </nav>
        )}
        <main style={{flex:1,minWidth:0}}>
          {isMobile&&(
            <div className="type-bar" style={{marginBottom:16}}>
              {([["dashboard","仪表盘"],["users","用户"],["logs","日志"],["blacklist","黑名单"],["sources","来源"],["announcements","公告"]] as [AdminTab,string][]).map(([k,l])=>(<button key={k} className={`pill pill-sm${aTab===k?" on":""}`} onClick={()=>setATab(k)}>{l}</button>))}
            </div>
          )}
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <button onClick={()=>setView("home")} style={{background:"none",border:"none",color:C.textSec,display:"flex"}}><ArrowLeft size={16} strokeWidth={1.8}/></button>
              <h2 style={{fontSize:18,fontWeight:600,color:C.text}}>{{dashboard:"仪表盘",users:"用户管理",logs:"搜索日志",blacklist:"黑名单管理",sources:"搜索源管理",announcements:"公告管理"}[aTab]}</h2>
            </div>
            <button onClick={refreshAdmin} style={{display:"flex",alignItems:"center",gap:4,background:"none",border:`1px solid ${C.border}`,borderRadius:8,padding:"6px 12px",fontSize:12,color:C.textSec}}><RefreshCw size={12} strokeWidth={1.8}/>刷新</button>
          </div>

          {aTab==="dashboard"&&(
            <div>
              <div style={{display:"grid",gridTemplateColumns:isMobile?"1fr 1fr":"repeat(4,1fr)",gap:10,marginBottom:20}}>
                {[{I:Users,l:"总用户",v:aUsers.length},{I:Activity,l:"总搜索",v:aStats.total},{I:TrendingUp,l:"今日搜索",v:aStats.today},{I:Ban,l:"黑名单",v:aBL.length}].map(({I,l,v})=>(
                  <div key={l} style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:"16px 18px"}}>
                    <div style={{color:C.textSec,marginBottom:8}}><I size={18} strokeWidth={1.7}/></div>
                    <div style={{fontSize:26,fontWeight:700,color:C.text,lineHeight:1}}>{v}</div>
                    <div style={{fontSize:12,color:C.textSec,marginTop:4}}>{l}</div>
                  </div>
                ))}
              </div>
              {aStats.topQ.length>0&&(
                <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:16,marginBottom:14}}>
                  <p style={{fontSize:13,fontWeight:500,color:C.text,marginBottom:12}}>热门搜索词</p>
                  {aStats.topQ.map(({q:qw,n}:{q:string;n:number},i:number)=>(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                      <span style={{fontSize:11,color:C.textTer,width:16,textAlign:"right"}}>{i+1}</span>
                      <div style={{flex:1,background:C.bg,borderRadius:4,overflow:"hidden",height:5}}><div style={{height:"100%",background:C.text,width:`${(n/Math.max(1,aStats.topQ[0].n))*100}%`,borderRadius:4,transition:"width .5s"}}/></div>
                      <span style={{fontSize:13,color:C.text,minWidth:60,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{qw}</span>
                      <span style={{fontSize:11,color:C.textSec,minWidth:20,textAlign:"right"}}>{n}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:16}}>
                <p style={{fontSize:13,fontWeight:500,color:C.text,marginBottom:12}}>最近注册</p>
                {aUsers.slice(0,5).map(u=>(
                  <div key={u.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
                    <div style={{width:28,height:28,borderRadius:"50%",background:C.bg,border:`1px solid ${C.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:600,color:C.text}}>{u.username[0].toUpperCase()}</div>
                    <div style={{flex:1}}><div style={{fontSize:13,color:C.text,fontWeight:u.isAdmin?500:400}}>{u.username}</div><div style={{fontSize:11,color:C.textSec}}>{u.createdAt?.slice(0,10)}</div></div>
                    {u.isAdmin?<span style={{fontSize:11,padding:"1px 6px",borderRadius:99,background:C.text,color:"#fff"}}>管理员</span>:null}
                    {u.banned?<span style={{fontSize:11,padding:"1px 6px",borderRadius:99,background:C.bg,border:`1px solid ${C.border}`,color:C.textSec}}>已封禁</span>:null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {aTab==="users"&&(
            <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,overflow:"hidden",overflowX:"auto"}}>
              <table className="adm-table">
                <thead><tr><th>用户名</th><th className="hide-xs">权限</th><th className="hide-xs">状态</th><th className="hide-xs">注册</th><th>操作</th></tr></thead>
                <tbody>
                  {aUsers.map((u,i)=>(
                    <tr key={u.id} style={{borderBottom:i<aUsers.length-1?`1px solid ${C.border}`:"none"}}>
                      <td><div style={{display:"flex",alignItems:"center",gap:8}}>
                        <div style={{width:26,height:26,borderRadius:"50%",background:C.bg,border:`1px solid ${C.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:600,color:C.text,flexShrink:0}}>{u.username[0].toUpperCase()}</div>
                        <span style={{fontWeight:u.isAdmin?500:400}}>{u.username}</span>
                      </div></td>
                      <td className="hide-xs"><button onClick={()=>{dbSetAdmin(u.username,u.isAdmin===0);setAUsers(dbAllUsers());}} style={{fontSize:11,padding:"2px 8px",borderRadius:99,background:u.isAdmin?C.text:C.bg,color:u.isAdmin?"#fff":C.textSec,border:`1px solid ${u.isAdmin?C.text:C.border}`}}>{u.isAdmin?"管理员":"用户"}</button></td>
                      <td className="hide-xs"><span style={{fontSize:11,padding:"2px 8px",borderRadius:99,background:C.bg,color:u.banned?C.text:C.textSec,border:`1px solid ${C.border}`}}>{u.banned?"封禁":"正常"}</span></td>
                      <td className="hide-xs" style={{fontSize:12,color:C.textSec}}>{u.createdAt?.slice(0,10)}</td>
                      <td>{u.username!==ADMIN_USER&&(<div style={{display:"flex",gap:5}}><button onClick={()=>{dbBanUser(u.username,u.banned===0);setAUsers(dbAllUsers());}} style={{fontSize:11,padding:"3px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"none",color:C.textSec}}>{u.banned?"解封":"封禁"}</button><button onClick={()=>{dbDelUser(u.username);setAUsers(dbAllUsers());}} style={{fontSize:11,padding:"3px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"none",color:C.textSec}}>删除</button></div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {aTab==="logs"&&(
            <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,overflow:"hidden",overflowX:"auto"}}>
              {aLogs.length===0?<div style={{padding:"40px",textAlign:"center",color:C.textTer,fontSize:14}}>暂无日志</div>:(
                <table className="adm-table">
                  <thead><tr><th>用户</th><th>搜索词</th><th className="hide-xs">类型</th><th className="hide-xs">结果</th><th className="hide-xs">来源</th><th>时间</th></tr></thead>
                  <tbody>
                    {aLogs.map((l,i)=>(
                      <tr key={i} style={{borderBottom:i<aLogs.length-1?`1px solid ${C.border}`:"none"}}>
                        <td style={{fontSize:12}}>{l.username||"游客"}</td>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:12,maxWidth:160,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{l.query}</td>
                        <td className="hide-xs" style={{fontSize:12,color:C.textSec}}>{l.type}</td>
                        <td className="hide-xs" style={{fontSize:12,color:C.textSec}}>{l.count}</td>
                        <td className="hide-xs" style={{fontSize:11,color:C.textSec,maxWidth:120,overflow:"hidden",textOverflow:"ellipsis"}}>{l.sources}</td>
                        <td style={{fontSize:11,color:C.textSec,whiteSpace:"nowrap"}}>{l.createdAt?.slice(0,16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {aTab==="blacklist"&&(
            <div>
              <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:16,marginBottom:14}}>
                <p style={{fontSize:13,fontWeight:500,color:C.text,marginBottom:12}}>添加规则</p>
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <input style={{flex:1,height:40,padding:"0 12px",border:`1px solid ${C.border}`,borderRadius:9,background:C.surface,fontSize:14,color:C.text,minWidth:140}} value={newBLVal} onChange={e=>setNewBLVal(e.target.value)} placeholder="域名或关键词"/>
                  <select value={newBLKind} onChange={e=>setNewBLKind(e.target.value)} style={{height:40,padding:"0 12px",border:`1px solid ${C.border}`,borderRadius:9,background:C.surface,fontSize:14,color:C.text}}>
                    <option value="domain">域名</option><option value="keyword">关键词</option>
                  </select>
                  <button onClick={()=>{if(!newBLVal.trim())return;dbAddBL(newBLVal.trim(),newBLKind);setNewBLVal("");setABL(dbBL());}} style={{height:40,padding:"0 16px",background:C.text,color:"#fff",border:"none",borderRadius:9,fontSize:13,fontWeight:500,flexShrink:0}}>添加</button>
                </div>
              </div>
              <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,overflow:"hidden"}}>
                {aBL.length===0?<div style={{padding:"30px",textAlign:"center",color:C.textTer,fontSize:14}}>黑名单为空</div>:(
                  <table className="adm-table">
                    <thead><tr><th>#</th><th>内容</th><th>类型</th><th>删除</th></tr></thead>
                    <tbody>{aBL.map((b,i)=>(
                      <tr key={b.id} style={{borderBottom:i<aBL.length-1?`1px solid ${C.border}`:"none"}}>
                        <td style={{color:C.textTer,fontSize:11}}>{b.id}</td>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:12}}>{b.value}</td>
                        <td><span style={{fontSize:11,padding:"1px 7px",borderRadius:99,background:C.bg,border:`1px solid ${C.border}`,color:C.textSec}}>{b.kind==="domain"?"域名":"关键词"}</span></td>
                        <td><button onClick={()=>{dbDelBL(b.id);setABL(dbBL());}} style={{fontSize:11,padding:"3px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"none",color:C.textSec}}>删除</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {aTab==="sources"&&(
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {Object.entries(SOURCE_DEFS).map(([k,s])=>(
                <div key={k} style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",display:"flex",alignItems:"center",gap:12}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:14,fontWeight:500,color:C.text,marginBottom:3}}>{s.name}</div>
                    <div style={{fontSize:12,color:C.textSec,marginBottom:6}}>{s.desc}</div>
                    <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{s.types.map(t=><span key={t} className="src-badge">{TM[t].label}</span>)}</div>
                  </div>
                  <div style={{flexShrink:0,display:"flex",alignItems:"center",gap:8}}>
                    <span style={{fontSize:12,color:s.enabled?C.text:C.textSec}}>{s.enabled?"启用":"停用"}</span>
                    <div style={{width:40,height:24,borderRadius:99,background:s.enabled?C.text:C.border,display:"flex",alignItems:"center",padding:"2px",cursor:"pointer",transition:"background .2s",justifyContent:s.enabled?"flex-end":"flex-start"}}
                      onClick={()=>{SOURCE_DEFS[k as SrcId].enabled=!s.enabled;refreshAdmin();}}>
                      <div style={{width:20,height:20,borderRadius:"50%",background:"#fff",boxShadow:"0 1px 4px rgba(0,0,0,0.2)",transition:"all .2s"}}/>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {aTab==="announcements"&&(
            <div>
              <div style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:16,marginBottom:14}}>
                <p style={{fontSize:13,fontWeight:500,color:C.text,marginBottom:12}}>发布公告</p>
                <textarea value={newAnn} onChange={e=>setNewAnn(e.target.value)} placeholder="公告内容，显示在首页顶部" style={{width:"100%",padding:"10px 12px",border:`1px solid ${C.border}`,borderRadius:9,fontSize:14,color:C.text,background:C.surface,resize:"vertical",minHeight:80,marginBottom:10}}/>
                <button onClick={()=>{if(!newAnn.trim())return;dbAddAnn(newAnn.trim());setNewAnn("");setAAnns(dbAnns());loadAnn();}} style={{background:C.text,color:"#fff",border:"none",borderRadius:9,padding:"8px 20px",fontSize:13,fontWeight:500}}>发布</button>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {aAnns.length===0?<div style={{textAlign:"center",padding:"30px",color:C.textTer,fontSize:14}}>暂无公告</div>:aAnns.map(a=>(
                  <div key={a.id} style={{background:C.surface,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 16px",display:"flex",alignItems:"flex-start",gap:10}}>
                    <div style={{flex:1}}><p style={{fontSize:14,color:C.text,marginBottom:6}}>{a.content}</p><span style={{fontSize:11,padding:"1px 7px",borderRadius:99,background:a.active?C.text:C.bg,color:a.active?"#fff":C.textSec,border:`1px solid ${a.active?C.text:C.border}`}}>{a.active?"显示中":"已停用"}</span></div>
                    <div style={{display:"flex",gap:6,flexShrink:0}}>
                      <button onClick={()=>{dbToggleAnn(a.id,a.active===0);setAAnns(dbAnns());loadAnn();}} style={{fontSize:11,padding:"3px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"none",color:C.textSec}}>{a.active?"停用":"启用"}</button>
                      <button onClick={()=>{dbDelAnn(a.id);setAAnns(dbAnns());loadAnn();}} style={{fontSize:11,padding:"3px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"none",color:C.textSec}}>删除</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
  return null;
}

function ResCard({r,idx,visible,isMobile}:{r:Result;idx:number;visible:boolean;isMobile:boolean}){
  const[copied,setCopied]=useState(false);const[confirm,setConfirm]=useState(false);
  const timer=useRef<ReturnType<typeof setTimeout>>();
  const{Ic}=TM[r.type]??TM.doc;
  const copy=()=>{navigator.clipboard.writeText(r.url).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),1800);});};
  const visit=()=>{if(!confirm){setConfirm(true);timer.current=setTimeout(()=>setConfirm(false),3000);return;}clearTimeout(timer.current);window.open(r.url,"_blank","noopener,noreferrer");setConfirm(false);};
  return(
    <div className={`rcard${visible?" vis":""}`} style={{transitionDelay:`${idx*28}ms`,marginBottom:8}}>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:7,flexWrap:"wrap"}}>
        <Ic sz={12} cl={C.textTer}/>
        <span style={{fontSize:11,color:C.textTer,fontFamily:"'DM Mono',monospace",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1,minWidth:0}}>{r.domain}</span>
        <div style={{display:"flex",alignItems:"center",gap:4,flexShrink:0}}>
          {r.trusted&&<ShieldCheck size={11} strokeWidth={1.8} color={C.textTer}/>}
          <span style={{fontSize:10,color:C.textSec,background:C.bg,padding:"1px 6px",borderRadius:5,border:`1px solid ${C.border}`}}>{TM[r.type]?.label}</span>
          <span className="src-badge">{r.source}</span>
        </div>
      </div>
      <h3 style={{fontSize:isMobile?14:15,fontWeight:500,color:C.text,marginBottom:r.stars!=null?4:6,lineHeight:1.4}}>{r.title}</h3>
      {r.stars!=null&&(<div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}><div style={{display:"flex",alignItems:"center",gap:3}}><Star size={11} strokeWidth={1.8} color={C.textSec}/><span style={{fontSize:12,color:C.textSec}}>{r.stars.toLocaleString()}</span></div>{r.lang&&<span style={{fontSize:12,color:C.textSec}}>{r.lang}</span>}{r.size&&<span style={{fontSize:12,color:C.textTer}}>{r.size}</span>}</div>)}
      {r.seeds!=null&&(<div style={{display:"flex",alignItems:"center",gap:3,marginBottom:6}}><Hash size={11} strokeWidth={1.8} color={C.textSec}/><span style={{fontSize:12,color:C.textSec}}>做种 {r.seeds}</span></div>)}
      {r.desc&&(<p style={{fontSize:13,color:C.textSec,lineHeight:1.65,marginBottom:10,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{r.desc}</p>)}
      <div style={{background:C.bg,borderRadius:7,padding:"6px 10px",fontSize:11,color:C.textTer,fontFamily:"'DM Mono',monospace",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",marginBottom:10,userSelect:"all"}}>{r.url}</div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10,flexWrap:"wrap"}}>
        {r.size&&r.stars==null&&<span style={{fontSize:11,color:C.textTer,display:"flex",alignItems:"center",gap:3}}><Download size={10} strokeWidth={1.8}/>{r.size}</span>}
        {r.time&&<span style={{fontSize:11,color:C.textTer,display:"flex",alignItems:"center",gap:3}}><Clock size={10} strokeWidth={1.8}/>{r.time}</span>}
      </div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
        <button onClick={copy} style={{display:"flex",alignItems:"center",gap:5,fontSize:12,padding:"6px 12px",borderRadius:8,border:`1px solid ${C.border}`,background:"transparent",color:C.textSec,transition:"all .12s"}}>
          {copied?<Check size={12} strokeWidth={2}/>:<Copy size={12} strokeWidth={1.8}/>}{copied?"已复制":"复制链接"}
        </button>
        <button onClick={visit} style={{display:"flex",alignItems:"center",gap:5,fontSize:12,padding:"6px 12px",borderRadius:8,border:`1px solid ${confirm?C.borderStrong:C.border}`,background:confirm?C.text:"transparent",color:confirm?"#fff":C.textSec,transition:"all .15s"}}>
          {confirm?<><AlertTriangle size={12} strokeWidth={1.8}/>再次点击确认</>:<><ArrowUpRight size={12} strokeWidth={1.8}/>访问</>}
        </button>
      </div>
    </div>
  );
}

function SCard({title,icon,children}:{title:string;icon:React.ReactNode;children:React.ReactNode}){
  return(<div style={{background:"#FFFFFF",border:"1px solid rgba(0,0,0,0.09)",borderRadius:12,padding:"13px 14px"}}><div style={{display:"flex",alignItems:"center",gap:6,marginBottom:10}}>{icon}<span style={{fontSize:12,fontWeight:500,color:"#1D1D1F"}}>{title}</span></div>{children}</div>);
}
