import{B as e,Ct as t,F as n,H as r,I as i,K,M as o,Ot as s,P,R,St as u,Tt as d,V,_t as p,at as m,bt as h,c as ee,ct as te,et as ne,it as g,j,lt,mt as v,n as ie,nt,ot,rt as y,st as b,t as se,tt as x,u as S,vt as ce,wt as le,xt as ue,yt as de,z}from"./index-DFQPcPvt.js";import{t as et}from"./rotate-ccw-CnUz__1X.js";var w=`
<svg
  class="lucide lucide-ellipsis"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <circle cx="12" cy="12" r="1" />
  <circle cx="19" cy="12" r="1" />
  <circle cx="5" cy="12" r="1" />
</svg>
`,T=`
<svg
  class="lucide lucide-folder"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
</svg>
`,tt=`
<svg
  class="lucide lucide-list"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M3 5h.01" />
  <path d="M3 12h.01" />
  <path d="M3 19h.01" />
  <path d="M8 5h13" />
  <path d="M8 12h13" />
  <path d="M8 19h13" />
</svg>
`,E=s(),D=V(),O=`application/x-dialed-face`,k=`application/x-dialed-folder`;function A({library:s,index:u,state:V,openTabs:p,canClose:h,onClose:v,onOpen:y,onNew:S,onGuided:et}){let w=e(n),[A,_]=E.useState(null),[M,N]=E.useState(!1),[c,F]=E.useState(``),[I,oe]=E.useState(()=>r(`dialed:lib-sort`)===`name`?`name`:`updated`),[L,st]=E.useState(()=>r(`dialed:lib-view`)===`list`?`list`:`grid`),[l,C]=E.useState(null),[B,f]=E.useState(null),[H,U]=E.useState(null),[W,G]=E.useState(null),[a,ct]=E.useState(null),q=E.useRef(null),re=E.useRef(null),ut=E.useRef(null);E.useEffect(()=>{K(`dialed:lib-sort`,I)},[I]),E.useEffect(()=>{K(`dialed:lib-view`,L)},[L]),E.useEffect(()=>{A&&!b(u,A)&&_(null)},[u,A]),E.useEffect(()=>{let e=document.activeElement;return(re.current?.querySelector(`.lv-body [data-nav]`)??re.current?.querySelector(`.lv-search input`))?.focus(),()=>{(e?.isConnected&&e!==document.body?e:document.querySelector(`.faces-btn`))?.focus()}},[]),E.useEffect(()=>{let e=e=>{e.key!==`Escape`||l||B||H||W||document.querySelector(`.backdrop`)||(c?F(``):h&&v())};return addEventListener(`keydown`,e),()=>removeEventListener(`keydown`,e)},[l,B,H,W,c,h,v]);let J=c.trim().length>0&&!M,{folders:dt,faces:en}=E.useMemo(()=>M?{folders:[],faces:lt(u)}:J?{folders:[],faces:te(u,c,I)}:x(u,A,I),[u,A,I,c,M,J]),tn=[...dt.map(e=>({kind:`folder`,folder:e})),...en.map(e=>({kind:`face`,face:e}))],Y=ne(u,A),X=lt(u).length,Z=u.faces.filter(e=>!e.deletedAt).length,Q=e=>{N(!1),F(``),_(e)},nn=e=>{s.deleteFace(e.id),z(`Moved “${e.name}” to Recently Deleted.`,{label:`Undo`,run:()=>s.restoreFace(e.id)})},rn=e=>{let t=u.faces.filter(t=>!t.deletedAt&&t.folder&&g(u,e.id).has(t.folder)).length,n=()=>{let t=s.deleteFolder(e.id);z(t.length?`Deleted “${e.name}”. Its ${t.length} face${t.length>1?`s are`:` is`} in Recently Deleted.`:`Deleted “${e.name}”.`)};if(!t)return n();G({title:`Delete “${e.name}”?`,body:`The ${t} face${t>1?`s`:``} in it go to Recently Deleted for 30 days, so you can restore them.`,ok:`Delete folder`,run:n})},an=async e=>{let t=await s.duplicateFace(e.id);t&&(z(`Made “${t.name}”.`),C(t.id))},on=()=>{let e=s.addFolder(A);C(e.id)},sn=async()=>{try{let e=await s.exportZip(),t=new Date().toISOString().slice(0,10);ie(`Dialed faces ${t}.zip`,new Blob([e],{type:`application/zip`})),z(`Exported ${Z} face${Z===1?``:`s`}. Keep the zip somewhere safe.`)}catch(e){z(`Couldn’t export the library: `+e.message)}},cn=async e=>{if(!e?.length)return;let t=[],n=[];for(let r of[...e])try{/\.zip$/i.test(r.name)||r.type===`application/zip`?t.push(...se(new Uint8Array(await r.arrayBuffer()))):t.push({path:r.name,text:await r.text()})}catch{n.push(r.name)}let r=M||J?null:A,i=s.importFiles(t,r,p.length?ot(u,p[0])?.deviceId??`fr265`:`fr265`),K=[...n,...i.skipped];z(i.faces.length?`Imported ${i.faces.length} face${i.faces.length===1?``:`s`}${K.length?`; skipped ${K.length} file${K.length===1?``:`s`} that weren’t designs`:``}.`:`Nothing to import: ${K.length?`those files aren’t Dialed designs`:`no designs found`}.`),q.current&&(q.current.value=``)},ln=e=>({draggable:!M&&l!==(e.kind===`face`?e.face.id:e.folder.id),onDragStart:t=>{t.dataTransfer.setData(e.kind===`face`?O:k,e.kind===`face`?e.face.id:e.folder.id),t.dataTransfer.effectAllowed=`move`}}),$=(e,t=e??`root`)=>({onDragOver:e=>{(e.dataTransfer.types.includes(O)||e.dataTransfer.types.includes(k))&&(e.preventDefault(),e.dataTransfer.dropEffect=`move`,a!==t&&ct(t))},onDragLeave:()=>ct(e=>e===t?null:e),onDrop:t=>{ct(null);let n=t.dataTransfer.getData(O),r=t.dataTransfer.getData(k);if(!n&&!r)return;t.preventDefault();let i=e===null?`My Faces`:b(u,e)?.name;if(n){let t=ot(u,n);if(!t||t.folder===e)return;s.moveFace(n,e),z(`Moved “${t.name}” to ${i}.`)}else if(r&&r!==e){let t=b(u,r);s.moveFolder(r,e),t&&b(s.index,r)?.parent!==t.parent&&z(`Moved “${t.name}” to ${i}.`)}}}),un=(e,t)=>x(u,e,`name`).folders.map(e=>D.jsxs(`div`,{children:[D.jsxs(`button`,{className:`lv-side-item`+(!M&&!J&&A===e.id?` on`:``)+(a===`side:`+e.id?` drop`:``),style:{paddingLeft:12+t*14},onClick:()=>Q(e.id),...$(e.id,`side:`+e.id),children:[D.jsx(o,{svg:T}),D.jsx(`span`,{children:e.name})]}),un(e.id,t+1)]},e.id)),dn=M?`Recently Deleted`:J?`Search`:Y.length?Y[Y.length-1].name:`My Faces`;return D.jsxs(`div`,{className:`lib-view`,role:`dialog`,"aria-modal":`true`,"aria-label":`My Faces`,ref:re,children:[!w&&D.jsxs(`aside`,{className:`lv-side`,"aria-label":`Places`,children:[D.jsx(`div`,{className:`lv-side-title`,children:`My Faces`}),D.jsxs(`button`,{className:`lv-side-item`+(!M&&!J&&A===null?` on`:``)+(a===`side:root`?` drop`:``),onClick:()=>Q(null),...$(null,`side:root`),children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-layout-grid"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <rect width="7" height="7" x="3" y="3" rx="1" />
  <rect width="7" height="7" x="14" y="3" rx="1" />
  <rect width="7" height="7" x="14" y="14" rx="1" />
  <rect width="7" height="7" x="3" y="14" rx="1" />
</svg>
`}),D.jsx(`span`,{children:`All faces`}),D.jsx(`span`,{className:`lv-count`,children:Z})]}),un(null,0),D.jsxs(`button`,{className:`lv-side-item lv-side-new`,onClick:()=>{Q(A),on()},children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-folder-plus"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M12 10v6" />
  <path d="M9 13h6" />
  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
</svg>
`}),D.jsx(`span`,{children:`New folder`})]}),D.jsx(`div`,{className:`lv-side-spacer`}),D.jsxs(`button`,{className:`lv-side-item`+(M?` on`:``),onClick:()=>{N(!0),F(``)},children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-trash"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M10 11v6" />
  <path d="M14 11v6" />
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  <path d="M3 6h18" />
  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
</svg>
`}),D.jsx(`span`,{children:`Recently Deleted`}),X>0&&D.jsx(`span`,{className:`lv-count`,children:X})]})]}),D.jsxs(`section`,{className:`lv-main`,children:[D.jsxs(`header`,{className:`lv-head`,children:[D.jsxs(`div`,{className:`lv-title-row`,children:[h&&D.jsx(`button`,{className:`btn icon ghost lv-close`,onClick:v,"aria-label":`Back to the editor`,title:`Back to the editor (Esc)`,children:D.jsx(o,{svg:`
<svg
  class="lucide lucide-x"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M18 6 6 18" />
  <path d="m6 6 12 12" />
</svg>
`})}),D.jsx(`nav`,{className:`lv-crumbs`,"aria-label":`Folder path`,children:M?D.jsxs(D.Fragment,{children:[D.jsx(`button`,{className:`lv-crumb`,onClick:()=>Q(null),children:`My Faces`}),D.jsx(o,{svg:d,className:`lv-sep`}),D.jsx(`span`,{className:`lv-crumb cur`,"aria-current":`page`,children:`Recently Deleted`})]}):D.jsxs(D.Fragment,{children:[D.jsx(`button`,{className:`lv-crumb`+(a===`crumb:root`?` drop`:``)+(Y.length?``:` cur`),"aria-current":Y.length?void 0:`page`,onClick:()=>Q(null),...$(null,`crumb:root`),children:`My Faces`}),Y.map((e,t)=>D.jsxs(`span`,{className:`lv-crumb-wrap`,children:[D.jsx(o,{svg:d,className:`lv-sep`}),D.jsx(`button`,{className:`lv-crumb`+(a===`crumb:`+e.id?` drop`:``)+(t===Y.length-1?` cur`:``),"aria-current":t===Y.length-1?`page`:void 0,onClick:()=>Q(e.id),...$(e.id,`crumb:`+e.id),children:e.name})]},e.id))]})}),D.jsx(`div`,{className:`lv-spacer`}),!M&&D.jsxs(`button`,{className:`btn primary capsule`,onClick:()=>S(J?null:A),title:`New face (⌥N)`,children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-plus"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M5 12h14" />
  <path d="M12 5v14" />
</svg>
`}),D.jsx(`span`,{children:`New face`})]})]}),D.jsxs(`div`,{className:`lv-tools`,children:[D.jsxs(`label`,{className:`lv-search search`,children:[D.jsx(o,{svg:ue}),D.jsx(`input`,{className:`input`,type:`search`,placeholder:`Search all faces`,"aria-label":`Search all faces`,value:c,onChange:e=>{F(e.target.value),M&&N(!1)}})]}),!M&&D.jsxs(`button`,{className:`btn ghost small`,onClick:on,title:`New folder`,children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-folder-plus"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M12 10v6" />
  <path d="M9 13h6" />
  <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
</svg>
`}),D.jsx(`span`,{className:`hide-sm`,children:`New folder`})]}),w&&!M&&D.jsxs(`button`,{className:`btn ghost small`,onClick:()=>{N(!0),F(``)},children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-trash"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M10 11v6" />
  <path d="M14 11v6" />
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  <path d="M3 6h18" />
  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
</svg>
`}),X>0?X:``,D.jsx(`span`,{className:`sr-only`,children:`Recently Deleted`})]}),D.jsx(`div`,{className:`lv-spacer`}),!M&&D.jsx(R,{label:`Sort by`,value:I,onChange:oe,options:[{value:`updated`,label:w?`Edited`:`Last edited`,title:`Last edited`},{value:`name`,label:`Name`}]}),D.jsx(R,{label:`View`,value:L,onChange:st,options:[{value:`grid`,label:D.jsx(o,{svg:t}),title:`Grid`},{value:`list`,label:D.jsx(o,{svg:tt}),title:`List`}]})]}),M&&X>0&&D.jsxs(`div`,{className:`lv-trash-bar`,children:[D.jsxs(`span`,{className:`note`,children:[`Faces stay here for `,30,` days, then they’re gone for good.`]}),D.jsx(`button`,{className:`btn small`,onClick:()=>G({title:`Empty Recently Deleted?`,body:`${X} face${X>1?`s`:``} will be gone for good. This can’t be undone.`,ok:`Empty`,run:()=>{let e=s.emptyTrash();z(`Deleted ${e} face${e===1?``:`s`} for good.`)}}),children:`Empty`})]}),V!==`saved`&&D.jsxs(`div`,{className:`lv-warn`,role:`alert`,children:[D.jsx(o,{svg:`
<svg
  class="lucide lucide-triangle-exclamation-point"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
  <path d="M12 9v4" />
  <path d="M12 17h.01" />
</svg>
`}),V===`memory`?`This browser isn’t letting Dialed save (private mode or storage turned off). Export your library before you close the tab.`:V===`full`?`Browser storage is full: recent changes aren’t saved. Empty Recently Deleted, delete faces you don’t need, or export your library.`:`Couldn’t save recent changes. Export your library to be safe.`]})]}),D.jsx(`div`,{className:`lv-body`,...!M&&!J?$(A,`body`):{},children:tn.length===0?D.jsx(it,{trash:M,search:J?c:``,root:A===null,onNew:()=>S(A),onGuided:et}):D.jsx(`div`,{className:L===`grid`?`lv-grid`:`lv-list`,role:`list`,"aria-label":dn,onKeyDown:ee,children:tn.map(e=>e.kind===`folder`?D.jsx(rt,{folder:e.folder,index:u,view:L,renaming:l===e.folder.id,drop:a===e.folder.id,onOpen:()=>Q(e.folder.id),onRename:t=>{t!==null&&s.renameFolder(e.folder.id,t),C(null)},onStartRename:()=>C(e.folder.id),onMenu:t=>{ut.current=t,f({item:e,anchor:t})},drag:ln(e),dropProps:$(e.folder.id)},e.folder.id):D.jsx(ae,{face:e.face,library:s,index:u,view:L,trash:M,showPath:J,open:p.includes(e.face.id),renaming:l===e.face.id,onOpen:()=>M?void 0:y(e.face.id),onRename:t=>{if(t!==null){let n=s.renameFace(e.face.id,t);n!==nt(t,`Untitled face`)&&z(`Named it “${n}”: that name is taken in this folder.`)}C(null)},onStartRename:()=>C(e.face.id),onMenu:t=>{ut.current=t,f({item:e,anchor:t})},onRestore:()=>{let t=s.restoreFace(e.face.id);t&&z(`Restored “${t.name}” to ${m(s.index,t.folder)}.`)},onPurge:()=>G({title:`Delete “${e.face.name}” for good?`,body:`This can’t be undone.`,ok:`Delete`,run:()=>s.purge([e.face.id])}),drag:ln(e)},e.face.id))})}),D.jsxs(`footer`,{className:`lv-foot`,children:[D.jsxs(`p`,{className:`note`,children:[D.jsx(o,{svg:de}),`Faces are saved in this browser only. Clearing browsing data erases them, so export your library now and then.`]}),D.jsxs(`div`,{className:`lv-foot-btns`,children:[D.jsxs(`button`,{className:`btn small`,onClick:()=>q.current?.click(),children:[D.jsx(o,{svg:ce}),` Import`]}),D.jsxs(`button`,{className:`btn small`,onClick:sn,disabled:!Z,children:[D.jsx(o,{svg:le}),` Export library`]})]}),D.jsx(`input`,{ref:q,type:`file`,hidden:!0,multiple:!0,accept:`.zip,.json,application/zip,application/json`,onChange:e=>cn(e.target.files)})]})]}),D.jsxs(i,{anchor:ut,open:!!B,onClose:()=>f(null),label:`Face actions`,menu:!0,align:`end`,className:`menu`,children:[B?.item.kind===`face`&&(()=>{let e=B.item.face;return D.jsxs(D.Fragment,{children:[D.jsx(P,{icon:`
<svg
  class="lucide lucide-folder-open"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
</svg>
`,title:`Open`,onClick:()=>{f(null),y(e.id)}}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-pencil"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
  <path d="m15 5 4 4" />
</svg>
`,title:`Rename`,sub:`Enter`,onClick:()=>{f(null),C(e.id)}}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-copy"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
</svg>
`,title:`Duplicate`,onClick:()=>{f(null),an(e)}}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-folder-input"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M2 13h8" />
  <path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1" />
  <path d="m7 16 3-3-3-3" />
</svg>
`,title:`Move to…`,onClick:()=>{f(null),U(e)}}),D.jsx(`hr`,{}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-trash"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M10 11v6" />
  <path d="M14 11v6" />
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  <path d="M3 6h18" />
  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
</svg>
`,title:`Delete`,sub:`Kept in Recently Deleted for 30 days`,onClick:()=>{f(null),nn(e)}})]})})(),B?.item.kind===`folder`&&(()=>{let e=B.item.folder;return D.jsxs(D.Fragment,{children:[D.jsx(P,{icon:`
<svg
  class="lucide lucide-folder-open"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
</svg>
`,title:`Open`,onClick:()=>{f(null),Q(e.id)}}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-pencil"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
  <path d="m15 5 4 4" />
</svg>
`,title:`Rename`,sub:`Enter`,onClick:()=>{f(null),C(e.id)}}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-folder-input"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M2 13h8" />
  <path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1" />
  <path d="m7 16 3-3-3-3" />
</svg>
`,title:`Move to…`,onClick:()=>{f(null),U(e)}}),D.jsx(`hr`,{}),D.jsx(P,{icon:`
<svg
  class="lucide lucide-trash"
  xmlns="http://www.w3.org/2000/svg"
  width="24"
  height="24"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="M10 11v6" />
  <path d="M14 11v6" />
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  <path d="M3 6h18" />
  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
</svg>
`,title:`Delete folder`,sub:`Its faces go to Recently Deleted`,onClick:()=>{f(null),rn(e)}})]})})()]}),H&&D.jsx(at,{index:u,item:H,onClose:()=>U(null),onMove:e=>{`deviceId`in H?s.moveFace(H.id,e):s.moveFolder(H.id,e),z(`Moved “${H.name}” to ${e===null?`My Faces`:b(u,e)?.name}.`),U(null)}}),W&&D.jsxs(j,{title:W.title,onClose:()=>G(null),width:420,children:[D.jsx(`p`,{children:W.body}),D.jsxs(`div`,{className:`row`,style:{justifyContent:`flex-end`},children:[D.jsx(`button`,{className:`btn`,onClick:()=>G(null),children:`Cancel`}),D.jsx(`button`,{className:`btn danger`,onClick:()=>{W.run(),G(null)},children:W.ok})]})]})]})}function _(e){let t=!1;return{onKeyDown:n=>{n.key===`Enter`&&e&&(n.preventDefault(),t=!0)},onKeyUp:n=>{n.key===`Enter`&&t&&e&&(n.preventDefault(),t=!1,e())}}}function M(e,t=Date.now()){let n=(t-e)/1e3;return n<60?`just now`:n<3600?`${Math.floor(n/60)} min ago`:n<86400?`${Math.floor(n/3600)} h ago`:n<172800?`yesterday`:new Date(e).toLocaleDateString(void 0,{month:`short`,day:`numeric`,...t-e>2592e7?{year:`numeric`}:{}})}function N({value:e,onDone:t,label:n}){let[r,i]=E.useState(e),K=E.useRef(!1),o=e=>{K.current||(K.current=!0,t(e))};return D.jsx(`input`,{className:`input lv-rename`,value:r,autoFocus:!0,maxLength:40,"aria-label":n,spellCheck:!1,onFocus:e=>e.currentTarget.select(),onChange:e=>i(e.target.value),onKeyDown:e=>{e.stopPropagation(),e.key===`Enter`&&o(r),e.key===`Escape`&&o(null)},onBlur:()=>{document.hasFocus()&&o(r)},onClick:e=>e.stopPropagation()})}function ae({face:e,library:t,index:n,view:r,trash:i,showPath:K,open:s,renaming:P,onOpen:R,onRename:u,onStartRename:d,onMenu:V,onRestore:p,onPurge:ee,drag:te}){let ne=function(e,t,n){let[r,i]=E.useState(()=>e.peekDesign(t));return E.useEffect(()=>{let n=!0,r=e.peekDesign(t);return r?i(r):e.loadDesign(t).then(e=>{n&&e&&i(e)}),()=>{n=!1}},[e,t,n]),r}(t,e.id,e.updated),g=v(e.deviceId),j=i?`${y(e,Date.now())} day${y(e,Date.now())===1?``:`s`} left`:K?m(n,e.folder):`${M(e.updated)} · ${g.short}`;return D.jsxs(`div`,{className:`lv-item lv-face`+(s?` is-open`:``),role:`listitem`,...te,onContextMenu:e=>{i||(e.preventDefault(),V(e.currentTarget.querySelector(`.lv-more`)))},children:[D.jsx(`button`,{className:`lv-open`,"data-nav":!0,"aria-label":`${e.name}${s?`, open in a tab`:``}. ${i?j:`Open`}`,disabled:i&&!1,onClick:R,..._(i?null:d),title:i?void 0:`Open (Space) · Rename (Enter)`,children:D.jsx(S,{design:ne,deviceId:e.deviceId,bezel:r===`grid`})}),D.jsxs(`div`,{className:`lv-text`,children:[P?D.jsx(N,{value:e.name,onDone:u,label:`Face name`}):D.jsxs(`div`,{className:`lv-name`,onDoubleClick:()=>!i&&d(),title:e.name,children:[e.name,s&&D.jsx(`span`,{className:`lv-dot`,title:`Open in a tab`})]}),D.jsx(`div`,{className:`lv-sub`,children:j})]}),i?D.jsxs(`div`,{className:`lv-trash-actions`,children:[D.jsxs(`button`,{className:`btn small`,onClick:p,children:[D.jsx(o,{svg:et}),` Restore`]}),D.jsx(`button`,{className:`btn small ghost`,onClick:ee,"aria-label":`Delete ${e.name} for good`,children:D.jsx(o,{svg:h})})]}):D.jsx(`button`,{className:`btn icon ghost small lv-more`,"aria-label":`More for ${e.name}`,"aria-haspopup":`menu`,onClick:e=>V(e.currentTarget),children:D.jsx(o,{svg:w})})]})}function rt({folder:e,index:t,view:n,renaming:r,drop:i,onOpen:K,onRename:s,onStartRename:P,onMenu:R,drag:u,dropProps:d}){let V=x(t,e.id),p=V.faces.length,m=V.folders.length,h=[p?`${p} face${p>1?`s`:``}`:``,m?`${m} folder${m>1?`s`:``}`:``].filter(Boolean).join(`, `)||`Empty`;return D.jsxs(`div`,{className:`lv-item lv-folder`+(i?` drop`:``),role:`listitem`,...u,...d,onContextMenu:e=>{e.preventDefault(),R(e.currentTarget.querySelector(`.lv-more`))},children:[D.jsx(`button`,{className:`lv-open`,"data-nav":!0,"aria-label":`Folder ${e.name}, ${h}. Open`,onClick:K,..._(P),title:`Open (Space) · Rename (Enter)`,children:D.jsx(`span`,{className:`lv-folder-icon`+(n===`list`?` small`:``),children:D.jsx(o,{svg:T})})}),D.jsxs(`div`,{className:`lv-text`,children:[r?D.jsx(N,{value:e.name,onDone:s,label:`Folder name`}):D.jsx(`div`,{className:`lv-name`,onDoubleClick:P,title:e.name,children:e.name}),D.jsx(`div`,{className:`lv-sub`,children:h})]}),D.jsx(`button`,{className:`btn icon ghost small lv-more`,"aria-label":`More for folder ${e.name}`,"aria-haspopup":`menu`,onClick:e=>R(e.currentTarget),children:D.jsx(o,{svg:w})})]})}function it({trash:e,search:n,root:r,onNew:i,onGuided:K}){return e?D.jsxs(`div`,{className:`lv-empty`,children:[D.jsx(o,{svg:h}),D.jsx(`h2`,{children:`Nothing in Recently Deleted`}),D.jsxs(`p`,{children:[`Deleted faces stay here for `,30,` days, then they’re gone.`]})]}):n?D.jsxs(`div`,{className:`lv-empty`,children:[D.jsx(o,{svg:ue}),D.jsxs(`h2`,{children:[`No faces match “`,n,`”`]}),D.jsx(`p`,{children:`Search looks at face and folder names in every folder.`})]}):r?D.jsxs(`div`,{className:`lv-empty`,children:[D.jsx(o,{svg:t}),D.jsx(`h2`,{children:`No faces yet.`}),D.jsx(`p`,{children:`Start from a template or your current face.`}),D.jsxs(`div`,{className:`row`,children:[D.jsxs(`button`,{className:`btn primary`,"data-nav":!0,onClick:i,children:[D.jsx(o,{svg:u}),` Start from a template`]}),D.jsxs(`button`,{className:`btn`,"data-nav":!0,onClick:K,children:[D.jsx(o,{svg:p}),` Start from your current face`]})]})]}):D.jsxs(`div`,{className:`lv-empty`,children:[D.jsx(o,{svg:T}),D.jsx(`h2`,{children:`This folder is empty.`}),D.jsx(`p`,{children:`Drag faces onto it, use Move in a face’s menu, or make a new one here.`}),D.jsxs(`button`,{className:`btn primary`,"data-nav":!0,onClick:i,children:[D.jsx(o,{svg:u}),` New face here`]})]})}function at({index:e,item:n,onClose:r,onMove:i}){let K=`deviceId`in n,s=K?n.folder:n.parent,P=K?new Set:g(e,n.id),R=[{id:null,name:`My Faces`,depth:0}],u=(t,n)=>{for(let r of x(e,t,`name`).folders)P.has(r.id)||(R.push({id:r.id,name:r.name,depth:n}),u(r.id,n+1))};return u(null,1),D.jsx(j,{title:`Move “${n.name}” to…`,onClose:r,width:420,children:D.jsxs(`div`,{className:`lv-move`,role:`list`,onKeyDown:ee,children:[R.map(e=>D.jsxs(`button`,{"data-nav":!0,className:`lv-move-row`+(e.id===s?` here`:``),style:{paddingLeft:12+e.depth*16},disabled:e.id===s,onClick:()=>i(e.id),children:[D.jsx(o,{svg:e.id===null?t:T}),D.jsx(`span`,{children:e.name}),e.id===s&&D.jsx(`span`,{className:`note`,children:`(here now)`})]},e.id??`root`)),R.length===1&&D.jsx(`p`,{className:`note`,children:`No folders yet. Make one with New folder in My Faces.`})]})})}export{A as default};