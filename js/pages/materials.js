"use client";
import { h, useCallback, useEffect, useMemo, useState } from "../core/runtime.js";
import { supabase } from "../core/supabase.js";
import { bucket, withMaterialImages, materialGrid, materialImage } from "../shared/material-image.js";
const empty = () => ({ name: "", category: "", creator: "", creator_id: null, source_url: "", terms_url: "", storage_url: "", memo: "", status:"owned", amount:null });
const inputStyle = "mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm";
const buttonStyle = "rounded-md border border-gray-300 bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-40";
const isUrl = (value) => { if (!value.trim())
    return true; try {
    return ["http:", "https:"].includes(new URL(value).protocol);
}
catch {
    return false;
} };
export default function Materials({openCreator}) {
    const [tab,setTab]=useState("owned");
    const [creators,setCreators]=useState([]);
    const [catalog,setCatalog]=useState([]);
    const [items, setItems] = useState([]);
    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("");
    const [draft, setDraft] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const load = useCallback(async () => {
        if (!supabase) {
            setError("Supabaseの接続設定を確認してください。");
            setLoading(false);
            return;
        }
        setLoading(true);
        const result = await supabase.from("personal_used_materials")
            .select("id,name,category,creator,creator_id,source_url,terms_url,storage_url,memo,status,amount,image_path,created_at")
            .order("created_at", { ascending: false });
        const [c,d]=await Promise.all([supabase.from("personal_creators").select("id,name,is_material_creator").eq("is_material_creator",true).order("name"),supabase.from("personal_material_categories").select("name").order("name")]);
        if (result.error || c.error || d.error)
            setError((result.error || c.error || d.error).message);
        else {
            setItems(await withMaterialImages(result.data ?? [])); setCreators(c.data||[]);setCatalog((d.data||[]).map(x=>x.name));
            setError("");
        }
        setLoading(false);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const categories = useMemo(() => [...new Set(items.map(x => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja")), [items]);
    const visible = useMemo(() => items.filter(x => {
        const text = [x.name, x.category, creators.find(c=>c.id===x.creator_id)?.name || x.creator, x.memo].join(" ").toLowerCase();
        return x.status===tab && (!category || x.category === category) && text.includes(query.trim().toLowerCase());
    }), [items, category, query, creators, tab]);
    async function save() {
        if (!supabase || !draft || busy)
            return;
        if (!draft.name.trim()) {
            setError("素材名を入力してください。");
            return;
        }
        if (![draft.source_url, draft.terms_url, draft.storage_url].every(isUrl)) {
            setError("URLはhttp://またはhttps://から入力してください。");
            return;
        }
        if (draft.amount !== null && draft.amount !== "" && (!Number.isSafeInteger(Number(draft.amount)) || Number(draft.amount)<0 || Number(draft.amount)>1000000000000)) {setError("金額は0以上の整数で入力してください。");return;}
        setBusy(true);
        setError("");
        const payload = {
            status:draft.status, amount:draft.amount===null||draft.amount===""?null:Number(draft.amount), name: draft.name.trim(), category: draft.category.trim(), creator: (creators.find(c=>c.id===draft.creator_id)?.name || draft.creator || "").trim(), creator_id: draft.creator_id || null,
            source_url: draft.source_url.trim(), terms_url: draft.terms_url.trim(),
            storage_url: draft.storage_url.trim(), memo: draft.memo.trim(),
        };
        let uploaded = null;
        const id = draft.id || crypto.randomUUID();
        if (draft.image_file) {
            const {data, error} = await supabase.auth.getUser();
            if (error || !data.user) {setBusy(false);setError("ログインを確認してください。");return;}
            const ext = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"}[draft.image_file.type];
            if (!ext || draft.image_file.size > 10485760) {setBusy(false);setError("画像形式またはサイズを確認してください。");return;}
            uploaded = `${data.user.id}/${id}/${crypto.randomUUID()}.${ext}`;
            const upload = await supabase.storage.from(bucket).upload(uploaded,draft.image_file,{contentType:draft.image_file.type,upsert:false});
            if(upload.error){setBusy(false);setError(upload.error.message);return;}
        }
        payload.image_path = uploaded || (draft.remove_image ? null : draft.image_path || null);
        const result = draft.id
            ? await supabase.from("personal_used_materials").update(payload).eq("id", draft.id)
            : await supabase.from("personal_used_materials").insert({...payload,id});
        setBusy(false);
        if (result.error) {
            if(uploaded) await supabase.storage.from(bucket).remove([uploaded]);
            setError(result.error.message);
            return;
        }
        const oldPath = draft.image_path;
        if(oldPath && oldPath !== payload.image_path) {const cleanup=await supabase.storage.from(bucket).remove([oldPath]);if(cleanup.error) console.warn("素材画像の削除失敗",cleanup.error.message);}
        setTab(draft.status);
        setDraft(null);
        await load();
    }
    async function remove(item) {
        if (!supabase || busy || !window.confirm(`「${item.name}」を削除しますか？`))
            return;
        setBusy(true);
        setError("");
        const result = await supabase.from("personal_used_materials").delete().eq("id", item.id);
        setBusy(false);
        if (result.error) {
            setError(result.error.message);
            return;
        }
        setDraft(null);
        if(item.image_path) {const cleanup=await supabase.storage.from(bucket).remove([item.image_path]);if(cleanup.error) console.warn("素材画像の削除失敗",cleanup.error.message);}
        await load();
    }
    const link = (url, title) => url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer", className: "rounded-md border border-gray-200 px-3 py-1.5 text-xs hover:bg-gray-50" }, title) : null;
    return h("section", { className: "space-y-5" },
        h("div", { className: "flex flex-wrap items-center justify-between gap-3" },
            h("p", { className: "text-sm text-gray-500" }, "\u914D\u4FE1\u306A\u3069\u3067\u4F7F\u7528\u3059\u308B\u7D20\u6750\u306E\u914D\u5E03\u5143\u30FB\u5229\u7528\u898F\u7D04\u30FB\u4FDD\u5B58\u5148\u3092\u7BA1\u7406\u3057\u307E\u3059\u3002"),
            h("button", { type: "button", onClick: () => { setError(""); setDraft({...empty(),status:tab}); }, className: "rounded-md bg-[#252525] px-4 py-2 text-sm text-white" }, "\u7D20\u6750\u3092\u767B\u9332")),
        h("div",{className:"flex gap-2"},...[ ["owned","汎用素材"],["wanted","未所持素材"] ].map(([k,label])=>h("button",{className:tab===k?"rounded-md bg-[#252525] px-4 py-2 text-sm text-white":buttonStyle,onClick:()=>{setTab(k);setCategory("");}},label))),
        h("p",{className:"text-sm"},tab==="wanted"?"登録金額合計：":"購入金額合計：",items.filter(x=>x.status===tab).reduce((a,x)=>a+Number(x.amount||0),0).toLocaleString("ja-JP"),"円（未入力 ",items.filter(x=>x.status===tab&&x.amount==null).length,"件）"),
        h("div", { className: "grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]" },
            h("input", { "aria-label": "\u7D20\u6750\u3092\u691C\u7D22", placeholder: "\u7D20\u6750\u540D\u30FB\u5236\u4F5C\u8005\u306A\u3069\u3067\u691C\u7D22", className: inputStyle + " !mt-0", value: query, onChange: e => setQuery(e.target.value) }),
            h("select", { "aria-label": "\u30AB\u30C6\u30B4\u30EA\u30FC\u3067\u7D5E\u308A\u8FBC\u307F", className: inputStyle + " !mt-0", value: category, onChange: e => setCategory(e.target.value) },
                h("option", { value: "" }, "\u3059\u3079\u3066\u306E\u30AB\u30C6\u30B4\u30EA\u30FC"),
                categories.map(x => h("option", { key: x, value: x }, x)))),
        error && h("p", { role: "alert", className: "text-sm text-red-700" }, error),
        loading ? h("p", { className: "text-sm text-gray-500" }, "\u8AAD\u307F\u8FBC\u307F\u4E2D...") : visible.length === 0 ? h("div", { className: "rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500" }, items.length ? "該当する素材がありません。" : "登録済みの素材はありません。") :
            h("div", {style:materialGrid}, visible.map(item => h("button", {key:item.id,type:"button",className:"rounded-lg border border-gray-200 bg-white p-3 text-left",onClick:()=>{setError("");setDraft({...item});}},
                materialImage(item),h("h3",{className:"mt-2 break-words font-semibold"},item.name),h("p",{className:"text-xs text-gray-500 break-words"},creators.find(c=>c.id===item.creator_id)?.name||item.creator||""),h("p",{className:"text-sm"},item.amount==null?"金額未入力":Number(item.amount)===0?"無料":Number(item.amount).toLocaleString("ja-JP")+"円")))),
        draft && h("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4", onMouseDown: e => { if (e.target === e.currentTarget && !busy)
                setDraft(null); } },
            h("div", { role: "dialog", "aria-modal": "true", "aria-labelledby": "material-editor-title", className: "max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl sm:p-6" },
                h("h3", { id: "material-editor-title", className: "mb-4 font-semibold" }, draft.id ? "素材を編集" : "素材を登録"),
                h("div",{className:"space-y-2 mb-4"},h("p",null,"素材画像"),h("div",{style:{maxWidth:"160px"}},materialImage({...draft,image_url:draft.remove_image?"":draft.image_url})),h("input",{type:"file",accept:"image/jpeg,image/png,image/webp,image/gif",disabled:busy,onChange:e=>{const f=e.target.files?.[0];if(f){if(!["image/jpeg","image/png","image/webp","image/gif"].includes(f.type)||f.size>10485760){setError("JPEG・PNG・WebP・GIF、10MB以内の画像を選択してください。");e.target.value="";return;}setDraft(v=>({...v,image_file:f,remove_image:false}));setError("");}}}),draft.image_file&&h("p",{className:"text-sm"},"選択中：",draft.image_file.name),h("button",{type:"button",disabled:busy,className:buttonStyle,onClick:()=>setDraft(v=>({...v,image_file:null,remove_image:true}))},"画像を削除"),h("p",{className:"text-xs text-gray-500"},"JPEG・PNG・WebP・GIF／10MB以内")),
                h("div", { className: "grid gap-4 sm:grid-cols-2" },
                    h("label",{className:"block text-sm"},"登録先",h("select",{className:inputStyle,value:draft.status,onChange:e=>setDraft(v=>({...v,status:e.target.value}))},h("option",{value:"owned"},"汎用素材"),h("option",{value:"wanted"},"未所持素材"))),
                    h("label",{className:"block text-sm"},draft.status==="wanted"?"参考金額（円）":"購入金額（円）",h("input",{className:inputStyle,type:"number",min:0,step:1,value:draft.amount??"",onChange:e=>setDraft(v=>({...v,amount:e.target.value}))})),
                    [["name", "素材名"], ["source_url", "配布元URL"], ["terms_url", "利用規約URL"], ["storage_url", "保存先URL"]].map(([key, label]) => h("label", { key: key, className: "block text-sm" },
                        label,
                        key === "name" && "（必須）",
                        h("input", { className: inputStyle, type: key.endsWith("_url") ? "url" : "text", value: draft[key], onChange: e => setDraft(prev => prev ? { ...prev, [key]: e.target.value } : prev) }))),
                    h("label",{className:"block text-sm"},"カテゴリー",h("select",{className:inputStyle,value:draft.category||"",onChange:e=>setDraft(v=>({...v,category:e.target.value}))},h("option",{value:""},"未設定"),[...new Set([...catalog,draft.category].filter(Boolean))].map(x=>h("option",{value:x,key:x},x)))),
                    h("label",{className:"block text-sm"},"汎用クリエイター",h("select",{className:inputStyle,value:draft.creator_id||"",onChange:e=>setDraft(v=>({...v,creator_id:e.target.value||null}))},h("option",{value:""},"未紐づけ"),creators.map(c=>h("option",{key:c.id,value:c.id},c.name))),h("p",{className:"text-xs text-gray-500"},"新規登録はクリエイターメモから")),
                    !draft.creator_id && h("label",{className:"block text-sm"},"制作者名（未紐づけ）",h("input",{className:inputStyle,value:draft.creator||"",onChange:e=>setDraft(v=>({...v,creator:e.target.value}))})),
                    h("label", { className: "block text-sm sm:col-span-2" },
                        "\u30E1\u30E2",
                        h("textarea", { rows: 4, className: inputStyle, value: draft.memo, onChange: e => setDraft(prev => prev ? { ...prev, memo: e.target.value } : prev) }))),
                draft.id && h("div",{className:"mt-4 flex flex-wrap gap-2"},link(draft.source_url,"配布元"),link(draft.terms_url,"利用規約"),link(draft.storage_url,"保存先"),draft.creator_id&&h("button",{className:buttonStyle,disabled:busy,onClick:()=>openCreator?.(draft.creator_id)},"クリエイター詳細"),draft.status==="wanted"&&h("button",{className:buttonStyle,disabled:busy,onClick:()=>setDraft(v=>({...v,status:"owned"}))},"汎用素材へ移動"),h("button",{className:buttonStyle,disabled:busy,onClick:async()=>{await remove(draft);}},"削除")),
                error && h("p", { role: "alert", className: "mt-3 text-sm text-red-700" }, error),
                h("div", { className: "mt-5 flex justify-end gap-2" },
                    h("button", { type: "button", disabled: busy, className: buttonStyle, onClick: () => { setDraft(null); setError(""); } }, "\u30AD\u30E3\u30F3\u30BB\u30EB"),
                    h("button", { type: "button", disabled: busy || !draft.name.trim(), className: "rounded-md bg-[#252525] px-4 py-2 text-sm text-white disabled:opacity-40", onClick: () => void save() }, busy ? "保存中..." : "保存")))));
}
