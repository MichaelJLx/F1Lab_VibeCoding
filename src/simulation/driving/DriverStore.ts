// A single session worker owns this cache. Populate it before constructing
// the first driver so a late read can never replace a newly learned corner.
let cache:Map<string,string>|undefined;
let database:IDBDatabase|undefined;
export function legacyProfiles(prefix:string){
 const entries=new Map<string,string>();
 try{
   for(let i=0;i<localStorage.length;i++){
     const key=localStorage.key(i);
     if(key && (key===prefix||key.startsWith(prefix+'.')))entries.set(key,localStorage.getItem(key)!);
   }
 }catch{/* Storage disabled. */}
 return entries;
}
export async function loadProfiles(prefix:string,legacy:Map<string,string>){
 cache=legacy;
 try{
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{
     const request=indexedDB.open('f1lab.drivers',1);
     request.onupgradeneeded=()=>request.result.createObjectStore('profiles');
     request.onsuccess=()=>resolve(request.result);
     request.onerror=request.onblocked=()=>reject();
   });
   database=db;
   db.onversionchange=()=>{db.close();database=undefined;};
   await new Promise<void>((resolve,reject)=>{
     const tx=db.transaction('profiles','readwrite'),table=tx.objectStore('profiles');
     const cursor=table.openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'));
     const missing=new Map(legacy);
     cursor.onsuccess=()=>{
       const row=cursor.result;
       if(!row){for(const [key,value] of missing)table.put(value,key);return;}
       const key=String(row.key);
       if(typeof row.value==='string'){legacy.set(key,row.value);missing.delete(key);}
       row.continue();
     };
     tx.oncomplete=()=>resolve();tx.onabort=()=>reject();
   });
 }catch{/* Cache remains available in private browsing. */}
}
export function readProfile(key:string){
 if(cache)return cache.get(key);
 try{return localStorage.getItem(key);}catch{return undefined;}
}
export function writeProfile(key:string,value:string){
 try{
   if(!cache){localStorage.setItem(key,value);return;}
   cache.set(key,value);
   database?.transaction('profiles','readwrite').objectStore('profiles').put(value,key);
 }catch{/* A storage quota must never interrupt a lap. */}
}
