import{D as i,J as s,M,N as r,Ot as e,Q as a,R as o,V as t,X as c,Z as l,_ as u,c as d,d as f,f as p,ft as m,g as h,k,l as _,m as C,mt as T,p as b,q as x,ut as S,v,xt as w,y}from"./index-DFQPcPvt.js";import{t as E}from"./rotate-ccw-CnUz__1X.js";/* empty css                   */var D=`
<svg
  class="lucide lucide-arrow-right"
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
  <path d="m12 5 7 7-7 7" />
</svg>
`,ee=`
<svg
  class="lucide lucide-camera"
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
  <path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" />
  <circle cx="12" cy="13" r="3" />
</svg>
`,te=`
<svg
  class="lucide lucide-image-up"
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
  <path d="M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21" />
  <path d="m14 19.5 3-3 3 3" />
  <path d="M17 22v-5.5" />
  <circle cx="9" cy="9" r="2" />
</svg>
`,O=e();function g([e,t,n]){e/=255,t/=255,n/=255;let r=Math.max(e,t,n),i=Math.min(e,t,n),a=(r+i)/2;if(r===i)return[0,0,a];let o=r-i,s=a>.5?o/(2-r-i):o/(r+i);return[(r===e?(t-n)/o+(t<n?6:0):r===t?(n-e)/o+2:(e-t)/o+4)*60,s,a]}function ne(e,t,n){if(e=(e%360+360)%360/360,t===0)return[n*255,n*255,n*255];let r=n<.5?n*(1+t):n+t-n*t,i=2*n-r,a=e=>(e<0&&(e+=1),e>1&&--e,e<1/6?i+(r-i)*6*e:e<.5?r:e<2/3?i+(r-i)*(2/3-e)*6:i);return[a(e+1/3)*255,a(e)*255,a(e-1/3)*255]}function A([e,t,n]){let r=Math.max(e,t,n);return[r===0?0:(r-Math.min(e,t,n))/r,r/255]}var j=e=>{let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4};function Q([e,t,n]){let r=j(e),i=j(t),a=j(n),o=(r*.4124+i*.3576+a*.1805)/.95047,s=r*.2126+i*.7152+a*.0722,c=(r*.0193+i*.1192+a*.9505)/1.08883,l=e=>e>.008856?Math.cbrt(e):7.787*e+16/116,u=l(o),d=l(s),f=l(c);return[116*d-16,500*(u-d),200*(d-f)]}function N(e,t){return Math.hypot(e[0]-t[0],e[1]-t[1],e[2]-t[2])}var P=e=>Q(s(e));function F(e,t){let n=c(e),r=c(t);return(Math.max(n,r)+.05)/(Math.min(n,r)+.05)}function I(e){let[t,n,r]=s(e);return(.299*t+.587*n+.114*r)/255}function re(e,t,n){let r=s(e),i=s(t);return l(r[0]+(i[0]-r[0])*n,r[1]+(i[1]-r[1])*n,r[2]+(i[2]-r[2])*n)}function L(e,t){let n=I(e);if(n<=t+1e-6)return e;let[r,i,a]=s(e),o=t/n;for(let e=o;e>0;e-=.004){let n=l(Math.floor(r*e),Math.floor(i*e),Math.floor(a*e));if(I(n)<=t+1e-6)return n}return`#000000`}function ie(e,t,n=1,r=1){let i=P(e),a=``,o=1/0;for(let e of x){if(F(e,t)<n||I(e)>r+1e-6)continue;let s=N(i,P(e));s<o&&(o=s,a=e)}if(a)return a;for(let e of x){let t=N(i,P(e));t<o&&(o=t,a=e)}return a}var ae=192;function oe(e,t=ae){let n=Math.min(1,t/Math.max(e.width,e.height));if(n===1)return e;let r=Math.max(1,Math.round(e.width*n)),i=Math.max(1,Math.round(e.height*n)),a=new Uint8ClampedArray(r*i*4);for(let t=0;t<i;t++){let i=Math.floor(t/n),o=Math.min(e.height,Math.floor((t+1)/n));for(let s=0;s<r;s++){let c=Math.floor(s/n),l=Math.min(e.width,Math.floor((s+1)/n)),u=0,d=0,f=0,p=0,m=0;for(let t=i;t<Math.max(o,i+1);t++)for(let n=c;n<Math.max(l,c+1);n++){let r=(t*e.width+n)*4;u+=e.data[r],d+=e.data[r+1],f+=e.data[r+2],p+=e.data[r+3],m++}let h=(t*r+s)*4;a[h]=u/m,a[h+1]=d/m,a[h+2]=f/m,a[h+3]=p/m}}return{data:a,width:r,height:i}}var se=(e,t)=>(.299*e[t]+.587*e[t+1]+.114*e[t+2])/255,ce=[{id:`running`,label:`Running goals`,sub:`Steps, weekly miles, race day`},{id:`minimal`,label:`Minimal & clean`,sub:`Just the time, done well`},{id:`data`,label:`All my data`,sub:`Heart rate, Body Battery, stress`},{id:`analog`,label:`Analog classic`,sub:`Hands, ticks, a real dial`},{id:`personal`,label:`Team / personal`,sub:`Your colors, your words`},{id:`sporty`,label:`Bold & sporty`,sub:`Big numbers, loud color`}],R={tempo:{running:1,sporty:.6,data:.4},modular:{data:1,sporty:.4},classic:{analog:1,minimal:.3},goals:{running:.8,sporty:.7,data:.4},summit:{running:.7,personal:.6},gameday:{personal:1,sporty:.7},chrono:{analog:.9,data:.6},minimal:{minimal:1},data:{data:1,running:.2},bold:{sporty:1,minimal:.5},contour:{analog:.8,minimal:.6},pixel:{personal:.6,minimal:.3},split:{sporty:.8,personal:.4,minimal:.3},aviator:{analog:.9,data:.2},race:{running:1,data:.7},serif:{minimal:.8,personal:.4},night:{minimal:.6}},le=[`tempo`,`modular`,`classic`];function ue(e,t,n=3){let r=e.filter(e=>e in R);if(!t.length){let e=le.filter(e=>r.includes(e));return[...e,...r.filter(t=>!e.includes(t))].slice(0,n)}let i=(e,n)=>{let r=R[e],i=0;for(let e of t)i+=(r[e]??0)*(n.has(e)?.55:1);return i},a=[],o=new Set;for(;a.length<Math.min(n,r.length);){let e=``,n=-1;for(let t of r){if(a.includes(t))continue;let s=i(t,o)-r.indexOf(t)*1e-4;s>n&&(n=s,e=t)}a.push(e);let s=R[e];for(let e of t)(s[e]??0)>=.6&&o.add(e)}return a}var z=[`color`,`track`,`minuteColor`,`secondColor`,`centerColor`,`majorColor`],de=new Set([`heart`,`heart-pulse`]),B=e=>e.type===`icon`&&de.has(e.icon??``),et=new Set([`time`,`date`,`text`,`data`,`icon`,`hands`,`gaugeDots`]);function V(e){let[,t]=g(s(e)),[,n]=A(s(e));return t>=.3&&n>=.08}var H=e=>g(s(e))[0],U=(e,t)=>{let n=Math.abs(e-t)%360;return Math.min(n,360-n)};function W(e){return!!e&&(e.accents.length>0||e.dark&&A(s(e.bg))[0]>=.25&&c(e.bg)>.003)}var G={red:[340,15],orange:[15,42],amber:[30,50],gold:[38,58],yellow:[45,65],lime:[65,95],green:[90,160],teal:[160,190],cyan:[175,200],blue:[195,250],purple:[250,290],violet:[250,290],pink:[290,340]},K=(e,[t,n])=>t<=n?e>=t&&e<=n:e>=t||e<=n,tt=/\b(turns?|goes|go|when|hit)\b/i,q=t(),J=[`fr265`,`fr965`,`fr165`,`fr255`,`fenix7`,`epix2pro47mm`,`venu3`,`vivoactive5`],nt=[`tempo`,`goals`,`classic`,`modular`],Y=[`Welcome`,`Your watch`,`Your current face`,`What matters`,`Your picks`],X=()=>typeof matchMedia<`u`&&matchMedia(`(prefers-reduced-motion: reduce)`).matches;function rt({design:e,device:t,time:n,className:r}){let a=O.useRef(null),o=v(),s=y(e,t);return O.useEffect(()=>{let r=a.current;r&&(r.width!==t.size&&(r.width=t.size,r.height=t.size),i(r.getContext(`2d`,{willReadFrequently:!0}),e,{device:t,env:u(n,e.settings.hour12!==`12`,e.settings.units!==`statute`),samples:S(),lowPower:!1,atlases:h,images:s}))},[e,t,n,o,s]),q.jsx(`canvas`,{ref:a,className:(r??``)+(t.display===`mip`?` mip`:``),"aria-hidden":!0})}function Z({device:e,faces:t,label:n}){let r=function(){let[e,t]=O.useState(()=>new Date);return O.useEffect(()=>{let e=setInterval(()=>t(new Date),1e3);return()=>clearInterval(e)},[]),e}();return q.jsxs(`div`,{className:`ob-watch`,role:`img`,"aria-label":n,children:[q.jsx(f,{device:e}),q.jsx(`div`,{className:`ob-screen`,children:t.map(t=>q.jsx(rt,{design:t.design,device:e,time:r,className:`ob-face`+(t.on?` on`:``)},t.key))})]})}var it=`a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]):not([hidden]), [tabindex]:not([tabindex="-1"])`;function n({initialDevice:e,onFinish:t}){let[n,i]=O.useState(0),[a,o]=O.useState(1),[s,c]=O.useState(e),[l,u]=O.useState(null),[d,f]=O.useState(null),[p,m]=O.useState([]),h=O.useRef(null),k=O.useRef(null),C=O.useId();O.useEffect(()=>_(`started`),[]);let b=()=>t({deviceId:s??void 0},`skipped`),x=e=>{o(e>n?1:-1),i(e)},S=()=>x(Math.min(Y.length-1,n+1)),v=()=>x(Math.max(0,n-1));O.useEffect(()=>{n===0?h.current?.querySelector(`.ob-primary`)?.focus():k.current?.focus()},[n]);let w=O.useRef(b);w.current=b,O.useEffect(()=>{let e=e=>{if(e.key===`Escape`){e.preventDefault(),e.stopPropagation(),w.current();return}if(e.key!==`Tab`)return;let t=h.current;if(!t)return;let n=[...t.querySelectorAll(it)].filter(e=>e.offsetParent!==null||e===document.activeElement);if(!n.length)return;let r=n[0],i=n[n.length-1];e.shiftKey&&(document.activeElement===r||!t.contains(document.activeElement))?(e.preventDefault(),i.focus()):e.shiftKey||document.activeElement!==i&&t.contains(document.activeElement)||(e.preventDefault(),r.focus())};window.addEventListener(`keydown`,e,!0);let t=document.body.style.overflow;return document.body.style.overflow=`hidden`,()=>{window.removeEventListener(`keydown`,e,!0),document.body.style.overflow=t}},[]);let y=T(s??`fr265`),E=(e,t)=>q.jsxs(`div`,{className:`ob-head`,children:[q.jsx(`h2`,{id:C,ref:k,tabIndex:-1,children:e}),t&&q.jsx(`p`,{children:t})]});return q.jsxs(`div`,{className:`ob`,ref:h,role:`dialog`,"aria-modal":`true`,"aria-labelledby":C,children:[q.jsxs(`header`,{className:`ob-top`,children:[q.jsxs(`span`,{className:`ob-brand`,children:[q.jsx(r,{size:22}),q.jsx(`span`,{children:`Dialed`})]}),q.jsx(`ol`,{className:`ob-dots`,"aria-label":`Step ${n+1} of ${Y.length}: ${Y[n]}`,children:Y.map((e,t)=>q.jsx(`li`,{className:t===n?`on`:t<n?`done`:``,"aria-hidden":!0},e))}),q.jsxs(`button`,{className:`ob-skip`,onClick:b,"aria-label":`Skip, take me to the editor`,children:[q.jsx(`span`,{className:`ob-skip-long`,children:`Skip, take me to the editor`}),q.jsx(`span`,{className:`ob-skip-short`,children:`Skip`})]})]}),q.jsxs(`main`,{className:`ob-body ob-step-`+n,"data-dir":a,children:[n===0&&q.jsx($,{titleId:C,onStart:S}),n===1&&q.jsxs(q.Fragment,{children:[E(`Which watch is yours?`,`Faces are drawn at your screen’s real size and colors. You can change it any time.`),q.jsx(at,{value:s,onPick:e=>{c(e),setTimeout(()=>x(2),X()?0:180)}})]}),n===2&&q.jsxs(q.Fragment,{children:[E(`Show us your current face`,`We’ll match your picks to its colors. A screenshot from the Garmin Connect app works great. Your photo never leaves this device.`),q.jsx(ct,{photo:d,palette:l,device:y,onResult:(e,t)=>{f(e),u(t)},onClear:()=>{f(null),u(null)},onNext:S})]}),n===3&&q.jsxs(q.Fragment,{children:[E(`What matters to you?`,`Pick any. We’ll find faces to start from.`),q.jsx(lt,{value:p,onChange:m,onNext:S})]}),n===4&&q.jsxs(q.Fragment,{children:[E(`Your picks`,`On your ${y.name}${W(l)?`, in your colors`:``}. Tap one to start; everything is editable.`),q.jsx(ut,{device:y,palette:l,chips:p,onUse:e=>t({design:e,deviceId:y.id},`done`)})]})]},n),n>0&&q.jsxs(`footer`,{className:`ob-foot`,children:[q.jsxs(`button`,{className:`ob-btn ghost`,onClick:v,children:[q.jsx(M,{svg:`
<svg
  class="lucide lucide-arrow-left"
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
  <path d="m12 19-7-7 7-7" />
  <path d="M19 12H5" />
</svg>
`}),` Back`]}),q.jsxs(`span`,{className:`ob-count`,"aria-hidden":!0,children:[n+1,` / `,Y.length]}),n===1&&q.jsxs(`button`,{className:`ob-btn primary`,disabled:!s,onClick:S,children:[`Continue `,q.jsx(M,{svg:`
<svg
  class="lucide lucide-arrow-right"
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
  <path d="m12 5 7 7-7 7" />
</svg>
`})]}),n===3&&q.jsxs(`button`,{className:`ob-btn primary`,onClick:S,children:[p.length?`Show my picks`:`Surprise me`,` `,q.jsx(M,{svg:`
<svg
  class="lucide lucide-arrow-right"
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
  <path d="m12 5 7 7-7 7" />
</svg>
`})]}),(n===2||n===4)&&q.jsx(`span`,{className:`ob-foot-gap`})]})]})}function $({titleId:e,onStart:t}){let n=O.useMemo(()=>nt.map(e=>C.find(t=>t.slug===e)).filter(Boolean).map(e=>e.design),[]),[r,i]=O.useState(0);O.useEffect(()=>{if(X())return;let e=setInterval(()=>i(e=>(e+1)%n.length),3200);return()=>clearInterval(e)},[n.length]);let a=T(`fr265`);return q.jsxs(`div`,{className:`ob-welcome`,children:[q.jsx(`div`,{className:`ob-hero-watch`,children:q.jsx(Z,{device:a,label:`A live ${n[r].name} face on a Forerunner 265`,faces:n.map((e,t)=>({key:e.name,design:e,on:t===r}))})}),q.jsxs(`div`,{className:`ob-welcome-copy`,children:[q.jsx(`h1`,{id:e,children:`Make your own Garmin watch face.`}),q.jsx(`p`,{className:`ob-lede`,children:`Free, no code.`}),q.jsxs(`button`,{className:`ob-btn primary big ob-primary`,onClick:t,children:[`Let’s make yours `,q.jsx(M,{svg:D})]}),q.jsx(`p`,{className:`ob-fine`,children:`About a minute. Works in your browser; no account.`})]})]})}function at({value:e,onPick:t}){let[n,r]=O.useState(``),[i,a]=O.useState(()=>!!e&&!J.includes(e)),o=e=>e.normalize(`NFKD`).replace(/[\u0300-\u036f]/g,``).toLowerCase(),s=o(n.trim()),c=J.map(T),l=m.filter(e=>!J.includes(e.id)),u=s?m.filter(e=>o(`${e.name} ${e.short} ${e.id} ${e.family}`).includes(s)||o(e.short.replace(/\s/g,``)).includes(s.replace(/\s/g,``))):i?[...c,...l]:c;return q.jsxs(`div`,{className:`ob-watches`,children:[q.jsxs(`label`,{className:`ob-search`,children:[q.jsx(M,{svg:w}),q.jsx(`input`,{type:`search`,placeholder:`Search, e.g. 955 or fenix`,value:n,onChange:e=>r(e.target.value),"aria-label":`Search watches`})]}),q.jsxs(`div`,{className:`ob-grid`,role:`listbox`,"aria-label":`Watches`,onKeyDown:d,children:[u.map(n=>q.jsxs(`button`,{"data-nav":!0,role:`option`,"aria-selected":e===n.id,className:`ob-card ob-dev`+(e===n.id?` on`:``),onClick:()=>t(n.id),children:[q.jsx(`span`,{className:`ob-mini`,children:q.jsx(p,{device:n})}),q.jsx(`span`,{className:`ob-dev-name`,children:n.short}),q.jsxs(`span`,{className:`ob-dev-spec`,children:[q.jsx(`span`,{className:`data`,children:n.size}),` `,q.jsx(`span`,{className:`ob-tag `+n.display,children:n.display===`amoled`?`AMOLED`:`MIP`})]}),e===n.id&&q.jsx(`span`,{className:`ob-check`,children:q.jsx(M,{svg:`
<svg
  class="lucide lucide-check"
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
  <path d="M20 6 9 17l-5-5" />
</svg>
`})})]},n.id)),!u.length&&q.jsxs(`p`,{className:`ob-empty`,children:[`No watch matches “`,n,`”. Dialed supports these `,m.length,` models today.`]})]}),!s&&!i&&q.jsxs(`button`,{className:`ob-btn ghost ob-more`,onClick:()=>a(!0),children:[`More watches (`,l.length,`) `,q.jsx(M,{svg:`
<svg
  class="lucide lucide-chevron-down"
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
  <path d="m6 9 6 6 6-6" />
</svg>
`})]}),q.jsx(`p`,{className:`ob-fine`,children:`AMOLED screens show millions of colors; MIP screens (always on, great in sun) show 64.`})]})}async function ot(e){let t=await createImageBitmap(e),n=Math.min(1,720/Math.max(t.width,t.height)),r=Math.max(1,Math.round(t.width*n)),i=Math.max(1,Math.round(t.height*n)),a=document.createElement(`canvas`);a.width=r,a.height=i;let o=a.getContext(`2d`,{willReadFrequently:!0});o.drawImage(t,0,0,r,i),t.close?.();let s=function(e){let t=oe(e),{width:n,height:r,data:i}=t,a=function(e){let{width:t,height:n,data:r}=e,i=t*n,a={cx:t/2,cy:n/2,r:Math.min(t,n)*.48},o=new Uint8Array(i);for(let e=0;e<i;e++)o[e]=+(r[e*4+3]>128&&se(r,e*4)<.24);let s=new Int32Array(i).fill(-1),c=[],l=-1,u=0,d=0;for(let e=0,r=0;e<i;e++){if(!o[e]||s[e]>=0)continue;let i=0,a=0;for(s[e]=r,c.push(e);c.length;){let e=c.pop();i++;let l=e%t,u=e/t|0;(l===0||u===0||l===t-1||u===n-1)&&a++;let d=[l>0?e-1:-1,l<t-1?e+1:-1,u>0?e-t:-1,u<n-1?e+t:-1];for(let e of d)e>=0&&o[e]&&s[e]<0&&(s[e]=r,c.push(e))}i>u&&(u=i,l=r,d=a),r++}if(l<0||u<i*.04||d>2*(t+n)*.25)return a;let f=new Uint8Array(i);for(let e=0;e<t;e++)for(let r of[0,n-1]){let n=r*t+e;s[n]!==l&&!f[n]&&(f[n]=1,c.push(n))}for(let e=0;e<n;e++)for(let n of[0,t-1]){let r=e*t+n;s[r]!==l&&!f[r]&&(f[r]=1,c.push(r))}for(;c.length;){let e=c.pop(),r=e%t,i=e/t|0,a=[r>0?e-1:-1,r<t-1?e+1:-1,i>0?e-t:-1,i<n-1?e+t:-1];for(let e of a)e>=0&&!f[e]&&s[e]!==l&&(f[e]=1,c.push(e))}let p=new Float32Array(i);for(let e=0;e<i;e++)p[e]=f[e]?0:1e9;let m=Math.SQRT2;for(let e=0;e<n;e++)for(let r=0;r<t;r++){let i=e*t+r;if(!p[i])continue;let a=p[i];(r===0||e===0||r===t-1||e===n-1)&&(a=Math.min(a,1)),r>0&&(a=Math.min(a,p[i-1]+1)),e>0&&(a=Math.min(a,p[i-t]+1)),r>0&&e>0&&(a=Math.min(a,p[i-t-1]+m)),r<t-1&&e>0&&(a=Math.min(a,p[i-t+1]+m)),p[i]=a}let h=0,k=t/2,_=n/2;for(let e=n-1;e>=0;e--)for(let r=t-1;r>=0;r--){let i=e*t+r;if(!p[i])continue;let a=p[i];r<t-1&&(a=Math.min(a,p[i+1]+1)),e<n-1&&(a=Math.min(a,p[i+t]+1)),r<t-1&&e<n-1&&(a=Math.min(a,p[i+t+1]+m)),r>0&&e<n-1&&(a=Math.min(a,p[i+t-1]+m)),p[i]=a,a>h&&(h=a,k=r,_=e)}return h<Math.min(t,n)*.12?a:{cx:k+.5,cy:_+.5,r:h}}(t),o=a.r*.94,s=[];for(let e=Math.max(0,Math.floor(a.cy-o));e<Math.min(r,Math.ceil(a.cy+o));e++)for(let t=Math.max(0,Math.floor(a.cx-o));t<Math.min(n,Math.ceil(a.cx+o));t++){if((t+.5-a.cx)**2+(e+.5-a.cy)**2>o*o)continue;let r=(e*n+t)*4;i[r+3]<128||s.push([i[r],i[r+1],i[r+2]])}let c={cx:a.cx/n,cy:a.cy/r,r:a.r/Math.min(n,r)};if(!s.length)return{bg:`#000000`,dark:!0,accents:[],circle:c};let u=new Map;for(let[e,t,n]of s){let r=e>>4<<8|t>>4<<4|n>>4,i=u.get(r)??{n:0,s:[0,0,0]};i.n++,i.s[0]+=e,i.s[1]+=t,i.s[2]+=n,u.set(r,i)}let d={n:0,s:[0,0,0]};for(let e of u.values())e.n>d.n&&(d=e);let f=[d.s[0]/d.n,d.s[1]/d.n,d.s[2]/d.n],p=l(...f),m=Q(f),h=(.299*f[0]+.587*f[1]+.114*f[2])/255<.35,k=[],_=[];for(let e of s){let[t,n]=A(e),r=Q(e);N(r,m)<14||(t>=.42&&n>=.3?k.push({rgb:e,lab:r,v:n}):t<.2&&n>.62&&_.push(e))}let C=[],T=Math.max(8,s.length*.0025),b;if(k.length>=T){let e=function(e,t){if(!e.length)return[];let n=[],r=e[0];for(let t of e)t.lab[1]**2+t.lab[2]**2>r.lab[1]**2+r.lab[2]**2&&(r=t);n.push(r.lab);let i=e.map(e=>N(e.lab,r.lab));for(;n.length<t;){let t=-1,r=10;for(let n=0;n<e.length;n++)i[n]>r&&(r=i[n],t=n);if(t<0)break;n.push(e[t].lab);for(let n=0;n<e.length;n++)i[n]=Math.min(i[n],N(e[n].lab,e[t].lab))}let a=n.map(e=>[...e]),o=new Int32Array(e.length);for(let t=0;t<12;t++){for(let t=0;t<e.length;t++){let n=0,r=1/0;for(let i=0;i<a.length;i++){let o=N(e[t].lab,a[i]);o<r&&(r=o,n=i)}o[t]=n}let t=a.map(()=>[0,0,0,0]);for(let n=0;n<e.length;n++){let r=t[o[n]];r[0]+=e[n].lab[0],r[1]+=e[n].lab[1],r[2]+=e[n].lab[2],r[3]++}a=a.map((e,n)=>t[n][3]?[t[n][0]/t[n][3],t[n][1]/t[n][3],t[n][2]/t[n][3]]:e)}let s=a.map(e=>({center:e,members:[]}));for(let t=0;t<e.length;t++)s[o[t]].members.push(e[t]);return o=new Int32Array,s.filter(e=>e.members.length)}(k,Math.min(6,k.length)).map(e=>({rgb:function(e){let t=[...e].sort((e,t)=>t.v-e.v),n=t.slice(0,Math.max(1,Math.ceil(t.length/2))),r=[0,0,0];for(let e of n)r[0]+=e.rgb[0],r[1]+=e.rgb[1],r[2]+=e.rgb[2];return[r[0]/n.length,r[1]/n.length,r[2]/n.length]}(e.members),n:e.members.length})).sort((e,t)=>t.n-e.n),t=[];for(let n of e){let[e]=g(n.rgb),[,r]=A(n.rgb),i=t.find(t=>{let[i]=g(t.rgb),[,a]=A(t.rgb),o=Math.min(Math.abs(e-i),360-Math.abs(e-i));return N(Q(n.rgb),Q(t.rgb))<20||o<16&&r<a*.8});i?i.n+=n.n:t.push({...n})}t.sort((e,t)=>t.n-e.n);for(let e of t)if(!(e.n<Math.max(T,k.length*.05))&&(C.push(l(...e.rgb)),C.length===3))break}if(_.length>=T){let e=[0,0,0];for(let t of _)e[0]+=t[0],e[1]+=t[1],e[2]+=t[2];b=l(e[0]/_.length,e[1]/_.length,e[2]/_.length)}return{bg:p,dark:h,accents:C,ink:b,circle:c}}({data:o.getImageData(0,0,r,i).data,width:r,height:i});return{url:a.toDataURL(`image/jpeg`,.85),palette:s}}function st({url:e,palette:t}){let n=O.useRef(null);return O.useEffect(()=>{let r=new Image;r.onload=()=>{let e=n.current;if(!e)return;e.width=r.width,e.height=r.height;let i=e.getContext(`2d`);i.drawImage(r,0,0);let a=Math.min(r.width,r.height),o=t.circle.cx*r.width,s=t.circle.cy*r.height,c=t.circle.r*a;i.fillStyle=`rgba(0,0,0,0.55)`,i.beginPath(),i.rect(0,0,r.width,r.height),i.arc(o,s,c,0,Math.PI*2,!0),i.fill(`evenodd`),i.strokeStyle=getComputedStyle(e).getPropertyValue(`--accent`).trim()||`white`,i.lineWidth=Math.max(2,a/160),i.setLineDash([a/60,a/90]),i.beginPath(),i.arc(o,s,c,0,Math.PI*2),i.stroke()},r.src=e},[e,t]),q.jsx(`canvas`,{ref:n,className:`ob-photo`,role:`img`,"aria-label":`Your photo, with the watch face we found circled`})}function ct({photo:e,palette:t,device:n,onResult:r,onClear:i,onNext:a}){let o=O.useRef(null),s=O.useRef(null),[c,l]=O.useState(!1),[u,d]=O.useState(``),[f,p]=O.useState(!1),m=async e=>{if(e){if(e.type&&!e.type.startsWith(`image/`))d(b(e));else{l(!0),d(``);try{let t=await ot(e);r(t.url,t.palette)}catch{d(b(e))}l(!1),o.current&&(o.current.value=``),s.current&&(s.current.value=``)}}},h=n.display===`mip`,k=t?[t.bg,...t.accents]:[];if(e&&t){let n=t.accents.length>0;return q.jsxs(`div`,{className:`ob-photo-result`,children:[q.jsxs(`div`,{className:`ob-photo-wrap`,children:[q.jsx(st,{url:e,palette:t}),q.jsx(`div`,{className:`ob-swatches`,"aria-label":`Colors we found`,children:k.map((e,t)=>q.jsx(`span`,{className:`ob-swatch`,style:{background:e},title:t===0?`Background ${e}`:`Accent ${e}`,children:q.jsxs(`span`,{className:`sr-only`,children:[t===0?`Background`:`Accent`,` `,e]})},e+t))})]}),q.jsx(`p`,{className:`ob-status`,role:`status`,children:n?`Found ${t.accents.length} accent color${t.accents.length>1?`s`:``} on a ${t.dark?`dark`:`light`} background.${h?` We’ll match them to your watch’s 64 colors.`:``}${t.dark?``:` Your picks keep a dark background: it’s easier to read and kinder to the battery.`}`:`No strong colors in this one, so your picks keep their own. You can change any color in the editor.`}),q.jsxs(`div`,{className:`ob-actions`,children:[q.jsxs(`button`,{className:`ob-btn primary big`,onClick:a,children:[n?`Use these colors`:`Continue`,` `,q.jsx(M,{svg:D})]}),q.jsxs(`button`,{className:`ob-btn big`,onClick:i,children:[q.jsx(M,{svg:E}),` Try another photo`]})]})]})}return q.jsxs(`div`,{className:`ob-drop`+(f?` over`:``),onDragOver:e=>{e.preventDefault(),p(!0)},onDragLeave:()=>p(!1),onDrop:e=>{e.preventDefault(),p(!1),m(e.dataTransfer.files[0])},children:[q.jsxs(`div`,{className:`ob-actions three`,children:[q.jsxs(`button`,{className:`ob-btn big ob-only-touch`,disabled:c,onClick:()=>o.current?.click(),children:[q.jsx(M,{svg:ee}),` Take a photo`]}),q.jsxs(`button`,{className:`ob-btn big`,disabled:c,onClick:()=>s.current?.click(),children:[q.jsx(M,{svg:te}),` `,c?`Reading colors…`:`Upload a screenshot`]}),q.jsxs(`button`,{className:`ob-btn big`,onClick:a,children:[`Skip this step `,q.jsx(M,{svg:D})]})]}),q.jsx(`p`,{className:`ob-fine ob-only-pointer`,children:`Or drop a picture anywhere here.`}),u&&q.jsx(`p`,{className:`ob-error`,role:`alert`,children:u}),q.jsx(`input`,{ref:o,type:`file`,accept:`image/*`,capture:`environment`,hidden:!0,onChange:e=>m(e.target.files?.[0])}),q.jsx(`input`,{ref:s,type:`file`,accept:`image/*`,hidden:!0,onChange:e=>m(e.target.files?.[0])})]})}function lt({value:e,onChange:t}){return q.jsx(`div`,{className:`ob-chips`,role:`group`,"aria-label":`What matters to you`,onKeyDown:d,children:ce.map(n=>{let r=e.includes(n.id);return q.jsxs(`button`,{"data-nav":!0,className:`ob-card ob-chip`+(r?` on`:``),"aria-pressed":r,onClick:()=>t(r?e.filter(e=>e!==n.id):[...e,n.id]),children:[q.jsxs(`span`,{className:`ob-chip-text`,children:[q.jsx(`span`,{className:`ob-chip-label`,children:n.label}),q.jsx(`span`,{className:`ob-chip-sub`,children:n.sub})]}),q.jsx(`span`,{className:`ob-tick`,"aria-hidden":!0,children:r&&q.jsx(M,{svg:`
<svg
  class="lucide lucide-check"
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
  <path d="M20 6 9 17l-5-5" />
</svg>
`})})]},n.id)})})}function ut({device:e,palette:t,chips:n,onUse:r}){let i=W(t),[u,f]=O.useState(!0),p=O.useMemo(()=>ue(C.map(e=>e.slug),n).map(n=>{let r=C.find(e=>e.slug===n),o=i?function(e,t,n){let r=n.display===`mip`,i=n.display===`amoled`,o=t.accents.filter(e=>/^#[0-9a-f]{6}$/i.test(e)).map(e=>function(e){let[t,n,r]=s(e),[i,a]=A([t,n,r]);if(a===0)return e;let o=Math.max(a,.92),c=Math.min(1,i*1.12),u=Math.max(t,n,r),d=Math.min(t,n,r),f=[t,n,r].map(e=>u===d?1:(e-d)/(u-d));return l(...f.map(e=>o*255*(1-c*(1-e))))}(e.toLowerCase())),u=e.bg.color,[,d]=A(s(t.bg));!e.bg.image&&I(u)<.04&&t.dark&&d>=.25&&I(t.bg)>.025&&(u=L(t.bg,.09)),r&&(u=a(u));let f=function(e){let t=new Map;for(let n of e.elements)if(!B(n))for(let e of z){let r=n[e];typeof r==`string`&&V(r)&&t.set(r,(t.get(r)??0)+(e===`color`?2:1))}let n=[],r=[...t.entries()].sort((e,t)=>I(t[0])-I(e[0]));for(let[e,t]of r){let r=H(e),i=n.find(e=>e.hues.some(e=>U(e,r)<22));i?(i.members.set(e,t),i.weight+=t,i.hues.push(r)):n.push({hues:[r],weight:t,members:new Map([[e,t]]),primary:e})}for(let e of n){let t=e.primary,n=-1;for(let[r,i]of e.members)I(r)>=.2&&i>n&&(n=i,t=r);e.primary=t}return n.sort((e,t)=>t.weight-e.weight)}(e),p=new Map;o.length&&f.forEach((e,t)=>{let n=o[t%o.length],r=Math.max(.02,I(e.primary));for(let t of e.members.keys()){let e=I(t);e<r*.6?p.set(t,{target:L(n,Math.max(.03,I(n)*(e/r))),dark:!0}):p.set(t,{target:n,dark:!1})}});let m=(e,t,n)=>{let o=p.get(e);if(!o)return r?a(e):e;let d=et.has(t.type)&&n!==`track`,f=F(e,u),m=d?o.dark?Math.min(3,f):3:o.dark?1.15:1.5,h=function(e,t,n){if(F(e,t)>=n)return e;let[r,i,a]=g(s(e)),o=c(t)<.4;for(let e=1;e<=40;e++){let[s,c,u]=ne(r,i,o?a+(1-a)*e/40:a*(1-e/40)),d=l(s,c,u);if(F(d,t)>=n)return d}return o?`#ffffff`:`#000000`}(o.target,u,m);if(i&&t.aod!==`hide`){let t=I(e),n=Math.min(m,f),r=L(h,t);for(let i=.1;F(r,u)<n-.001&&i<=1.001;i+=.1)r=L(re(h,e,i),t);h=r}return r&&(h=U(H(o.target),H(e))<25&&F(a(e),u)>=Math.min(m,f)-.001?a(e):ie(h,u,Math.min(m,Math.max(1.15,F(a(e),u))))),h},h=e.elements.map(e=>{if(B(e)){let t=e.color;return r&&t?{...e,color:a(t)}:e}let t={...e};for(let n of z){let r=e[n];typeof r==`string`&&r.startsWith(`#`)&&(t[n]=m(r.toLowerCase(),e,n))}return e.rules?.length&&(t.rules=e.rules.map(e=>({...e,color:r?a(e.color):e.color}))),t});return{...e,bg:{...e.bg,color:u},elements:h}}(r.design,t,e):r.design;return{slug:n,original:r.design,yours:o}}),[n,t,e,i]);return q.jsxs(`div`,{className:`ob-picks-wrap`,children:[i&&q.jsx(o,{label:`Colors`,size:`lg`,className:`ob-colors`,value:u?`mine`:`orig`,onChange:e=>f(e===`mine`),options:[{value:`mine`,label:`Your colors`},{value:`orig`,label:`Original`}]}),q.jsx(`div`,{className:`ob-picks`,onKeyDown:d,children:p.map((t,n)=>{let a=u?t.yours:t.original,o=u&&i?function(e,t){if(!e)return e;let{base:n,rules:r}=function(e){let t=[],n=[];for(let r of e.elements){for(let e of z){let n=r[e];typeof n==`string`&&n.startsWith(`#`)&&V(n)&&t.push({hue:H(n),n:e===`color`?2:1})}for(let e of r.rules??[])V(e.color)&&n.push(H(e.color))}return{base:t,rules:n}}(t),i=n.reduce((e,t)=>e+t.n,0)||1,a=(e,t)=>{let a=G[e.toLowerCase()];return tt.test(t)?r.some(e=>K(e,a))||n.some(e=>K(e.hue,a)):n.filter(e=>K(e.hue,a)).reduce((e,t)=>e+t.n,0)/i>=.34},o=Object.keys(G).join(`|`);return e.split(/(?<=[.,;:])/).map(e=>{let t=t=>!a(t,e);return e.replace(RegExp(`\\b(on|in) (${o})\\b`,`gi`),(e,n,r)=>t(r)?`${n} your accent color`:e).replace(RegExp(`\\b(all) (${o})\\b`,`gi`),(e,n,r)=>t(r)?`${n} one color`:e).replace(RegExp(`\\b(${o}) (?=[a-z])`,`gi`),(e,n)=>t(n)?``:e)}).join(``).replace(/(^|\. )([a-z])/g,(e,t,n)=>t+n.toUpperCase())}(t.original.description,t.yours):t.original.description;return q.jsxs(`button`,{"data-nav":!0,className:`ob-card ob-pick`,onClick:()=>r({...structuredClone(a),id:k()}),"aria-label":`Use ${a.name}: ${o??``}`,children:[n===0&&q.jsx(`span`,{className:`ob-best`,children:`Best match`}),q.jsx(Z,{device:e,label:`${a.name} on ${e.name}`,faces:[{key:`f`,design:a,on:!0}]}),q.jsx(`span`,{className:`ob-pick-name`,children:a.name}),q.jsx(`span`,{className:`ob-pick-desc`,children:o}),q.jsxs(`span`,{className:`ob-btn primary ob-use`,"aria-hidden":!0,children:[`Use this `,q.jsx(M,{svg:D})]})]},t.slug)})})]})}export{n as Onboarding};