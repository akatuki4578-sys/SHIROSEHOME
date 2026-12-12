import { h } from '../core/runtime.js';
import { supabase } from '../core/supabase.js';
export const bucket = 'personal-material-images';
export async function withMaterialImages(rows) {
  return Promise.all(rows.map(async row => {
    if (!row.image_path) return row;
    const {data} = await supabase.storage.from(bucket).createSignedUrl(row.image_path, 3600);
    return {...row, image_url:data?.signedUrl || ''};
  }));
}
export const materialGrid = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,160px),1fr))',gap:'12px'};
export function materialImage(item) {
  return h('div',{className:'rounded-md bg-gray-100 overflow-hidden',style:{aspectRatio:'1 / 1',display:'flex',alignItems:'center',justifyContent:'center'}},item.image_url?h('img',{src:item.image_url,alt:item.name,loading:'lazy',style:{width:'100%',height:'100%',objectFit:'contain'}}):h('span',{className:'text-xs text-gray-500'},'画像なし'));
}
