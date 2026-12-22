// Lưu ảnh, góc nhìn và GLB vào IndexedDB của trình duyệt để không mất khi tải lại trang.
const NAME='memora-studio',STORES=['images','views','models','designs'];let opening=null;
function open(){return opening||=new Promise((resolve,reject)=>{const r=indexedDB.open(NAME,2);r.onblocked=()=>{opening=null;reject(Error('Đóng các tab Studio khác rồi tải lại trang.'));};r.onupgradeneeded=()=>{for(const s of STORES)if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id'});};r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();opening=null;};resolve(r.result);};r.onerror=()=>{opening=null;reject(r.error);};});}
async function run(store,mode,fn){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(store,mode),q=fn(t.objectStore(store));t.oncomplete=()=>resolve(q?.result);t.onerror=t.onabort=()=>reject(t.error);});}
const all=s=>run(s,'readonly',o=>o.getAll());
export async function loadStudio(){const [images,views,models,designs]=await Promise.all(STORES.map(all));return {images,views,models,designs};}
export const putImage=x=>run('images','readwrite',o=>o.put(x));
export const putViews=x=>run('views','readwrite',o=>o.put(x));
export const putModel=x=>run('models','readwrite',o=>o.put(x));
export const putDesign=x=>run('designs','readwrite',o=>o.put(x));
export const dropImage=id=>run('images','readwrite',o=>o.delete(id));
export const dropModel=async id=>{await run('models','readwrite',o=>o.delete(id));await run('designs','readwrite',o=>o.delete(id));};
export async function dropConcept(id,viewIds=[]){await run('images','readwrite',o=>{for(const x of [id,...viewIds])o.delete(x);});await run('views','readwrite',o=>o.delete(id));}
export function blobToData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Không đọc được ảnh đã lưu.'));r.readAsDataURL(blob);});}
