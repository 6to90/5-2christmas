// Opaque-origin iframe with a scoped in-memory storage adapter.
export function gameDocument(source: string, seed: Record<string,string>, nonce: string) {
  const safe = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
  const csp = [
    "default-src 'none'",
    "script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net https://cdn.tailwindcss.com",
    "style-src 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "font-src data: https://fonts.gstatic.com",
    "img-src data: blob: https://tiles.openfreemap.org https://cdn.jsdelivr.net https://fonts.gstatic.com",
    "worker-src blob:",
    "connect-src https://cdn.jsdelivr.net https://tiles.openfreemap.org https://nominatim.openstreetmap.org https://photon.komoot.io https://*.peerjs.com wss://*.peerjs.com",
    "media-src data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  const init = '<meta http-equiv="Content-Security-Policy" content="' + csp + '">' +
    '<meta name="referrer" content="no-referrer"><script>(function(){' +
    'const values=new Map(Object.entries(' + safe(seed) + '));const n=' + safe(nonce) + ';' +
    'function sync(k,v){parent.postMessage({type:"galaxy-progress",nonce:n,key:k,value:v},"*");}' +
    'const store={get length(){return values.size;},key(i){return Array.from(values.keys())[i]??null;},' +
    'getItem(k){return values.get(String(k))??null;},setItem(k,v){k=String(k);v=String(v);if(k.length>90||v.length>24000||(!values.has(k)&&values.size>=64))return;values.set(k,v);sync(k,v);},' +
    'removeItem(k){k=String(k);values.delete(k);sync(k,null);},clear(){for(const k of values.keys())sync(k,null);values.clear();}};' +
    'Object.defineProperty(window,"localStorage",{value:store,configurable:false});' +
    '})();</script>'
  return /<head(?:\s[^>]*)?>/i.test(source)
    ? source.replace(/<head(?:\s[^>]*)?>/i, match => match + init)
    : init + source
}

