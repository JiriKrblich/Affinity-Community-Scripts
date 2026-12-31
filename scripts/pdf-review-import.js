// name: PDF Review Import
// version: 1.1.1
// author: JiriKrblich
// description: Import PDF comments, track review status and update editable layers on pages and artboards.
'use strict';
(function () {
  var pdfCore=(()=>{var Zt=Object.defineProperty;var io=Object.getOwnPropertyDescriptor;var so=Object.getOwnPropertyNames;var ao=Object.prototype.hasOwnProperty;var co=(i,e,t)=>e in i?Zt(i,e,{enumerable:!0,configurable:!0,writable:!0,value:t}):i[e]=t;var uo=(i,e)=>{for(var t in e)Zt(i,t,{get:e[t],enumerable:!0})},fo=(i,e,t,r)=>{if(e&&typeof e=="object"||typeof e=="function")for(let n of so(e))!ao.call(i,n)&&n!==t&&Zt(i,n,{get:()=>e[n],enumerable:!(r=io(e,n))||r.enumerable});return i};var lo=i=>fo(Zt({},"__esModule",{value:!0}),i);var u=(i,e,t)=>co(i,typeof e!="symbol"?e+"":e,t);var Wo={};uo(Wo,{Name:()=>a,Parser:()=>oo});var hn="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",mo=new Uint8Array(256);for(let i=0;i<hn.length;i++)mo[hn.charCodeAt(i)]=i;var b=i=>i.charCodeAt(0);var $e=(i,e)=>W(i.toString(16),e,"0").toUpperCase(),Qt=i=>$e(i,2),H=i=>String.fromCharCode(i),xn=i=>H(parseInt(i,16)),W=(i,e,t)=>{let r="";for(let n=0,o=e-i.length;n<o;n++)r+=t;return r+i},R=(i,e,t)=>{let r=i.length;for(let n=0;n<r;n++)e[t++]=i.charCodeAt(n);return r};var po=/^D:(\d\d\d\d)(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?([+\-Z])?(\d\d)?'?(\d\d)?'?$/,Jt=i=>{let e=i.match(po);if(!e)return;let[,t,r="01",n="01",o="00",c="00",f="00",m="Z",l="00",p="00"]=e,P=m==="Z"?"Z":`${m}${l}:${p}`;return new Date(`${t}-${r}-${n}T${o}:${c}:${f}${P}`)},yn=(i,e)=>{let t=0,r;for(;t<i.length;){let n=i.substring(t).match(e);if(!n)return{match:r,pos:t};r=n,t+=(n.index??0)+n[0].length}return{match:r,pos:t}};var Ve=i=>{if(i instanceof Uint8Array)return i;let e=i.length,t=new Uint8Array(e);for(let r=0;r<e;r++)t[r]=i.charCodeAt(r);return t};var Yt=i=>{let e="";for(let t=0,r=i.length;t<r;t++)e+=H(i[t]);return e};var _t=()=>new Promise(i=>{setTimeout(()=>i(),0)});var Dn=(i,e=!0)=>{let t=[];e&&t.push(65279);for(let r=0,n=i.length;r<n;){let o=i.codePointAt(r);if(o<65536)t.push(o),r+=1;else if(o<1114112)t.push(ho(o),xo(o)),r+=2;else throw new Error(`Invalid code point: 0x${Qt(o)}`)}return new Uint16Array(t)};var ho=i=>Math.floor((i-65536)/1024)+55296,xo=i=>(i-65536)%1024+56320;var vt="\uFFFD".codePointAt(0),te=(i,e=!0)=>{if(i.length<=1)return String.fromCodePoint(vt);let t=e?bo(i):"BigEndian",r=e?2:0,n=[];for(;i.length-r>=2;){let o=gn(i[r++],i[r++],t);if(yo(o))if(i.length-r<2)n.push(vt);else{let c=gn(i[r++],i[r++],t);bn(c)?n.push(o,c):n.push(vt)}else bn(o)?(r+=2,n.push(vt)):n.push(o)}return r<i.length&&n.push(vt),String.fromCodePoint(...n)},yo=i=>i>=55296&&i<=56319,bn=i=>i>=56320&&i<=57343,gn=(i,e,t)=>{if(t==="LittleEndian")return e<<8|i;if(t==="BigEndian")return i<<8|e;throw new Error(`Invalid byteOrder: ${t}`)},bo=i=>Pn(i)?"BigEndian":Fn(i)?"LittleEndian":"BigEndian",Pn=i=>i[0]===254&&i[1]===255,Fn=i=>i[0]===255&&i[1]===254,ee=i=>Pn(i)||Fn(i);var Sn=i=>{let e=String(i);if(Math.abs(i)<1){let t=parseInt(i.toString().split("e-")[1]);if(t){let r=i<0;r&&(i*=-1),i*=Math.pow(10,t-1),e="0."+new Array(t).join("0")+i.toString().substring(2),r&&(e="-"+e)}}else{let t=parseInt(i.toString().split("+")[1]);t>20&&(t-=20,i/=Math.pow(10,t),e=i.toString()+new Array(t+1).join("0"))}return e};var go={},Ge=i=>Object.keys(i).map(e=>i[e]),ri=Ge(go);var O=i=>`\`${i}\``,Do=i=>`'${i}'`,wn=i=>{let e=typeof i;return e==="string"?Do(i):e==="undefined"?O(i):i},Po=(i,e,t)=>{let r=new Array(t.length);for(let o=0,c=t.length;o<c;o++){let f=t[o];r[o]=wn(f)}let n=r.join(" or ");return`${O(e)} must be one of ${n}, but was actually ${wn(i)}`},Ct=(i,e,t)=>{Array.isArray(t)||(t=Ge(t));for(let r=0,n=t.length;r<n;r++)if(i===t[r])return;throw new TypeError(Po(i,e,t))};var Fo=i=>i===null?"null":i===void 0?"undefined":typeof i=="string"?"string":isNaN(i)?"NaN":typeof i=="number"?"number":typeof i=="boolean"?"boolean":typeof i=="symbol"?"symbol":typeof i=="bigint"?"bigint":i.constructor&&i.constructor.name?i.constructor.name:i.name?i.name:i.constructor?String(i.constructor):String(i),So=(i,e)=>e==="null"?i===null:e==="undefined"?i===void 0:e==="string"?typeof i=="string":e==="number"?typeof i=="number"&&!isNaN(i):e==="boolean"?typeof i=="boolean":e==="symbol"?typeof i=="symbol":e==="bigint"?typeof i=="bigint":e===Date?i instanceof Date:e===Array?i instanceof Array:e===Uint8Array?i instanceof Uint8Array:e===ArrayBuffer?i instanceof ArrayBuffer:e===Function?i instanceof Function:i instanceof e[0],wo=(i,e,t)=>{let r=new Array(t.length);for(let o=0,c=t.length;o<c;o++){let f=t[o];f==="null"&&(r[o]=O("null")),f==="undefined"&&(r[o]=O("undefined")),f==="string"?r[o]=O("string"):f==="number"?r[o]=O("number"):f==="boolean"?r[o]=O("boolean"):f==="symbol"?r[o]=O("symbol"):f==="bigint"?r[o]=O("bigint"):f===Array?r[o]=O("Array"):f===Uint8Array?r[o]=O("Uint8Array"):f===ArrayBuffer?r[o]=O("ArrayBuffer"):r[o]=O(f[1])}let n=r.join(" or ");return`${O(e)} must be of type ${n}, but was actually of type ${O(Fo(i))}`},re=(i,e,t)=>{for(let r=0,n=t.length;r<n;r++)if(So(i,t[r]))return;throw new TypeError(wo(i,e,t))};var kn=(i,e,t)=>{for(let r=0,n=i.length;r<n;r++)re(i[r],e,t)},An=(i,e,t,r)=>{if(re(i,e,["number"]),re(t,"min",["number"]),re(r,"max",["number"]),r=Math.max(t,r),i<t||i>r)throw new Error(`${O(e)} must be at least ${t} and at most ${r}, but was actually ${i}`)};var Bn=(i,e)=>{if(!Number.isInteger(i))throw new Error(`${O(e)} must be an integer, but was actually ${i}`)};var D=new Uint16Array(256);for(let i=0;i<256;i++)D[i]=i;D[22]=b("");D[24]=b("\u02D8");D[25]=b("\u02C7");D[26]=b("\u02C6");D[27]=b("\u02D9");D[28]=b("\u02DD");D[29]=b("\u02DB");D[30]=b("\u02DA");D[31]=b("\u02DC");D[127]=b("\uFFFD");D[128]=b("\u2022");D[129]=b("\u2020");D[130]=b("\u2021");D[131]=b("\u2026");D[132]=b("\u2014");D[133]=b("\u2013");D[134]=b("\u0192");D[135]=b("\u2044");D[136]=b("\u2039");D[137]=b("\u203A");D[138]=b("\u2212");D[139]=b("\u2030");D[140]=b("\u201E");D[141]=b("\u201C");D[142]=b("\u201D");D[143]=b("\u2018");D[144]=b("\u2019");D[145]=b("\u201A");D[146]=b("\u2122");D[147]=b("\uFB01");D[148]=b("\uFB02");D[149]=b("\u0141");D[150]=b("\u0152");D[151]=b("\u0160");D[152]=b("\u0178");D[153]=b("\u017D");D[154]=b("\u0131");D[155]=b("\u0142");D[156]=b("\u0153");D[157]=b("\u0161");D[158]=b("\u017E");D[159]=b("\uFFFD");D[160]=b("\u20AC");D[173]=b("\uFFFD");var ne=i=>{let e=new Array(i.length);for(let t=0,r=i.length;t<r;t++)e[t]=D[i[t]];return String.fromCodePoint(...e)};var oe=class oe{constructor(e){u(this,"populate");u(this,"value");this.populate=e,this.value=void 0}getValue(){return this.value}access(){return this.value||(this.value=this.populate()),this.value}invalidate(){this.value=void 0}};u(oe,"populatedBy",e=>new oe(e));var Xe=oe,qe=Xe;var M=class extends Error{constructor(e,t){let r=`Method ${e}.${t}() not implemented`;super(r)}},Y=class extends Error{constructor(e){let t=`Cannot construct ${e} - it has a private constructor`;super(t)}},ct=class extends Error{constructor(e,t){let r=c=>c?.name??c?.constructor?.name,o=`Expected instance of ${(Array.isArray(e)?e.map(r):[r(e)]).join(" or ")}, but got instance of ${t&&r(t)}`;super(o)}},ie=class extends Error{constructor(e){let t=`${e} stream encoding not supported`;super(t)}},_=class extends Error{constructor(e,t){let r=`Cannot call ${e}.${t}() more than once`;super(r)}};var se=class extends Error{constructor(e){let t=`Attempted to convert PDFArray with ${e} elements to rectangle, but must have exactly 4 elements.`;super(t)}},pt=class extends Error{constructor(e){let t=`Attempted to convert "${e}" to a date, but it does not match the PDF date string format.`;super(t)}},jt=class extends Error{constructor(e,t){let r=`Invalid targetIndex specified: targetIndex=${e} must be less than Count=${t}`;super(r)}},It=class extends Error{constructor(e,t){let r=`Failed to ${t} at targetIndex=${e} due to corrupt page tree: It is likely that one or more 'Count' entries are invalid`;super(r)}},tt=class extends Error{constructor(e,t,r){let n=`index should be at least ${t} and at most ${r}, but was actually ${e}`;super(n)}},et=class extends Error{constructor(){super("Attempted to set invalid field value")}},ae=class extends Error{constructor(){super("Attempted to select multiple values for single-select field")}},ce=class extends Error{constructor(e){let t=`No /DA (default appearance) entry found for field: ${e}`;super(t)}},ue=class extends Error{constructor(e){let t=`No Tf operator found for DA of field: ${e}`;super(t)}},Ot=class extends Error{constructor(e,t){let r=`Failed to parse number (line:${e.line} col:${e.column} offset=${e.offset}): "${t}"`;super(r)}},G=class extends Error{constructor(e,t){let r=`Failed to parse PDF document (line:${e.line} col:${e.column} offset=${e.offset}): ${t}`;super(r)}},fe=class extends G{constructor(e,t,r){let n=`Expected next byte to be ${t} but it was actually ${r}`;super(e,n)}},de=class extends G{constructor(e,t){let r=`Failed to parse PDF object starting with the following byte: ${t}`;super(e,r)}},le=class extends G{constructor(e){super(e,"Failed to parse invalid PDF object")}},me=class extends G{constructor(e){super(e,"Failed to parse PDF stream")}},pe=class extends G{constructor(e){super(e,"Failed to parse PDF literal string due to unbalanced parenthesis")}},he=class extends G{constructor(e){super(e,"Parser stalled")}},xe=class extends G{constructor(e){super(e,"No PDF header found")}},ye=class extends G{constructor(e,t){let r=`Did not find expected keyword '${Yt(t)}'`;super(e,r)}};var Ze=class{clone(e){throw new M(this.constructor.name,"clone")}toString(){throw new M(this.constructor.name,"toString")}sizeInBytes(){throw new M(this.constructor.name,"sizeInBytes")}copyBytesInto(e,t){throw new M(this.constructor.name,"copyBytesInto")}},k=Ze;var Rn={},Nn=new Map,be=class be extends k{constructor(t,r,n){if(t!==Rn)throw new Y("PDFRef");super();u(this,"objectNumber");u(this,"generationNumber");u(this,"tag");this.objectNumber=r,this.generationNumber=n,this.tag=`${r} ${n} R`}clone(){return this}toString(){return this.tag}sizeInBytes(){return this.tag.length}copyBytesInto(t,r){return r+=R(this.tag,t,r),this.tag.length}};u(be,"of",(t,r=0)=>{let n=`${t} ${r} R`,o=Nn.get(n);return o||(o=new be(Rn,t,r),Nn.set(n,o)),o});var Qe=be,B=Qe;var Tn=(d=>(d[d.Null=0]="Null",d[d.Backspace=8]="Backspace",d[d.Tab=9]="Tab",d[d.Newline=10]="Newline",d[d.FormFeed=12]="FormFeed",d[d.CarriageReturn=13]="CarriageReturn",d[d.Space=32]="Space",d[d.ExclamationPoint=33]="ExclamationPoint",d[d.Hash=35]="Hash",d[d.Percent=37]="Percent",d[d.LeftParen=40]="LeftParen",d[d.RightParen=41]="RightParen",d[d.Plus=43]="Plus",d[d.Minus=45]="Minus",d[d.Dash=45]="Dash",d[d.Period=46]="Period",d[d.ForwardSlash=47]="ForwardSlash",d[d.Zero=48]="Zero",d[d.One=49]="One",d[d.Two=50]="Two",d[d.Three=51]="Three",d[d.Four=52]="Four",d[d.Five=53]="Five",d[d.Six=54]="Six",d[d.Seven=55]="Seven",d[d.Eight=56]="Eight",d[d.Nine=57]="Nine",d[d.LessThan=60]="LessThan",d[d.GreaterThan=62]="GreaterThan",d[d.A=65]="A",d[d.D=68]="D",d[d.E=69]="E",d[d.F=70]="F",d[d.O=79]="O",d[d.P=80]="P",d[d.R=82]="R",d[d.LeftSquareBracket=91]="LeftSquareBracket",d[d.BackSlash=92]="BackSlash",d[d.RightSquareBracket=93]="RightSquareBracket",d[d.a=97]="a",d[d.b=98]="b",d[d.d=100]="d",d[d.e=101]="e",d[d.f=102]="f",d[d.i=105]="i",d[d.j=106]="j",d[d.l=108]="l",d[d.m=109]="m",d[d.n=110]="n",d[d.o=111]="o",d[d.r=114]="r",d[d.s=115]="s",d[d.t=116]="t",d[d.u=117]="u",d[d.x=120]="x",d[d.LeftCurly=123]="LeftCurly",d[d.RightCurly=125]="RightCurly",d[d.Tilde=126]="Tilde",d))(Tn||{}),s=Tn;var ht=class ht{constructor(e){u(this,"subsections");u(this,"chunkIdx");u(this,"chunkLength");this.subsections=e?[[e]]:[],this.chunkIdx=0,this.chunkLength=e?1:0}addEntry(e,t){this.append({ref:e,offset:t,deleted:!1})}addDeletedEntry(e,t){this.append({ref:e,offset:t,deleted:!0})}toString(){let e=`xref
`;for(let t=0,r=this.subsections.length;t<r;t++){let n=this.subsections[t];e+=`${n[0].ref.objectNumber} ${n.length}
`;for(let o=0,c=n.length;o<c;o++){let f=n[o];e+=W(String(f.offset),10,"0"),e+=" ",e+=W(String(f.ref.generationNumber),5,"0"),e+=" ",e+=f.deleted?"f":"n",e+=` 
`}}return e}sizeInBytes(){let e=5;for(let t=0,r=this.subsections.length;t<r;t++){let n=this.subsections[t],o=n.length,[c]=n;e+=2,e+=String(c.ref.objectNumber).length,e+=String(o).length,e+=20*o}return e}copyBytesInto(e,t){let r=t;return e[t++]=s.x,e[t++]=s.r,e[t++]=s.e,e[t++]=s.f,e[t++]=s.Newline,t+=this.copySubsectionsIntoBuffer(this.subsections,e,t),t-r}copySubsectionsIntoBuffer(e,t,r){let n=r,o=e.length;for(let c=0;c<o;c++){let f=this.subsections[c],m=String(f[0].ref.objectNumber);r+=R(m,t,r),t[r++]=s.Space;let l=String(f.length);r+=R(l,t,r),t[r++]=s.Newline,r+=this.copyEntriesIntoBuffer(f,t,r)}return r-n}copyEntriesIntoBuffer(e,t,r){let n=e.length;for(let o=0;o<n;o++){let c=e[o],f=W(String(c.offset),10,"0");r+=R(f,t,r),t[r++]=s.Space;let m=W(String(c.ref.generationNumber),5,"0");r+=R(m,t,r),t[r++]=s.Space,t[r++]=c.deleted?s.f:s.n,t[r++]=s.Space,t[r++]=s.Newline}return 20*n}append(e){if(this.chunkLength===0){this.subsections.push([e]),this.chunkIdx=0,this.chunkLength=1;return}let t=this.subsections[this.chunkIdx],r=t[this.chunkLength-1];e.ref.objectNumber-r.ref.objectNumber>1?(this.subsections.push([e]),this.chunkIdx+=1,this.chunkLength=1):(t.push(e),this.chunkLength+=1)}};u(ht,"create",()=>new ht({ref:B.of(0,65535),offset:0,deleted:!0})),u(ht,"createEmpty",()=>new ht);var Je=ht,vn=Je;var ge=class ge{constructor(e,t){u(this,"major");u(this,"minor");this.major=String(e),this.minor=String(t)}toString(){let e=H(129);return`%PDF-${this.major}.${this.minor}
%${e}${e}${e}${e}`}sizeInBytes(){return 12+this.major.length+this.minor.length}copyBytesInto(e,t){let r=t;return e[t++]=s.Percent,e[t++]=s.P,e[t++]=s.D,e[t++]=s.F,e[t++]=s.Dash,t+=R(this.major,e,t),e[t++]=s.Period,t+=R(this.minor,e,t),e[t++]=s.Newline,e[t++]=s.Percent,e[t++]=129,e[t++]=129,e[t++]=129,e[t++]=129,t-r}};u(ge,"forVersion",(e,t)=>new ge(e,t));var Ye=ge,De=Ye;var Pe=class Pe{constructor(e){u(this,"lastXRefOffset");this.lastXRefOffset=String(e)}toString(){return`startxref
${this.lastXRefOffset}
%%EOF`}sizeInBytes(){return 16+this.lastXRefOffset.length}copyBytesInto(e,t){let r=t;return e[t++]=s.s,e[t++]=s.t,e[t++]=s.a,e[t++]=s.r,e[t++]=s.t,e[t++]=s.x,e[t++]=s.r,e[t++]=s.e,e[t++]=s.f,e[t++]=s.Newline,t+=R(this.lastXRefOffset,e,t),e[t++]=s.Newline,e[t++]=s.Percent,e[t++]=s.Percent,e[t++]=s.E,e[t++]=s.O,e[t++]=s.F,t-r}};u(Pe,"forLastCrossRefSectionOffset",e=>new Pe(e));var _e=Pe,Cn=_e;var K=new Uint8Array(256);K[s.LeftParen]=1;K[s.RightParen]=1;K[s.LessThan]=1;K[s.GreaterThan]=1;K[s.LeftSquareBracket]=1;K[s.RightSquareBracket]=1;K[s.LeftCurly]=1;K[s.RightCurly]=1;K[s.ForwardSlash]=1;K[s.Percent]=1;var $=new Uint8Array(256);$[s.Null]=1;$[s.Tab]=1;$[s.Newline]=1;$[s.FormFeed]=1;$[s.CarriageReturn]=1;$[s.Space]=1;var Fe=new Uint8Array(256);for(let i=0,e=256;i<e;i++)Fe[i]=$[i]||K[i]?1:0;Fe[s.Hash]=1;var ko=i=>i.replace(/#([\dABCDEF]{2})/g,(e,t)=>xn(t)),Ao=i=>i>=s.ExclamationPoint&&i<=s.Tilde&&!Fe[i],jn={},In=new Map,x=class x extends k{constructor(t,r){if(t!==jn)throw new Y("PDFName");super();u(this,"encodedName");let n="/";for(let o=0,c=r.length;o<c;o++){let f=r[o],m=b(f);n+=Ao(m)?f:`#${Qt(m)}`}this.encodedName=n}asBytes(){let t=[],r="",n=!1,o=c=>{c!==void 0&&t.push(c),n=!1};for(let c=1,f=this.encodedName.length;c<f;c++){let m=this.encodedName[c],l=b(m),p=this.encodedName[c+1];n?l>=s.Zero&&l<=s.Nine||l>=s.a&&l<=s.f||l>=s.A&&l<=s.F?(r+=m,(r.length===2||!(p>="0"&&p<="9"||p>="a"&&p<="f"||p>="A"&&p<="F"))&&(o(parseInt(r,16)),r="")):o(l):l===s.Hash?n=!0:o(l)}return new Uint8Array(t)}decodeText(){let t=this.asBytes();return String.fromCharCode(...Array.from(t))}asString(){return this.encodedName}value(){return this.encodedName}clone(){return this}toString(){return this.encodedName}sizeInBytes(){return this.encodedName.length}copyBytesInto(t,r){return r+=R(this.encodedName,t,r),this.encodedName.length}};u(x,"of",t=>{let r=ko(t),n=In.get(r);return n||(n=new x(jn,r),In.set(r,n)),n}),u(x,"Length",x.of("Length")),u(x,"FlateDecode",x.of("FlateDecode")),u(x,"Resources",x.of("Resources")),u(x,"Font",x.of("Font")),u(x,"XObject",x.of("XObject")),u(x,"ExtGState",x.of("ExtGState")),u(x,"Contents",x.of("Contents")),u(x,"Type",x.of("Type")),u(x,"Parent",x.of("Parent")),u(x,"MediaBox",x.of("MediaBox")),u(x,"Page",x.of("Page")),u(x,"Annots",x.of("Annots")),u(x,"TrimBox",x.of("TrimBox")),u(x,"ArtBox",x.of("ArtBox")),u(x,"BleedBox",x.of("BleedBox")),u(x,"CropBox",x.of("CropBox")),u(x,"Rotate",x.of("Rotate")),u(x,"Title",x.of("Title")),u(x,"Author",x.of("Author")),u(x,"Subject",x.of("Subject")),u(x,"Creator",x.of("Creator")),u(x,"Keywords",x.of("Keywords")),u(x,"Producer",x.of("Producer")),u(x,"CreationDate",x.of("CreationDate")),u(x,"ModDate",x.of("ModDate"));var tr=x,a=tr;var er=class extends k{asNull(){return null}clone(){return this}toString(){return"null"}sizeInBytes(){return 4}copyBytesInto(e,t){return e[t++]=s.n,e[t++]=s.u,e[t++]=s.l,e[t++]=s.l,4}},E=new er;var ut=class ut extends k{constructor(t,r){super();u(this,"context");u(this,"dict");this.dict=t,this.context=r}keys(){return Array.from(this.dict.keys())}values(){return Array.from(this.dict.values())}entries(){return Array.from(this.dict.entries())}set(t,r){this.dict.set(t,r)}get(t,r=!1){let n=this.dict.get(t);if(!(n===E&&!r))return n}has(t){let r=this.dict.get(t);return r!==void 0&&r!==E}lookupMaybe(t,...r){let n=r.includes(E),o=this.context.lookupMaybe(this.get(t,n),...r);if(!(o===E&&!n))return o}lookup(t,...r){let n=r.includes(E),o=this.context.lookup(this.get(t,n),...r);if(!(o===E&&!n))return o}delete(t){return this.dict.delete(t)}asMap(){return new Map(this.dict)}uniqueKey(t=""){let r=this.keys(),n=a.of(this.context.addRandomSuffix(t,10));for(;r.includes(n);)n=a.of(this.context.addRandomSuffix(t,10));return n}clone(t){let r=ut.withContext(t||this.context),n=this.entries();for(let o=0,c=n.length;o<c;o++){let[f,m]=n[o];r.set(f,m)}return r}toString(){let t=`<<
`,r=this.entries();for(let n=0,o=r.length;n<o;n++){let[c,f]=r[n];t+=c.toString()+" "+f.toString()+`
`}return t+=">>",t}sizeInBytes(){let t=5,r=this.entries();for(let n=0,o=r.length;n<o;n++){let[c,f]=r[n];t+=c.sizeInBytes()+f.sizeInBytes()+2}return t}copyBytesInto(t,r){let n=r;t[r++]=s.LessThan,t[r++]=s.LessThan,t[r++]=s.Newline;let o=this.entries();for(let c=0,f=o.length;c<f;c++){let[m,l]=o[c];r+=m.copyBytesInto(t,r),t[r++]=s.Space,r+=l.copyBytesInto(t,r),t[r++]=s.Newline}return t[r++]=s.GreaterThan,t[r++]=s.GreaterThan,r-n}};u(ut,"withContext",t=>new ut(new Map,t)),u(ut,"fromMapWithContext",(t,r)=>new ut(t,r));var rr=ut,g=rr;var Et=class Et extends k{constructor(t){super();u(this,"data");this.data=t}clone(){return Et.of(this.data.slice())}toString(){return`PDFInvalidObject(${this.data.length} bytes)`}sizeInBytes(){return this.data.length}copyBytesInto(t,r){let n=this.data.length;for(let o=0;o<n;o++)t[r++]=this.data[o];return n}};u(Et,"of",t=>new Et(t));var nr=Et,On=nr;var Lt=class Lt extends k{constructor(t){super();u(this,"numberValue");u(this,"stringValue");this.numberValue=t,this.stringValue=Sn(t)}asNumber(){return this.numberValue}value(){return this.numberValue}clone(){return Lt.of(this.numberValue)}toString(){return this.stringValue}sizeInBytes(){return this.stringValue.length}copyBytesInto(t,r){return r+=R(this.stringValue,t,r),this.stringValue.length}};u(Lt,"of",t=>new Lt(t));var or=Lt,y=or;var ir=class extends k{constructor(t){super();u(this,"dict");this.dict=t}clone(t){throw new M(this.constructor.name,"clone")}getContentsString(){throw new M(this.constructor.name,"getContentsString")}getContents(){throw new M(this.constructor.name,"getContents")}getContentsSize(){throw new M(this.constructor.name,"getContentsSize")}updateDict(){let t=this.getContentsSize();this.dict.set(a.Length,y.of(t))}sizeInBytes(){return this.updateDict(),this.dict.sizeInBytes()+this.getContentsSize()+18}toString(){this.updateDict();let t=this.dict.toString();return t+=`
stream
`,t+=this.getContentsString(),t+=`
endstream`,t}copyBytesInto(t,r){this.updateDict();let n=r;r+=this.dict.copyBytesInto(t,r),t[r++]=s.Newline,t[r++]=s.s,t[r++]=s.t,t[r++]=s.r,t[r++]=s.e,t[r++]=s.a,t[r++]=s.m,t[r++]=s.Newline;let o=this.getContents();for(let c=0,f=o.length;c<f;c++)t[r++]=o[c];return t[r++]=s.Newline,t[r++]=s.e,t[r++]=s.n,t[r++]=s.d,t[r++]=s.s,t[r++]=s.t,t[r++]=s.r,t[r++]=s.e,t[r++]=s.a,t[r++]=s.m,r-n}},X=ir;var Mt=class Mt extends X{constructor(t,r){super(t);u(this,"contents");this.contents=r}asUint8Array(){return this.contents.slice()}clone(t){return Mt.of(this.dict.clone(t),this.contents.slice())}getContentsString(){return Yt(this.contents)}getContents(){return this.contents}getContentsSize(){return this.contents.length}};u(Mt,"of",(t,r)=>new Mt(t,r));var sr=Mt,ft=sr;var Ut=class Ut extends k{constructor(t){super();u(this,"array");u(this,"context");this.array=[],this.context=t}size(){return this.array.length}push(t){this.array.push(t)}insert(t,r){this.array.splice(t,0,r)}indexOf(t){let r=this.array.indexOf(t);return r===-1?void 0:r}remove(t){this.array.splice(t,1)}set(t,r){this.array[t]=r}get(t){return this.array[t]}lookupMaybe(t,...r){return this.context.lookupMaybe(this.get(t),...r)}lookup(t,...r){return this.context.lookup(this.get(t),...r)}asRectangle(){if(this.size()!==4)throw new se(this.size());let t=this.lookup(0,y).asNumber(),r=this.lookup(1,y).asNumber(),n=this.lookup(2,y).asNumber(),o=this.lookup(3,y).asNumber(),c=t,f=r,m=n-t,l=o-r;return{x:c,y:f,width:m,height:l}}asArray(){return this.array.slice()}clone(t){let r=Ut.withContext(t||this.context);for(let n=0,o=this.size();n<o;n++)r.push(this.array[n]);return r}toString(){let t="[ ";for(let r=0,n=this.size();r<n;r++)t+=this.get(r).toString(),t+=" ";return t+="]",t}sizeInBytes(){let t=3;for(let r=0,n=this.size();r<n;r++)t+=this.get(r).sizeInBytes()+1;return t}copyBytesInto(t,r){let n=r;t[r++]=s.LeftSquareBracket,t[r++]=s.Space;for(let o=0,c=this.size();o<c;o++)r+=this.get(o).copyBytesInto(t,r),t[r++]=s.Space;return t[r++]=s.RightSquareBracket,r-n}scalePDFNumbers(t,r){for(let n=0,o=this.size();n<o;n++){let c=this.lookup(n);if(c instanceof y){let f=n%2===0?t:r;this.set(n,y.of(c.asNumber()*f))}}}};u(Ut,"withContext",t=>new Ut(t));var ar=Ut,F=ar;var cr=class i{constructor(e,t,r){u(this,"bytes");u(this,"start");u(this,"pos");u(this,"end");this.bytes=e,this.start=t||0,this.pos=this.start,this.end=t&&r?t+r:this.bytes.length}get length(){return this.end-this.start}get isEmpty(){return this.length===0}getByte(){return this.pos>=this.end?-1:this.bytes[this.pos++]}getUint16(){let e=this.getByte(),t=this.getByte();return e===-1||t===-1?-1:(e<<8)+t}getInt32(){let e=this.getByte(),t=this.getByte(),r=this.getByte(),n=this.getByte();return(e<<24)+(t<<16)+(r<<8)+n}getBytes(e,t=!1){let r=this.bytes,n=this.pos,o=this.end;if(e){let c=n+e;c>o&&(c=o),this.pos=c;let f=r.subarray(n,c);return t?new Uint8ClampedArray(f):f}else{let c=r.subarray(n,o);return t?new Uint8ClampedArray(c):c}}peekByte(){let e=this.getByte();return this.pos--,e}peekBytes(e,t=!1){let r=this.getBytes(e,t);return this.pos-=r.length,r}skip(e){e||(e=1),this.pos+=e}reset(){this.pos=this.start}moveStart(){this.start=this.pos}makeSubStream(e,t){return new i(this.bytes,e,t)}decode(){return this.bytes}},Se=cr;var Bo=new Uint8Array(0),ur=class{constructor(e){u(this,"bufferLength");u(this,"buffer");u(this,"eof");u(this,"pos");u(this,"minBufferLength");if(this.pos=0,this.bufferLength=0,this.eof=!1,this.buffer=Bo,this.minBufferLength=512,e)for(;this.minBufferLength<e;)this.minBufferLength*=2}get isEmpty(){for(;!this.eof&&this.bufferLength===0;)this.readBlock();return this.bufferLength===0}getByte(){let e=this.pos;for(;this.bufferLength<=e;){if(this.eof)return-1;this.readBlock()}return this.buffer[this.pos++]}getUint16(){let e=this.getByte(),t=this.getByte();return e===-1||t===-1?-1:(e<<8)+t}getInt32(){let e=this.getByte(),t=this.getByte(),r=this.getByte(),n=this.getByte();return(e<<24)+(t<<16)+(r<<8)+n}getBytes(e,t=!1){let r,n=this.pos;if(e){for(this.ensureBuffer(n+e),r=n+e;!this.eof&&this.bufferLength<r;)this.readBlock();let c=this.bufferLength;r>c&&(r=c)}else{for(;!this.eof;)this.readBlock();r=this.bufferLength}this.pos=r;let o=this.buffer.subarray(n,r);return t&&!(o instanceof Uint8ClampedArray)?new Uint8ClampedArray(o):o}peekByte(){let e=this.getByte();return this.pos--,e}peekBytes(e,t=!1){let r=this.getBytes(e,t);return this.pos-=r.length,r}skip(e){e||(e=1),this.pos+=e}reset(){this.pos=0}makeSubStream(e,t){let r=e+t;for(;this.bufferLength<=r&&!this.eof;)this.readBlock();return new Se(this.buffer,e,t)}decode(){for(;!this.eof;)this.readBlock();return this.buffer.subarray(0,this.bufferLength)}readBlock(){throw new M(this.constructor.name,"readBlock")}ensureBuffer(e){if(e>33554432)throw Error("Object stream too large");let t=this.buffer;if(e<=t.byteLength)return t;let r=this.minBufferLength;for(;r<e;)r*=2;let n=new Uint8Array(r);return n.set(t),this.buffer=n}},q=ur;var En=i=>i===32||i===9||i===13||i===10,fr=class extends q{constructor(t,r){super(r);u(this,"stream");u(this,"input");this.stream=t,this.input=new Uint8Array(5),r&&(r=.8*r)}readBlock(){let o=this.stream,c=o.getByte();for(;En(c);)c=o.getByte();if(c===-1||c===126){this.eof=!0;return}let f=this.bufferLength,m,l;if(c===122){for(m=this.ensureBuffer(f+4),l=0;l<4;++l)m[f+l]=0;this.bufferLength+=4}else{let p=this.input;for(p[0]=c,l=1;l<5;++l){for(c=o.getByte();En(c);)c=o.getByte();if(p[l]=c,c===-1||c===126)break}if(m=this.ensureBuffer(f+l-1),this.bufferLength+=l-1,l<5){for(;l<5;++l)p[l]=117;this.eof=!0}let P=0;for(l=0;l<5;++l)P=P*85+(p[l]-33);for(l=3;l>=0;--l)m[f+l]=P&255,P>>=8}}},Ln=fr;var dr=class extends q{constructor(t,r){super(r);u(this,"stream");u(this,"firstDigit");this.stream=t,this.firstDigit=-1,r&&(r=.5*r)}readBlock(){let r=this.stream.getBytes(8e3);if(!r.length){this.eof=!0;return}let n=r.length+1>>1,o=this.ensureBuffer(this.bufferLength+n),c=this.bufferLength,f=this.firstDigit;for(let m=0,l=r.length;m<l;m++){let p=r[m],P;if(p>=48&&p<=57)P=p&15;else if(p>=65&&p<=70||p>=97&&p<=102)P=(p&15)+9;else if(p===62){this.eof=!0;break}else continue;f<0?f=P:(o[c++]=f<<4|P,f=-1)}f>=0&&this.eof&&(o[c++]=f<<4,f=-1),this.firstDigit=f,this.bufferLength=c}},Mn=dr;var Un=new Int32Array([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),Ro=new Int32Array([3,4,5,6,7,8,9,10,65547,65549,65551,65553,131091,131095,131099,131103,196643,196651,196659,196667,262211,262227,262243,262259,327811,327843,327875,327907,258,258,258]),No=new Int32Array([1,2,3,4,65541,65543,131081,131085,196625,196633,262177,262193,327745,327777,393345,393409,459009,459137,524801,525057,590849,591361,657409,658433,724993,727041,794625,798721,868353,876545]),To=[new Int32Array([459008,524368,524304,524568,459024,524400,524336,590016,459016,524384,524320,589984,524288,524416,524352,590048,459012,524376,524312,589968,459028,524408,524344,590032,459020,524392,524328,59e4,524296,524424,524360,590064,459010,524372,524308,524572,459026,524404,524340,590024,459018,524388,524324,589992,524292,524420,524356,590056,459014,524380,524316,589976,459030,524412,524348,590040,459022,524396,524332,590008,524300,524428,524364,590072,459009,524370,524306,524570,459025,524402,524338,590020,459017,524386,524322,589988,524290,524418,524354,590052,459013,524378,524314,589972,459029,524410,524346,590036,459021,524394,524330,590004,524298,524426,524362,590068,459011,524374,524310,524574,459027,524406,524342,590028,459019,524390,524326,589996,524294,524422,524358,590060,459015,524382,524318,589980,459031,524414,524350,590044,459023,524398,524334,590012,524302,524430,524366,590076,459008,524369,524305,524569,459024,524401,524337,590018,459016,524385,524321,589986,524289,524417,524353,590050,459012,524377,524313,589970,459028,524409,524345,590034,459020,524393,524329,590002,524297,524425,524361,590066,459010,524373,524309,524573,459026,524405,524341,590026,459018,524389,524325,589994,524293,524421,524357,590058,459014,524381,524317,589978,459030,524413,524349,590042,459022,524397,524333,590010,524301,524429,524365,590074,459009,524371,524307,524571,459025,524403,524339,590022,459017,524387,524323,589990,524291,524419,524355,590054,459013,524379,524315,589974,459029,524411,524347,590038,459021,524395,524331,590006,524299,524427,524363,590070,459011,524375,524311,524575,459027,524407,524343,590030,459019,524391,524327,589998,524295,524423,524359,590062,459015,524383,524319,589982,459031,524415,524351,590046,459023,524399,524335,590014,524303,524431,524367,590078,459008,524368,524304,524568,459024,524400,524336,590017,459016,524384,524320,589985,524288,524416,524352,590049,459012,524376,524312,589969,459028,524408,524344,590033,459020,524392,524328,590001,524296,524424,524360,590065,459010,524372,524308,524572,459026,524404,524340,590025,459018,524388,524324,589993,524292,524420,524356,590057,459014,524380,524316,589977,459030,524412,524348,590041,459022,524396,524332,590009,524300,524428,524364,590073,459009,524370,524306,524570,459025,524402,524338,590021,459017,524386,524322,589989,524290,524418,524354,590053,459013,524378,524314,589973,459029,524410,524346,590037,459021,524394,524330,590005,524298,524426,524362,590069,459011,524374,524310,524574,459027,524406,524342,590029,459019,524390,524326,589997,524294,524422,524358,590061,459015,524382,524318,589981,459031,524414,524350,590045,459023,524398,524334,590013,524302,524430,524366,590077,459008,524369,524305,524569,459024,524401,524337,590019,459016,524385,524321,589987,524289,524417,524353,590051,459012,524377,524313,589971,459028,524409,524345,590035,459020,524393,524329,590003,524297,524425,524361,590067,459010,524373,524309,524573,459026,524405,524341,590027,459018,524389,524325,589995,524293,524421,524357,590059,459014,524381,524317,589979,459030,524413,524349,590043,459022,524397,524333,590011,524301,524429,524365,590075,459009,524371,524307,524571,459025,524403,524339,590023,459017,524387,524323,589991,524291,524419,524355,590055,459013,524379,524315,589975,459029,524411,524347,590039,459021,524395,524331,590007,524299,524427,524363,590071,459011,524375,524311,524575,459027,524407,524343,590031,459019,524391,524327,589999,524295,524423,524359,590063,459015,524383,524319,589983,459031,524415,524351,590047,459023,524399,524335,590015,524303,524431,524367,590079]),9],vo=[new Int32Array([327680,327696,327688,327704,327684,327700,327692,327708,327682,327698,327690,327706,327686,327702,327694,0,327681,327697,327689,327705,327685,327701,327693,327709,327683,327699,327691,327707,327687,327703,327695,0]),5],lr=class extends q{constructor(t,r){super(r);u(this,"stream");u(this,"codeSize");u(this,"codeBuf");this.stream=t;let n=t.getByte(),o=t.getByte();if(n===-1||o===-1)throw new Error(`Invalid header in flate stream: ${n}, ${o}`);if((n&15)!==8)throw new Error(`Unknown compression method in flate stream: ${n}, ${o}`);if(((n<<8)+o)%31!==0)throw new Error(`Bad FCHECK in flate stream: ${n}, ${o}`);if(o&32)throw new Error(`FDICT bit set in flate stream: ${n}, ${o}`);this.codeSize=0,this.codeBuf=0}readBlock(){let t,r,n=this.stream,o=this.getBits(3);if(o&1&&(this.eof=!0),o>>=1,o===0){let p;if((p=n.getByte())===-1)throw new Error("Bad block header in flate stream");let P=p;if((p=n.getByte())===-1)throw new Error("Bad block header in flate stream");if(P|=p<<8,(p=n.getByte())===-1)throw new Error("Bad block header in flate stream");let N=p;if((p=n.getByte())===-1)throw new Error("Bad block header in flate stream");if(N|=p<<8,N!==(~P&65535)&&(P!==0||N!==0))throw new Error("Bad uncompressed block length in flate stream");this.codeBuf=0,this.codeSize=0;let I=this.bufferLength;t=this.ensureBuffer(I+P);let v=I+P;if(this.bufferLength=v,P===0)n.peekByte()===-1&&(this.eof=!0);else for(let C=I;C<v;++C){if((p=n.getByte())===-1){this.eof=!0;break}t[C]=p}return}let c,f;if(o===1)c=To,f=vo;else if(o===2){let p=this.getBits(5)+257,P=this.getBits(5)+1,N=this.getBits(4)+4,I=new Uint8Array(Un.length),v;for(v=0;v<N;++v)I[Un[v]]=this.getBits(3);let C=this.generateHuffmanTable(I);r=0,v=0;let L=p+P,U=new Uint8Array(L),J,st,at;for(;v<L;){let z=this.getCode(C);if(z===16)J=2,st=3,at=r;else if(z===17)J=3,st=3,at=r=0;else if(z===18)J=7,st=11,at=r=0;else{U[v++]=r=z;continue}let We=this.getBits(J)+st;for(;We-- >0;)U[v++]=at}c=this.generateHuffmanTable(U.subarray(0,p)),f=this.generateHuffmanTable(U.subarray(p,L))}else throw new Error("Unknown block type in flate stream");t=this.buffer;let m=t?t.length:0,l=this.bufferLength;for(;;){let p=this.getCode(c);if(p<256){l+1>=m&&(t=this.ensureBuffer(l+1),m=t.length),t[l++]=p;continue}if(p===256){this.bufferLength=l;return}p-=257,p=Ro[p];let P=p>>16;P>0&&(P=this.getBits(P)),r=(p&65535)+P,p=this.getCode(f),p=No[p],P=p>>16,P>0&&(P=this.getBits(P));let N=(p&65535)+P;l+r>=m&&(t=this.ensureBuffer(l+r),m=t.length);for(let I=0;I<r;++I,++l)t[l]=t[l-N]}}getBits(t){let r=this.stream,n=this.codeSize,o=this.codeBuf,c;for(;n<t;){if((c=r.getByte())===-1)throw new Error("Bad encoding in flate stream");o|=c<<n,n+=8}return c=o&(1<<t)-1,this.codeBuf=o>>t,this.codeSize=n-=t,c}getCode(t){let r=this.stream,n=t[0],o=t[1],c=this.codeSize,f=this.codeBuf,m;for(;c<o&&(m=r.getByte())!==-1;)f|=m<<c,c+=8;let l=n[f&(1<<o)-1];typeof n=="number"&&console.log("FLATE:",l);let p=l>>16,P=l&65535;if(p<1||c<p)throw new Error("Bad encoding in flate stream");return this.codeBuf=f>>p,this.codeSize=c-p,P}generateHuffmanTable(t){let r=t.length,n=0,o;for(o=0;o<r;++o)t[o]>n&&(n=t[o]);let c=1<<n,f=new Int32Array(c);for(let m=1,l=0,p=2;m<=n;++m,l<<=1,p<<=1)for(let P=0;P<r;++P)if(t[P]===m){let N=0,I=l;for(o=0;o<m;++o)N=N<<1|I&1,I>>=1;for(o=N;o<c;o+=p)f[o]=m<<16|P;++l}return[f,n]}},zn=lr;var mr=class extends q{constructor(t,r,n){super(r);u(this,"stream");u(this,"cachedData");u(this,"bitsCached");u(this,"lzwState");this.stream=t,this.cachedData=0,this.bitsCached=0;let o=4096,c={earlyChange:n,codeLength:9,nextCode:258,dictionaryValues:new Uint8Array(o),dictionaryLengths:new Uint16Array(o),dictionaryPrevCodes:new Uint16Array(o),currentSequence:new Uint8Array(o),currentSequenceLength:0};for(let f=0;f<256;++f)c.dictionaryValues[f]=f,c.dictionaryLengths[f]=1;this.lzwState=c}readBlock(){let r=1024,n=512,o,c,f,m=this.lzwState;if(!m)return;let l=m.earlyChange,p=m.nextCode,P=m.dictionaryValues,N=m.dictionaryLengths,I=m.dictionaryPrevCodes,v=m.codeLength,C=m.prevCode,L=m.currentSequence,U=m.currentSequenceLength,J=0,st=this.bufferLength,at=this.ensureBuffer(this.bufferLength+r);for(o=0;o<512;o++){let z=this.readBits(v),We=U>0;if(!z||z<256)L[0]=z,U=1;else if(z>=258)if(z<p)for(U=N[z],c=U-1,f=z;c>=0;c--)L[c]=P[f],f=I[f];else L[U++]=L[0];else if(z===256){v=9,p=258,U=0;continue}else{this.eof=!0,delete this.lzwState;break}if(We&&(I[p]=C,N[p]=N[C]+1,P[p]=L[0],p++,v=p+l&p+l-1?v:Math.min(Math.log(p+l)/.6931471805599453+1,12)|0),C=z,J+=U,r<J){do r+=n;while(r<J);at=this.ensureBuffer(this.bufferLength+r)}for(c=0;c<U;c++)at[st++]=L[c]}m.nextCode=p,m.codeLength=v,m.prevCode=C,m.currentSequenceLength=U,this.bufferLength=st}readBits(t){let r=this.bitsCached,n=this.cachedData;for(;r<t;){let o=this.stream.getByte();if(o===-1)return this.eof=!0,null;n=n<<8|o,r+=8}return this.bitsCached=r-=t,this.cachedData=n,n>>>r&(1<<t)-1}},Kn=mr;var pr=class extends q{constructor(t,r){super(r);u(this,"stream");this.stream=t}readBlock(){let t=this.stream.getBytes(2);if(!t||t.length<2||t[0]===128){this.eof=!0;return}let r,n=this.bufferLength,o=t[0];if(o<128){if(r=this.ensureBuffer(n+o+1),r[n++]=t[1],o>0){let c=this.stream.getBytes(o);r.set(c,n),n+=o}}else{o=257-o;let c=t[1];r=this.ensureBuffer(n+o+1);for(let f=0;f<o;f++)r[n++]=c}this.bufferLength=n}},Hn=pr;var Wn=(i,e,t)=>{if(e===a.of("FlateDecode"))return new zn(i);if(e===a.of("LZWDecode")){let r=1;if(t instanceof g){let n=t.lookup(a.of("EarlyChange"));n instanceof y&&(r=n.asNumber())}return new Kn(i,void 0,r)}if(e===a.of("ASCII85Decode"))return new Ln(i);if(e===a.of("ASCIIHexDecode"))return new Mn(i);if(e===a.of("RunLengthDecode"))return new Hn(i);throw new ie(e.asString())},$n=({dict:i,contents:e})=>{let t=new Se(e),r=i.lookup(a.of("Filter")),n=i.lookup(a.of("DecodeParms"));if(r instanceof a)t=Wn(t,r,n);else if(r instanceof F)for(let o=0,c=r.size();o<c;o++)t=Wn(t,r.lookup(o,a),n&&n.lookupMaybe(o,g));else if(r)throw new ct([a,F],r);return t};var xt=class xt{constructor(e){u(this,"bytes");u(this,"length");u(this,"idx",0);u(this,"line",0);u(this,"column",0);this.bytes=e,this.length=this.bytes.length}moveTo(e){this.idx=e}next(){let e=this.bytes[this.idx++];return e===s.Newline?(this.line+=1,this.column=0):this.column+=1,e}assertNext(e){if(this.peek()!==e)throw new fe(this.position(),e,this.peek());return this.next()}peek(){return this.bytes[this.idx]}peekAhead(e){return this.bytes[this.idx+e]}peekAt(e){return this.bytes[e]}done(){return this.idx>=this.length}offset(){return this.idx}slice(e,t){return this.bytes.slice(e,t)}position(){return{line:this.line,column:this.column,offset:this.idx}}};u(xt,"of",e=>new xt(e)),u(xt,"fromPDFRawStream",e=>xt.of($n(e).decode()));var hr=xt,rt=hr;var xr={},yt=class yt extends k{constructor(t,r){if(t!==xr)throw new Y("PDFBool");super();u(this,"value");this.value=r}asBoolean(){return this.value}clone(){return this}toString(){return String(this.value)}sizeInBytes(){return this.value?4:5}copyBytesInto(t,r){return this.value?(t[r++]=s.t,t[r++]=s.r,t[r++]=s.u,t[r++]=s.e,4):(t[r++]=s.f,t[r++]=s.a,t[r++]=s.l,t[r++]=s.s,t[r++]=s.e,5)}};u(yt,"True",new yt(xr,!0)),u(yt,"False",new yt(xr,!1));var yr=yt,nt=yr;var dt=class dt extends k{constructor(t){super();u(this,"value");this.value=t}asBytes(){let t=this.value+(this.value.length%2===1?"0":""),r=t.length,n=new Uint8Array(t.length/2),o=0,c=0;for(;o<r;){let f=parseInt(t.substring(o,o+2),16);n[c]=f,o+=2,c+=1}return n}decodeText(){let t=this.asBytes();return ee(t)?te(t):ne(t)}decodeDate(){let t=this.decodeText(),r=Jt(t);if(!r)throw new pt(t);return r}asString(){return this.value}clone(){return dt.of(this.value)}toString(){return`<${this.value}>`}sizeInBytes(){return this.value.length+2}copyBytesInto(t,r){return t[r++]=s.LessThan,r+=R(this.value,t,r),t[r++]=s.GreaterThan,this.value.length+2}};u(dt,"of",t=>new dt(t)),u(dt,"fromText",t=>{let r=Dn(t),n="";for(let o=0,c=r.length;o<c;o++)n+=$e(r[o],4);return new dt(n)});var br=dt,S=br;var lt=class lt extends k{constructor(t){super();u(this,"value");this.value=t}asBytes(){let t=[],r="",n=!1,o=c=>{c!==void 0&&t.push(c),n=!1};for(let c=0,f=this.value.length;c<f;c++){let m=this.value[c],l=b(m),p=this.value[c+1];n?l===s.Newline||l===s.CarriageReturn?o():l===s.n?o(s.Newline):l===s.r?o(s.CarriageReturn):l===s.t?o(s.Tab):l===s.b?o(s.Backspace):l===s.f?o(s.FormFeed):l===s.LeftParen?o(s.LeftParen):l===s.RightParen?o(s.RightParen):l===s.Backspace?o(s.BackSlash):l>=s.Zero&&l<=s.Seven?(r+=m,(r.length===3||!(p>="0"&&p<="7"))&&(o(parseInt(r,8)),r="")):o(l):l===s.BackSlash?n=!0:o(l)}return new Uint8Array(t)}decodeText(){let t=this.asBytes();return ee(t)?te(t):ne(t)}decodeDate(){let t=this.decodeText(),r=Jt(t);if(!r)throw new pt(t);return r}asString(){return this.value}clone(){return lt.of(this.value)}toString(){return`(${this.value})`}sizeInBytes(){return this.value.length+2}copyBytesInto(t,r){return t[r++]=s.LeftParen,r+=R(this.value,t,r),t[r++]=s.RightParen,this.value.length+2}};u(lt,"of",t=>new lt(t)),u(lt,"fromDate",t=>{let r=W(String(t.getUTCFullYear()),4,"0"),n=W(String(t.getUTCMonth()+1),2,"0"),o=W(String(t.getUTCDate()),2,"0"),c=W(String(t.getUTCHours()),2,"0"),f=W(String(t.getUTCMinutes()),2,"0"),m=W(String(t.getUTCSeconds()),2,"0");return new lt(`D:${r}${n}${o}${c}${f}${m}Z`)});var gr=lt,A=gr;var j=new Uint8Array(256);j[s.Zero]=1;j[s.One]=1;j[s.Two]=1;j[s.Three]=1;j[s.Four]=1;j[s.Five]=1;j[s.Six]=1;j[s.Seven]=1;j[s.Eight]=1;j[s.Nine]=1;var we=new Uint8Array(256);we[s.Period]=1;we[s.Plus]=1;we[s.Minus]=1;var zt=new Uint8Array(256);for(let i=0,e=256;i<e;i++)zt[i]=j[i]||we[i]?1:0;var{Newline:Vn,CarriageReturn:Gn}=s,Dr=class{constructor(e,t=!1){u(this,"bytes");u(this,"capNumbers");this.bytes=e,this.capNumbers=t}parseRawInt(){let e="";for(;!this.bytes.done();){let r=this.bytes.peek();if(!j[r])break;e+=H(this.bytes.next())}let t=Number(e);if(!e||!isFinite(t))throw new Ot(this.bytes.position(),e);return t}parseRawNumber(){let e="";for(;!this.bytes.done();){let r=this.bytes.peek();if(!zt[r]||(e+=H(this.bytes.next()),r===s.Period))break}for(;!this.bytes.done();){let r=this.bytes.peek();if(!j[r])break;e+=H(this.bytes.next())}let t=Number(e);if(!e||!isFinite(t))throw new Ot(this.bytes.position(),e);if(t>Number.MAX_SAFE_INTEGER)if(this.capNumbers){let r=`Parsed number that is too large for some PDF readers: ${e}, using Number.MAX_SAFE_INTEGER instead.`;return console.warn(r),Number.MAX_SAFE_INTEGER}else{let r=`Parsed number that is too large for some PDF readers: ${e}, not capping.`;console.warn(r)}return t}skipWhitespace(){for(;!this.bytes.done()&&$[this.bytes.peek()];)this.bytes.next()}skipLine(){for(;!this.bytes.done();){let e=this.bytes.peek();if(e===Vn||e===Gn)return;this.bytes.next()}}skipComment(){if(this.bytes.peek()!==s.Percent)return!1;for(;!this.bytes.done();){let e=this.bytes.peek();if(e===Vn||e===Gn)return!0;this.bytes.next()}return!0}skipWhitespaceAndComments(){for(this.skipWhitespace();this.skipComment();)this.skipWhitespace()}matchKeyword(e){let t=this.bytes.offset();for(let r=0,n=e.length;r<n;r++)if(this.bytes.done()||this.bytes.next()!==e[r])return this.bytes.moveTo(t),!1;return!0}},Xn=Dr;var Co=/\/([^\0\t\n\f\r\ ]+)[\0\t\n\f\r\ ]*(\d*\.\d+|\d+)?[\0\t\n\f\r\ ]+Tf/,Pr=class i{constructor(e,t){u(this,"dict");u(this,"ref");this.dict=e,this.ref=t}T(){return this.dict.lookupMaybe(a.of("T"),A,S)}Ff(){let e=this.getInheritableAttribute(a.of("Ff"));return this.dict.context.lookupMaybe(e,y)}V(){let e=this.getInheritableAttribute(a.of("V"));return this.dict.context.lookup(e)}Kids(){return this.dict.lookupMaybe(a.of("Kids"),F)}DA(){let e=this.dict.lookup(a.of("DA"));if(e instanceof A||e instanceof S)return e}setKids(e){this.dict.set(a.of("Kids"),this.dict.context.obj(e))}getParent(){let e=this.dict.get(a.of("Parent"));if(e instanceof B){let t=this.dict.lookup(a.of("Parent"),g);return new i(t,e)}}setParent(e){e?this.dict.set(a.of("Parent"),e):this.dict.delete(a.of("Parent"))}getFullyQualifiedName(){let e=this.getParent();return e?`${e.getFullyQualifiedName()}.${this.getPartialName()}`:this.getPartialName()}getPartialName(){return this.T()?.decodeText()}setPartialName(e){e?this.dict.set(a.of("T"),S.fromText(e)):this.dict.delete(a.of("T"))}setDefaultAppearance(e){this.dict.set(a.of("DA"),A.of(e))}getDefaultAppearance(){let e=this.DA();return e instanceof S?e.decodeText():e?.asString()}setFontSize(e){let t=this.getFullyQualifiedName()??"",r=this.getDefaultAppearance();if(!r)throw new ce(t);let n=yn(r,Co);if(!n.match)throw new ue(t);let o=r.slice(0,n.pos-n.match[0].length),c=n.pos<=r.length?r.slice(n.pos):"",f=n.match[1],m=`${o} /${f} ${e} Tf ${c}`;this.setDefaultAppearance(m)}getFlags(){return this.Ff()?.asNumber()??0}setFlags(e){this.dict.set(a.of("Ff"),y.of(e))}hasFlag(e){return(this.getFlags()&e)!==0}setFlag(e){let t=this.getFlags();this.setFlags(t|e)}clearFlag(e){let t=this.getFlags();this.setFlags(t&~e)}setFlagTo(e,t){t?this.setFlag(e):this.clearFlag(e)}getInheritableAttribute(e){let t;return this.ascend(r=>{t||(t=r.dict.get(e))}),t}ascend(e){e(this);let t=this.getParent();t&&t.ascend(e)}},Kt=Pr;var ke=class ke{constructor(e){u(this,"dict");this.dict=e}W(){let e=this.dict.lookup(a.of("W"));if(e instanceof y)return e}getWidth(){return this.W()?.asNumber()??1}setWidth(e){let t=this.dict.context.obj(e);this.dict.set(a.of("W"),t)}};u(ke,"fromDict",e=>new ke(e));var Fr=ke,Ae=Fr;var Be=class Be{constructor(e){u(this,"dict");this.dict=e}Rect(){return this.dict.lookup(a.of("Rect"),F)}AP(){return this.dict.lookupMaybe(a.of("AP"),g)}F(){let e=this.dict.lookup(a.of("F"));return this.dict.context.lookupMaybe(e,y)}getRectangle(){return this.Rect()?.asRectangle()??{x:0,y:0,width:0,height:0}}setRectangle(e){let{x:t,y:r,width:n,height:o}=e,c=this.dict.context.obj([t,r,t+n,r+o]);this.dict.set(a.of("Rect"),c)}getAppearanceState(){let e=this.dict.lookup(a.of("AS"));if(e instanceof a)return e}setAppearanceState(e){this.dict.set(a.of("AS"),e)}setAppearances(e){this.dict.set(a.of("AP"),e)}ensureAP(){let e=this.AP();return e||(e=this.dict.context.obj({}),this.dict.set(a.of("AP"),e)),e}getNormalAppearance(){let t=this.ensureAP().get(a.of("N"));if(t instanceof B||t instanceof g)return t;throw new Error(`Unexpected N type: ${t?.constructor.name}`)}setNormalAppearance(e){this.ensureAP().set(a.of("N"),e)}setRolloverAppearance(e){this.ensureAP().set(a.of("R"),e)}setDownAppearance(e){this.ensureAP().set(a.of("D"),e)}removeRolloverAppearance(){this.AP()?.delete(a.of("R"))}removeDownAppearance(){this.AP()?.delete(a.of("D"))}getAppearances(){let e=this.AP();if(!e)return;let t=e.lookup(a.of("N"),g,X),r=e.lookupMaybe(a.of("R"),g,X),n=e.lookupMaybe(a.of("D"),g,X);return{normal:t,rollover:r,down:n}}getFlags(){return this.F()?.asNumber()??0}setFlags(e){this.dict.set(a.of("F"),y.of(e))}hasFlag(e){return(this.getFlags()&e)!==0}setFlag(e){let t=this.getFlags();this.setFlags(t|e)}clearFlag(e){let t=this.getFlags();this.setFlags(t&~e)}setFlagTo(e,t){t?this.setFlag(e):this.clearFlag(e)}};u(Be,"fromDict",e=>new Be(e));var Sr=Be,qn=Sr;var Re=class Re{constructor(e){u(this,"dict");this.dict=e}R(){let e=this.dict.lookup(a.of("R"));if(e instanceof y)return e}BC(){let e=this.dict.lookup(a.of("BC"));if(e instanceof F)return e}BG(){let e=this.dict.lookup(a.of("BG"));if(e instanceof F)return e}CA(){let e=this.dict.lookup(a.of("CA"));if(e instanceof S||e instanceof A)return e}RC(){let e=this.dict.lookup(a.of("RC"));if(e instanceof S||e instanceof A)return e}AC(){let e=this.dict.lookup(a.of("AC"));if(e instanceof S||e instanceof A)return e}getRotation(){return this.R()?.asNumber()}getBorderColor(){let e=this.BC();if(!e)return;let t=[];for(let r=0,n=e?.size();r<n;r++){let o=e.get(r);o instanceof y&&t.push(o.asNumber())}return t}getBackgroundColor(){let e=this.BG();if(!e)return;let t=[];for(let r=0,n=e?.size();r<n;r++){let o=e.get(r);o instanceof y&&t.push(o.asNumber())}return t}getCaptions(){let e=this.CA(),t=this.RC(),r=this.AC();return{normal:e?.decodeText(),rollover:t?.decodeText(),down:r?.decodeText()}}setRotation(e){let t=this.dict.context.obj(e);this.dict.set(a.of("R"),t)}setBorderColor(e){let t=this.dict.context.obj(e);this.dict.set(a.of("BC"),t)}setBackgroundColor(e){let t=this.dict.context.obj(e);this.dict.set(a.of("BG"),t)}setCaptions(e){let t=S.fromText(e.normal);if(this.dict.set(a.of("CA"),t),e.rollover){let r=S.fromText(e.rollover);this.dict.set(a.of("RC"),r)}else this.dict.delete(a.of("RC"));if(e.down){let r=S.fromText(e.down);this.dict.set(a.of("AC"),r)}else this.dict.delete(a.of("AC"))}};u(Re,"fromDict",e=>new Re(e));var wr=Re,Ne=wr;var bt=class bt extends qn{MK(){let e=this.dict.lookup(a.of("MK"));if(e instanceof g)return e}BS(){let e=this.dict.lookup(a.of("BS"));if(e instanceof g)return e}DA(){let e=this.dict.lookup(a.of("DA"));if(e instanceof A||e instanceof S)return e}P(){let e=this.dict.get(a.of("P"));if(e instanceof B)return e}setP(e){this.dict.set(a.of("P"),e)}setDefaultAppearance(e){this.dict.set(a.of("DA"),A.of(e))}getDefaultAppearance(){let e=this.DA();return e instanceof S?e.decodeText():e?.asString()}getAppearanceCharacteristics(){let e=this.MK();if(e)return Ne.fromDict(e)}getOrCreateAppearanceCharacteristics(){let e=this.MK();if(e)return Ne.fromDict(e);let t=Ne.fromDict(this.dict.context.obj({}));return this.dict.set(a.of("MK"),t.dict),t}getBorderStyle(){let e=this.BS();if(e)return Ae.fromDict(e)}getOrCreateBorderStyle(){let e=this.BS();if(e)return Ae.fromDict(e);let t=Ae.fromDict(this.dict.context.obj({}));return this.dict.set(a.of("BS"),t.dict),t}getOnValue(){let e=this.getAppearances()?.normal;if(e instanceof g){let t=e.keys();for(let r=0,n=t.length;r<n;r++){let o=t[r];if(o!==a.of("Off"))return o}}}};u(bt,"fromDict",e=>new bt(e)),u(bt,"create",(e,t)=>{let r=e.obj({Type:"Annot",Subtype:"Widget",Rect:[0,0,0,0],Parent:t});return new bt(r)});var kr=bt,Ar=kr;var Te=class Te extends Kt{FT(){let e=this.getInheritableAttribute(a.of("FT"));return this.dict.context.lookup(e,a)}getWidgets(){let e=this.Kids();if(!e)return[Ar.fromDict(this.dict)];let t=new Array(e.size());for(let r=0,n=e.size();r<n;r++){let o=e.lookup(r,g);t[r]=Ar.fromDict(o)}return t}addWidget(e){let{Kids:t}=this.normalizedEntries();t.push(e)}removeWidget(e){let t=this.Kids();if(t){if(e<0||e>t.size())throw new tt(e,0,t.size());t.remove(e)}else{if(e!==0)throw new tt(e,0,0);this.setKids([])}}normalizedEntries(){let e=this.Kids();return e||(e=this.dict.context.obj([this.ref]),this.dict.set(a.of("Kids"),e)),{Kids:e}}};u(Te,"fromDict",(e,t)=>new Te(e,t));var Br=Te,V=Br;var Rr=class extends V{Opt(){return this.dict.lookupMaybe(a.of("Opt"),A,S,F)}setOpt(e){this.dict.set(a.of("Opt"),this.dict.context.obj(e))}getExportValues(){let e=this.Opt();if(!e)return;if(e instanceof A||e instanceof S)return[e];let t=[];for(let r=0,n=e.size();r<n;r++){let o=e.lookup(r);(o instanceof A||o instanceof S)&&t.push(o)}return t}removeExportValue(e){let t=this.Opt();if(t)if(t instanceof A||t instanceof S){if(e!==0)throw new tt(e,0,0);this.setOpt([])}else{if(e<0||e>t.size())throw new tt(e,0,t.size());t.remove(e)}}normalizeExportValues(){let e=this.getExportValues()??[],t=[],r=this.getWidgets();for(let n=0,o=r.length;n<o;n++){let c=r[n],f=e[n]??S.fromText(c.getOnValue()?.decodeText()??"");t.push(f)}this.setOpt(t)}addOpt(e,t){this.normalizeExportValues();let r=e.decodeText(),n;if(t){let c=this.getExportValues()??[];for(let f=0,m=c.length;f<m;f++)c[f].decodeText()===r&&(n=f)}let o=this.Opt();return o.push(e),n??o.size()-1}addWidgetWithOpt(e,t,r){let n=this.addOpt(t,r),o=a.of(String(n));return this.addWidget(e),o}},mt=Rr;var gt=class gt extends mt{setValue(e){let t=this.getOnValue()??a.of("Yes");if(e!==t&&e!==a.of("Off"))throw new et;this.dict.set(a.of("V"),e);let r=this.getWidgets();for(let n=0,o=r.length;n<o;n++){let c=r[n],f=c.getOnValue()===e?e:a.of("Off");c.setAppearanceState(f)}}getValue(){let e=this.V();return e instanceof a?e:a.of("Off")}getOnValue(){let[e]=this.getWidgets();return e?.getOnValue()}};u(gt,"fromDict",(e,t)=>new gt(e,t)),u(gt,"create",e=>{let t=e.obj({FT:"Btn",Kids:[]}),r=e.register(t);return new gt(t,r)});var Nr=gt,Tr=Nr;var T=i=>1<<i,jo=(r=>(r[r.ReadOnly=T(0)]="ReadOnly",r[r.Required=T(1)]="Required",r[r.NoExport=T(2)]="NoExport",r))(jo||{}),ot=(n=>(n[n.NoToggleToOff=T(14)]="NoToggleToOff",n[n.Radio=T(15)]="Radio",n[n.PushButton=T(16)]="PushButton",n[n.RadiosInUnison=T(25)]="RadiosInUnison",n))(ot||{}),Io=(f=>(f[f.Multiline=T(12)]="Multiline",f[f.Password=T(13)]="Password",f[f.FileSelect=T(20)]="FileSelect",f[f.DoNotSpellCheck=T(22)]="DoNotSpellCheck",f[f.DoNotScroll=T(23)]="DoNotScroll",f[f.Comb=T(24)]="Comb",f[f.RichText=T(25)]="RichText",f))(Io||{}),Z=(c=>(c[c.Combo=T(17)]="Combo",c[c.Edit=T(18)]="Edit",c[c.Sort=T(19)]="Sort",c[c.MultiSelect=T(21)]="MultiSelect",c[c.DoNotSpellCheck=T(22)]="DoNotSpellCheck",c[c.CommitOnSelChange=T(26)]="CommitOnSelChange",c))(Z||{});var vr=class extends V{setValues(e){if(this.hasFlag(Z.Combo)&&!this.hasFlag(Z.Edit)&&!this.valuesAreValid(e))throw new et;if(e.length===0&&this.dict.delete(a.of("V")),e.length===1&&this.dict.set(a.of("V"),e[0]),e.length>1){if(!this.hasFlag(Z.MultiSelect))throw new ae;this.dict.set(a.of("V"),this.dict.context.obj(e))}this.updateSelectedIndices(e)}valuesAreValid(e){let t=this.getOptions();for(let r=0,n=e.length;r<n;r++){let o=e[r].decodeText();if(!t.find(c=>o===(c.display||c.value).decodeText()))return!1}return!0}updateSelectedIndices(e){if(e.length>1){let t=new Array(e.length),r=this.getOptions();for(let n=0,o=e.length;n<o;n++){let c=e[n].decodeText();t[n]=r.findIndex(f=>c===(f.display||f.value).decodeText())}this.dict.set(a.of("I"),this.dict.context.obj(t.sort()))}else this.dict.delete(a.of("I"))}getValues(){let e=this.V();if(e instanceof A||e instanceof S)return[e];if(e instanceof F){let t=[];for(let r=0,n=e.size();r<n;r++){let o=e.lookup(r);(o instanceof A||o instanceof S)&&t.push(o)}return t}return[]}Opt(){return this.dict.lookupMaybe(a.of("Opt"),A,S,F)}setOptions(e){let t=new Array(e.length);for(let r=0,n=e.length;r<n;r++){let{value:o,display:c}=e[r];t[r]=this.dict.context.obj([o,c||o])}this.dict.set(a.of("Opt"),this.dict.context.obj(t))}getOptions(){let e=this.Opt();if(e instanceof A||e instanceof S)return[{value:e,display:e}];if(e instanceof F){let t=[];for(let r=0,n=e.size();r<n;r++){let o=e.lookup(r);if((o instanceof A||o instanceof S)&&t.push({value:o,display:o}),o instanceof F&&o.size()>0){let c=o.lookup(0,A,S),f=o.lookupMaybe(1,A,S);t.push({value:c,display:f||c})}}return t}return[]}},Ht=vr;var Dt=class Dt extends Ht{};u(Dt,"fromDict",(e,t)=>new Dt(e,t)),u(Dt,"create",e=>{let t=e.obj({FT:"Ch",Ff:Z.Combo,Kids:[]}),r=e.register(t);return new Dt(t,r)});var Cr=Dt,jr=Cr;var Pt=class Pt extends Kt{addField(e){let{Kids:t}=this.normalizedEntries();t?.push(e)}normalizedEntries(){let e=this.Kids();return e||(e=this.dict.context.obj([]),this.dict.set(a.of("Kids"),e)),{Kids:e}}};u(Pt,"fromDict",(e,t)=>new Pt(e,t)),u(Pt,"create",e=>{let t=e.obj({}),r=e.register(t);return new Pt(t,r)});var Ir=Pt,Wt=Ir;var ve=class ve extends V{};u(ve,"fromDict",(e,t)=>new ve(e,t));var Or=ve,Er=Or;var Ft=class Ft extends V{MaxLen(){let e=this.dict.lookup(a.of("MaxLen"));if(e instanceof y)return e}Q(){let e=this.dict.lookup(a.of("Q"));if(e instanceof y)return e}setMaxLength(e){this.dict.set(a.of("MaxLen"),y.of(e))}removeMaxLength(){this.dict.delete(a.of("MaxLen"))}getMaxLength(){return this.MaxLen()?.asNumber()}setQuadding(e){this.dict.set(a.of("Q"),y.of(e))}getQuadding(){return this.Q()?.asNumber()}setValue(e){this.dict.set(a.of("V"),e)}removeValue(){this.dict.delete(a.of("V"))}getValue(){let e=this.V();if(e instanceof A||e instanceof S)return e}};u(Ft,"fromDict",(e,t)=>new Ft(e,t)),u(Ft,"create",e=>{let t=e.obj({FT:"Tx",Kids:[]}),r=e.register(t);return new Ft(t,r)});var Lr=Ft,Mr=Lr;var St=class St extends mt{};u(St,"fromDict",(e,t)=>new St(e,t)),u(St,"create",e=>{let t=e.obj({FT:"Btn",Ff:ot.PushButton,Kids:[]}),r=e.register(t);return new St(t,r)});var Ur=St,zr=Ur;var wt=class wt extends mt{setValue(e){if(!this.getOnValues().includes(e)&&e!==a.of("Off"))throw new et;this.dict.set(a.of("V"),e);let r=this.getWidgets();for(let n=0,o=r.length;n<o;n++){let c=r[n],f=c.getOnValue()===e?e:a.of("Off");c.setAppearanceState(f)}}getValue(){let e=this.V();return e instanceof a?e:a.of("Off")}getOnValues(){let e=this.getWidgets(),t=[];for(let r=0,n=e.length;r<n;r++){let o=e[r].getOnValue();o&&t.push(o)}return t}};u(wt,"fromDict",(e,t)=>new wt(e,t)),u(wt,"create",e=>{let t=e.obj({FT:"Btn",Ff:ot.Radio,Kids:[]}),r=e.register(t);return new wt(t,r)});var Kr=wt,Hr=Kr;var kt=class kt extends Ht{};u(kt,"fromDict",(e,t)=>new kt(e,t)),u(kt,"create",e=>{let t=e.obj({FT:"Ch",Kids:[]}),r=e.register(t);return new kt(t,r)});var Wr=kt,$r=Wr;var Zn=i=>{if(!i)return[];let e=[];for(let t=0,r=i.size();t<r;t++){let n=i.get(t),o=i.lookup(t);n instanceof B&&o instanceof g&&e.push([Gr(o,n),n])}return e},Gr=(i,e)=>Oo(i)?Wt.fromDict(i,e):Eo(i,e),Oo=i=>{let e=i.lookup(a.of("Kids"));if(e instanceof F)for(let t=0,r=e.size();t<r;t++){let n=e.lookup(t);if(n instanceof g&&n.has(a.of("T")))return!0}return!1},Eo=(i,e)=>{let t=Xr(i,a.of("FT")),r=i.context.lookup(t,a);return r===a.of("Btn")?Lo(i,e):r===a.of("Ch")?Mo(i,e):r===a.of("Tx")?Mr.fromDict(i,e):r===a.of("Sig")?Er.fromDict(i,e):V.fromDict(i,e)},Lo=(i,e)=>{let t=Xr(i,a.of("Ff")),n=i.context.lookupMaybe(t,y)?.asNumber()??0;return Vr(n,ot.PushButton)?zr.fromDict(i,e):Vr(n,ot.Radio)?Hr.fromDict(i,e):Tr.fromDict(i,e)},Mo=(i,e)=>{let t=Xr(i,a.of("Ff")),n=i.context.lookupMaybe(t,y)?.asNumber()??0;return Vr(n,Z.Combo)?jr.fromDict(i,e):$r.fromDict(i,e)},Vr=(i,e)=>(i&e)!==0,Xr=(i,e)=>{let t;return Qn(i,r=>{t||(t=r.get(e))}),t},Qn=(i,e)=>{e(i);let t=i.lookupMaybe(a.of("Parent"),g);t&&Qn(t,e)};var At=class At{constructor(e){u(this,"dict");this.dict=e}Fields(){let e=this.dict.lookup(a.of("Fields"));if(e instanceof F)return e}getFields(){let{Fields:e}=this.normalizedEntries(),t=new Array(e.size());for(let r=0,n=e.size();r<n;r++){let o=e.get(r),c=e.lookup(r,g);t[r]=[Gr(c,o),o]}return t}getAllFields(){let e=[],t=r=>{if(r)for(let n=0,o=r.length;n<o;n++){let c=r[n];e.push(c);let[f]=c;f instanceof Wt&&t(Zn(f.Kids()))}};return t(this.getFields()),e}addField(e){let{Fields:t}=this.normalizedEntries();t?.push(e)}removeField(e){let t=e.getParent(),r=t===void 0?this.normalizedEntries().Fields:t.Kids(),n=r?.indexOf(e.ref);if(r===void 0||n===void 0)throw new Error(`Tried to remove inexistent field ${e.getFullyQualifiedName()}`);r.remove(n),t!==void 0&&r.size()===0&&this.removeField(t)}normalizedEntries(){let e=this.Fields();return e||(e=this.dict.context.obj([]),this.dict.set(a.of("Fields"),e)),{Fields:e}}};u(At,"fromDict",e=>new At(e)),u(At,"create",e=>{let t=e.obj({Fields:[]});return new At(t)});var qr=At,Ce=qr;var je=(i,e)=>{if(i!==void 0)return e[i]},Zr=(n=>(n.UseNone="UseNone",n.UseOutlines="UseOutlines",n.UseThumbs="UseThumbs",n.UseOC="UseOC",n))(Zr||{}),Qr=(t=>(t.L2R="L2R",t.R2L="R2L",t))(Qr||{}),Jr=(t=>(t.None="None",t.AppDefault="AppDefault",t))(Jr||{}),Yr=(r=>(r.Simplex="Simplex",r.DuplexFlipShortEdge="DuplexFlipShortEdge",r.DuplexFlipLongEdge="DuplexFlipLongEdge",r))(Yr||{}),Bt=class Bt{constructor(e){u(this,"dict");this.dict=e}lookupBool(e){let t=this.dict.lookup(a.of(e));if(t instanceof nt)return t}lookupName(e){let t=this.dict.lookup(a.of(e));if(t instanceof a)return t}HideToolbar(){return this.lookupBool("HideToolbar")}HideMenubar(){return this.lookupBool("HideMenubar")}HideWindowUI(){return this.lookupBool("HideWindowUI")}FitWindow(){return this.lookupBool("FitWindow")}CenterWindow(){return this.lookupBool("CenterWindow")}DisplayDocTitle(){return this.lookupBool("DisplayDocTitle")}NonFullScreenPageMode(){return this.lookupName("NonFullScreenPageMode")}Direction(){return this.lookupName("Direction")}PrintScaling(){return this.lookupName("PrintScaling")}Duplex(){return this.lookupName("Duplex")}PickTrayByPDFSize(){return this.lookupBool("PickTrayByPDFSize")}PrintPageRange(){let e=this.dict.lookup(a.of("PrintPageRange"));if(e instanceof F)return e}NumCopies(){let e=this.dict.lookup(a.of("NumCopies"));if(e instanceof y)return e}getHideToolbar(){return this.HideToolbar()?.asBoolean()??!1}getHideMenubar(){return this.HideMenubar()?.asBoolean()??!1}getHideWindowUI(){return this.HideWindowUI()?.asBoolean()??!1}getFitWindow(){return this.FitWindow()?.asBoolean()??!1}getCenterWindow(){return this.CenterWindow()?.asBoolean()??!1}getDisplayDocTitle(){return this.DisplayDocTitle()?.asBoolean()??!1}getNonFullScreenPageMode(){let e=this.NonFullScreenPageMode()?.decodeText();return je(e,Zr)??"UseNone"}getReadingDirection(){let e=this.Direction()?.decodeText();return je(e,Qr)??"L2R"}getPrintScaling(){let e=this.PrintScaling()?.decodeText();return je(e,Jr)??"AppDefault"}getDuplex(){let e=this.Duplex()?.decodeText();return je(e,Yr)}getPickTrayByPDFSize(){return this.PickTrayByPDFSize()?.asBoolean()}getPrintPageRange(){let e=this.PrintPageRange();if(!e)return[];let t=[];for(let r=0;r<e.size();r+=2){let n=e.lookup(r,y).asNumber(),o=e.lookup(r+1,y).asNumber();t.push({start:n,end:o})}return t}getNumCopies(){return this.NumCopies()?.asNumber()??1}setHideToolbar(e){let t=this.dict.context.obj(e);this.dict.set(a.of("HideToolbar"),t)}setHideMenubar(e){let t=this.dict.context.obj(e);this.dict.set(a.of("HideMenubar"),t)}setHideWindowUI(e){let t=this.dict.context.obj(e);this.dict.set(a.of("HideWindowUI"),t)}setFitWindow(e){let t=this.dict.context.obj(e);this.dict.set(a.of("FitWindow"),t)}setCenterWindow(e){let t=this.dict.context.obj(e);this.dict.set(a.of("CenterWindow"),t)}setDisplayDocTitle(e){let t=this.dict.context.obj(e);this.dict.set(a.of("DisplayDocTitle"),t)}setNonFullScreenPageMode(e){Ct(e,"nonFullScreenPageMode",Zr);let t=a.of(e);this.dict.set(a.of("NonFullScreenPageMode"),t)}setReadingDirection(e){Ct(e,"readingDirection",Qr);let t=a.of(e);this.dict.set(a.of("Direction"),t)}setPrintScaling(e){Ct(e,"printScaling",Jr);let t=a.of(e);this.dict.set(a.of("PrintScaling"),t)}setDuplex(e){Ct(e,"duplex",Yr);let t=a.of(e);this.dict.set(a.of("Duplex"),t)}setPickTrayByPDFSize(e){let t=this.dict.context.obj(e);this.dict.set(a.of("PickTrayByPDFSize"),t)}setPrintPageRange(e){Array.isArray(e)||(e=[e]);let t=[];for(let n=0,o=e.length;n<o;n++)t.push(e[n].start),t.push(e[n].end);kn(t,"printPageRange",["number"]);let r=this.dict.context.obj(t);this.dict.set(a.of("PrintPageRange"),r)}setNumCopies(e){An(e,"numCopies",1,Number.MAX_VALUE),Bn(e,"numCopies");let t=this.dict.context.obj(e);this.dict.set(a.of("NumCopies"),t)}};u(Bt,"fromDict",e=>new Bt(e)),u(Bt,"create",e=>{let t=e.obj({});return new Bt(t)});var _r=Bt,tn=_r;var Rt=class Rt extends g{Pages(){return this.lookup(a.of("Pages"),g)}AcroForm(){return this.lookupMaybe(a.of("AcroForm"),g)}getAcroForm(){let e=this.AcroForm();if(e)return Ce.fromDict(e)}getOrCreateAcroForm(){let e=this.getAcroForm();if(!e){e=Ce.create(this.context);let t=this.context.register(e.dict);this.set(a.of("AcroForm"),t)}return e}ViewerPreferences(){return this.lookupMaybe(a.of("ViewerPreferences"),g)}getViewerPreferences(){let e=this.ViewerPreferences();if(e)return tn.fromDict(e)}getOrCreateViewerPreferences(){let e=this.getViewerPreferences();if(!e){e=tn.create(this.context);let t=this.context.register(e.dict);this.set(a.of("ViewerPreferences"),t)}return e}insertLeafNode(e,t){let r=this.get(a.of("Pages"));return this.Pages().insertLeafNode(e,t)||r}removeLeafNode(e){this.Pages().removeLeafNode(e)}};u(Rt,"withContextAndPages",(e,t)=>{let r=new Map;return r.set(a.of("Type"),a.of("Catalog")),r.set(a.of("Pages"),t),new Rt(r,e)}),u(Rt,"fromMapWithContext",(e,t)=>new Rt(e,t));var en=Rt,Jn=en;var it=class it extends g{constructor(t,r,n=!0){super(t,r);u(this,"normalized",!1);u(this,"autoNormalizeCTM");this.autoNormalizeCTM=n}clone(t){let r=it.fromMapWithContext(new Map,t||this.context,this.autoNormalizeCTM),n=this.entries();for(let o=0,c=n.length;o<c;o++){let[f,m]=n[o];r.set(f,m)}return r}Parent(){return this.lookupMaybe(a.Parent,g)}Contents(){return this.lookup(a.of("Contents"))}Annots(){return this.lookupMaybe(a.Annots,F)}BleedBox(){return this.lookupMaybe(a.BleedBox,F)}TrimBox(){return this.lookupMaybe(a.TrimBox,F)}ArtBox(){return this.lookupMaybe(a.ArtBox,F)}Resources(){let t=this.getInheritableAttribute(a.Resources);return this.context.lookupMaybe(t,g)}MediaBox(){let t=this.getInheritableAttribute(a.MediaBox);return this.context.lookup(t,F)}CropBox(){let t=this.getInheritableAttribute(a.CropBox);return this.context.lookupMaybe(t,F)}Rotate(){let t=this.getInheritableAttribute(a.Rotate);return this.context.lookupMaybe(t,y)}getInheritableAttribute(t){let r;return this.ascend(n=>{r||(r=n.get(t))}),r}setParent(t){this.set(a.Parent,t)}addContentStream(t){let r=this.normalizedEntries().Contents||this.context.obj([]);this.set(a.Contents,r),r.push(t)}wrapContentStreams(t,r){let n=this.Contents();return n instanceof F?(n.insert(0,t),n.push(r),!0):!1}addAnnot(t){let{Annots:r}=this.normalizedEntries();r.push(t)}removeAnnot(t){let{Annots:r}=this.normalizedEntries(),n=r.indexOf(t);n!==void 0&&r.remove(n)}setFontDictionary(t,r){let{Font:n}=this.normalizedEntries();n.set(t,r)}newFontDictionaryKey(t){let{Font:r}=this.normalizedEntries();return r.uniqueKey(t)}newFontDictionary(t,r){let n=this.newFontDictionaryKey(t);return this.setFontDictionary(n,r),n}setXObject(t,r){let{XObject:n}=this.normalizedEntries();n.set(t,r)}newXObjectKey(t){let{XObject:r}=this.normalizedEntries();return r.uniqueKey(t)}newXObject(t,r){let n=this.newXObjectKey(t);return this.setXObject(n,r),n}setExtGState(t,r){let{ExtGState:n}=this.normalizedEntries();n.set(t,r)}newExtGStateKey(t){let{ExtGState:r}=this.normalizedEntries();return r.uniqueKey(t)}newExtGState(t,r){let n=this.newExtGStateKey(t);return this.setExtGState(n,r),n}ascend(t){t(this);let r=this.Parent();r&&r.ascend(t)}normalize(){if(this.normalized)return;let{context:t}=this,r=this.get(a.Contents);this.context.lookup(r)instanceof X&&this.set(a.Contents,t.obj([r])),this.autoNormalizeCTM&&this.wrapContentStreams(this.context.getPushGraphicsStateContentStream(),this.context.getPopGraphicsStateContentStream());let o=this.getInheritableAttribute(a.Resources),c=t.lookupMaybe(o,g)||t.obj({});this.set(a.Resources,c);let f=c.lookupMaybe(a.Font,g)||t.obj({});c.set(a.Font,f);let m=c.lookupMaybe(a.XObject,g)||t.obj({});c.set(a.XObject,m);let l=c.lookupMaybe(a.ExtGState,g)||t.obj({});c.set(a.ExtGState,l);let p=this.Annots()||t.obj([]);this.set(a.Annots,p),this.normalized=!0}normalizedEntries(){this.normalize();let t=this.Annots(),r=this.Resources(),n=this.Contents();return{Annots:t,Resources:r,Contents:n,Font:r.lookup(a.Font,g),XObject:r.lookup(a.XObject,g),ExtGState:r.lookup(a.ExtGState,g)}}};u(it,"InheritableEntries",["Resources","MediaBox","CropBox","Rotate"]),u(it,"withContextAndParent",(t,r)=>{let n=new Map;return n.set(a.Type,a.Page),n.set(a.Parent,r),n.set(a.Resources,t.obj({})),n.set(a.MediaBox,t.obj([0,0,612,792])),new it(n,t,!1)}),u(it,"fromMapWithContext",(t,r,n=!0)=>new it(t,r,n));var rn=it,Nt=rn;var Q=class Q extends g{Parent(){return this.lookup(a.of("Parent"))}Kids(){return this.lookup(a.of("Kids"),F)}Count(){return this.lookup(a.of("Count"),y)}pushTreeNode(e){this.Kids().push(e)}pushLeafNode(e){let t=this.Kids();this.insertLeafKid(t.size(),e)}insertLeafNode(e,t){let r=this.Kids(),n=this.Count().asNumber();if(t>n)throw new jt(t,n);let o=t;for(let c=0,f=r.size();c<f;c++){if(o===0){this.insertLeafKid(c,e);return}let m=r.get(c),l=this.context.lookup(m);if(l instanceof Q){if(l.Count().asNumber()>o)return l.insertLeafNode(e,o)||m;o-=l.Count().asNumber()}l instanceof Nt&&(o-=1)}if(o===0){this.insertLeafKid(r.size(),e);return}throw new It(t,"insertLeafNode")}removeLeafNode(e,t=!0){let r=this.Kids(),n=this.Count().asNumber();if(e>=n)throw new jt(e,n);let o=e;for(let c=0,f=r.size();c<f;c++){let m=r.get(c),l=this.context.lookup(m);if(l instanceof Q)if(l.Count().asNumber()>o){l.removeLeafNode(o,t),t&&l.Kids().size()===0&&r.remove(c);return}else o-=l.Count().asNumber();if(l instanceof Nt)if(o===0){this.removeKid(c);return}else o-=1}throw new It(e,"removeLeafNode")}ascend(e){e(this);let t=this.Parent();t&&t.ascend(e)}traverse(e){let t=this.Kids();for(let r=0,n=t.size();r<n;r++){let o=t.get(r),c=this.context.lookup(o);c instanceof Q&&c.traverse(e),e(c,o)}}insertLeafKid(e,t){let r=this.Kids();this.ascend(n=>{let o=n.Count().asNumber()+1;n.set(a.of("Count"),y.of(o))}),r.insert(e,t)}removeKid(e){let t=this.Kids();t.lookup(e)instanceof Nt&&this.ascend(n=>{let o=n.Count().asNumber()-1;n.set(a.of("Count"),y.of(o))}),t.remove(e)}};u(Q,"withContext",(e,t)=>{let r=new Map;return r.set(a.of("Type"),a.of("Pages")),r.set(a.of("Kids"),e.obj([])),r.set(a.of("Count"),e.obj(0)),t&&r.set(a.of("Parent"),t),new Q(r,e)}),u(Q,"fromMapWithContext",(e,t)=>new Q(e,t));var nn=Q,Yn=nn;var{Space:Uo,CarriageReturn:$t,Newline:Vt}=s,Gt=[s.s,s.t,s.r,s.e,s.a,s.m],Ie=[s.e,s.n,s.d,s.s,s.t,s.r,s.e,s.a,s.m],w={header:[s.Percent,s.P,s.D,s.F,s.Dash],eof:[s.Percent,s.Percent,s.E,s.O,s.F],obj:[s.o,s.b,s.j],endobj:[s.e,s.n,s.d,s.o,s.b,s.j],xref:[s.x,s.r,s.e,s.f],trailer:[s.t,s.r,s.a,s.i,s.l,s.e,s.r],startxref:[s.s,s.t,s.a,s.r,s.t,s.x,s.r,s.e,s.f],true:[s.t,s.r,s.u,s.e],false:[s.f,s.a,s.l,s.s,s.e],null:[s.n,s.u,s.l,s.l],stream:Gt,streamEOF1:[...Gt,Uo,$t,Vt],streamEOF2:[...Gt,$t,Vt],streamEOF3:[...Gt,$t],streamEOF4:[...Gt,Vt],endstream:Ie,EOF1endstream:[$t,Vt,...Ie],EOF2endstream:[$t,...Ie],EOF3endstream:[Vt,...Ie]};var Tt=class Tt extends Xn{constructor(t,r,n=!1){super(t,n);u(this,"context");this.context=r}parseObject(){if(this.skipWhitespaceAndComments(),this.matchKeyword(w.true))return nt.True;if(this.matchKeyword(w.false))return nt.False;if(this.matchKeyword(w.null))return E;let t=this.bytes.peek();if(t===s.LessThan&&this.bytes.peekAhead(1)===s.LessThan)return this.parseDictOrStream();if(t===s.LessThan)return this.parseHexString();if(t===s.LeftParen)return this.parseString();if(t===s.ForwardSlash)return this.parseName();if(t===s.LeftSquareBracket)return this.parseArray();if(zt[t])return this.parseNumberOrRef();throw new de(this.bytes.position(),t)}parseNumberOrRef(){let t=this.parseRawNumber();this.skipWhitespaceAndComments();let r=this.bytes.offset();if(j[this.bytes.peek()]){let n=this.parseRawNumber();if(this.skipWhitespaceAndComments(),this.bytes.peek()===s.R)return this.bytes.assertNext(s.R),B.of(t,n)}return this.bytes.moveTo(r),y.of(t)}parseHexString(){let t="";for(this.bytes.assertNext(s.LessThan);!this.bytes.done()&&this.bytes.peek()!==s.GreaterThan;)t+=H(this.bytes.next());return this.bytes.assertNext(s.GreaterThan),S.of(t)}parseString(){let t=0,r=!1,n="";for(;!this.bytes.done();){let o=this.bytes.next();if(n+=H(o),r||(o===s.LeftParen&&(t+=1),o===s.RightParen&&(t-=1)),o===s.BackSlash?r=!r:r&&(r=!1),t===0)return A.of(n.substring(1,n.length-1))}throw new pe(this.bytes.position())}parseName(){this.bytes.assertNext(s.ForwardSlash);let t="";for(;!this.bytes.done();){let r=this.bytes.peek();if($[r]||K[r])break;t+=H(r),this.bytes.next()}return a.of(t)}parseArray(){this.bytes.assertNext(s.LeftSquareBracket),this.skipWhitespaceAndComments();let t=F.withContext(this.context);for(;this.bytes.peek()!==s.RightSquareBracket;){let r=this.parseObject();t.push(r),this.skipWhitespaceAndComments()}return this.bytes.assertNext(s.RightSquareBracket),t}parseDict(){this.bytes.assertNext(s.LessThan),this.bytes.assertNext(s.LessThan),this.skipWhitespaceAndComments();let t=new Map;for(;!this.bytes.done()&&this.bytes.peek()!==s.GreaterThan&&this.bytes.peekAhead(1)!==s.GreaterThan;){let n=this.parseName(),o=this.parseObject();t.set(n,o),this.skipWhitespaceAndComments()}this.skipWhitespaceAndComments(),this.bytes.assertNext(s.GreaterThan),this.bytes.assertNext(s.GreaterThan);let r=t.get(a.of("Type"));return r===a.of("Catalog")?Jn.fromMapWithContext(t,this.context):r===a.of("Pages")?Yn.fromMapWithContext(t,this.context):r===a.of("Page")?Nt.fromMapWithContext(t,this.context):g.fromMapWithContext(t,this.context)}parseDictOrStream(){let t=this.bytes.position(),r=this.parseDict();if(this.skipWhitespaceAndComments(),!this.matchKeyword(w.streamEOF1)&&!this.matchKeyword(w.streamEOF2)&&!this.matchKeyword(w.streamEOF3)&&!this.matchKeyword(w.streamEOF4)&&!this.matchKeyword(w.stream))return r;let n=this.bytes.offset(),o,c=r.get(a.of("Length"));c instanceof y?(o=n+c.asNumber(),this.bytes.moveTo(o),this.skipWhitespaceAndComments(),this.matchKeyword(w.endstream)||(this.bytes.moveTo(n),o=this.findEndOfStreamFallback(t))):o=this.findEndOfStreamFallback(t);let f=this.bytes.slice(n,o);return ft.of(r,f)}findEndOfStreamFallback(t){let r=1,n=this.bytes.offset();for(;!this.bytes.done()&&(n=this.bytes.offset(),this.matchKeyword(w.stream)?r+=1:this.matchKeyword(w.EOF1endstream)||this.matchKeyword(w.EOF2endstream)||this.matchKeyword(w.EOF3endstream)||this.matchKeyword(w.endstream)?r-=1:this.bytes.next(),r!==0););if(r!==0)throw new me(t);return n}};u(Tt,"forBytes",(t,r,n)=>new Tt(rt.of(t),r,n)),u(Tt,"forByteStream",(t,r,n=!1)=>new Tt(t,r,n));var on=Tt,Oe=on;var Ee=class Ee extends Oe{constructor(t,r){super(rt.fromPDFRawStream(t),t.dict.context);u(this,"alreadyParsed");u(this,"shouldWaitForTick");u(this,"firstOffset");u(this,"objectCount");let{dict:n}=t;this.alreadyParsed=!1,this.shouldWaitForTick=r||(()=>!1),this.firstOffset=n.lookup(a.of("First"),y).asNumber(),this.objectCount=n.lookup(a.of("N"),y).asNumber()}parseIntoContext(){if(this.alreadyParsed)throw new _("PDFObjectStreamParser","parseIntoContext");this.alreadyParsed=!0;let t=this.parseOffsetsAndObjectNumbers();for(let r=0,n=t.length;r<n;r++){let{objectNumber:o,offset:c}=t[r];this.bytes.moveTo(this.firstOffset+c);let f=this.parseObject(),m=B.of(o,0);this.context.assign(m,f),this.shouldWaitForTick()&&_t()}}parseOffsetsAndObjectNumbers(){let t=[];for(let r=0,n=this.objectCount;r<n;r++){this.skipWhitespaceAndComments();let o=this.parseRawInt();this.skipWhitespaceAndComments();let c=this.parseRawInt();t.push({objectNumber:o,offset:c})}return t}};u(Ee,"forStream",(t,r)=>new Ee(t,r));var sn=Ee,_n=sn;var Le=class Le{constructor(e){u(this,"alreadyParsed");u(this,"dict");u(this,"context");u(this,"bytes");u(this,"subsections");u(this,"byteWidths");this.alreadyParsed=!1,this.dict=e.dict,this.bytes=rt.fromPDFRawStream(e),this.context=this.dict.context;let t=this.dict.lookup(a.of("Size"),y),r=this.dict.lookup(a.of("Index"));if(r instanceof F){this.subsections=[];for(let o=0,c=r.size();o<c;o+=2){let f=r.lookup(o+0,y).asNumber(),m=r.lookup(o+1,y).asNumber();this.subsections.push({firstObjectNumber:f,length:m})}}else this.subsections=[{firstObjectNumber:0,length:t.asNumber()}];let n=this.dict.lookup(a.of("W"),F);this.byteWidths=[-1,-1,-1];for(let o=0,c=n.size();o<c;o++)this.byteWidths[o]=n.lookup(o,y).asNumber()}parseIntoContext(){if(this.alreadyParsed)throw new _("PDFXRefStreamParser","parseIntoContext");return this.alreadyParsed=!0,this.context.trailerInfo={Root:this.dict.get(a.of("Root")),Encrypt:this.dict.get(a.of("Encrypt")),Info:this.dict.get(a.of("Info")),ID:this.dict.get(a.of("ID"))},this.parseEntries()}parseEntries(){let e=[],[t,r,n]=this.byteWidths;for(let o=0,c=this.subsections.length;o<c;o++){let{firstObjectNumber:f,length:m}=this.subsections[o];for(let l=0;l<m;l++){let p=0;for(let C=0,L=t;C<L;C++)p=p<<8|this.bytes.next();let P=0;for(let C=0,L=r;C<L;C++)P=P<<8|this.bytes.next();let N=0;for(let C=0,L=n;C<L;C++)N=N<<8|this.bytes.next();t===0&&(p=1);let I=f+l,v={ref:B.of(I,N),offset:P,deleted:p===0,inObjectStream:p===2};e.push(v)}}return e}};u(Le,"forStream",e=>new Le(e));var an=Le,to=an;var Xt=class Xt{constructor(e,t){u(this,"name");u(this,"args");this.name=e,this.args=t||[]}clone(e){let t=new Array(this.args.length);for(let r=0,n=t.length;r<n;r++){let o=this.args[r];t[r]=o instanceof k?o.clone(e):o}return Xt.of(this.name,t)}toString(){let e="";for(let t=0,r=this.args.length;t<r;t++)e+=String(this.args[t])+" ";return e+=this.name,e}sizeInBytes(){let e=0;for(let t=0,r=this.args.length;t<r;t++){let n=this.args[t];e+=(n instanceof k?n.sizeInBytes():n.length)+1}return e+=this.name.length,e}copyBytesInto(e,t){let r=t;for(let n=0,o=this.args.length;n<o;n++){let c=this.args[n];c instanceof k?t+=c.copyBytesInto(e,t):t+=R(c,e,t),e[t++]=s.Space}return t+=R(this.name,e,t),t-r}};u(Xt,"of",(e,t)=>new Xt(e,t));var cn=Xt,un=cn;var eo=(h=>(h.NonStrokingColor="sc",h.NonStrokingColorN="scn",h.NonStrokingColorRgb="rg",h.NonStrokingColorGray="g",h.NonStrokingColorCmyk="k",h.NonStrokingColorspace="cs",h.StrokingColor="SC",h.StrokingColorN="SCN",h.StrokingColorRgb="RG",h.StrokingColorGray="G",h.StrokingColorCmyk="K",h.StrokingColorspace="CS",h.BeginMarkedContentSequence="BDC",h.BeginMarkedContent="BMC",h.EndMarkedContent="EMC",h.MarkedContentPointWithProps="DP",h.MarkedContentPoint="MP",h.DrawObject="Do",h.ConcatTransformationMatrix="cm",h.PopGraphicsState="Q",h.PushGraphicsState="q",h.SetFlatness="i",h.SetGraphicsStateParams="gs",h.SetLineCapStyle="J",h.SetLineDashPattern="d",h.SetLineJoinStyle="j",h.SetLineMiterLimit="M",h.SetLineWidth="w",h.SetTextMatrix="Tm",h.SetRenderingIntent="ri",h.AppendRectangle="re",h.BeginInlineImage="BI",h.BeginInlineImageData="ID",h.EndInlineImage="EI",h.ClipEvenOdd="W*",h.ClipNonZero="W",h.CloseAndStroke="s",h.CloseFillEvenOddAndStroke="b*",h.CloseFillNonZeroAndStroke="b",h.ClosePath="h",h.AppendBezierCurve="c",h.CurveToReplicateFinalPoint="y",h.CurveToReplicateInitialPoint="v",h.EndPath="n",h.FillEvenOddAndStroke="B*",h.FillEvenOdd="f*",h.FillNonZeroAndStroke="B",h.FillNonZero="f",h.LegacyFillNonZero="F",h.LineTo="l",h.MoveTo="m",h.ShadingFill="sh",h.StrokePath="S",h.BeginText="BT",h.EndText="ET",h.MoveText="Td",h.MoveTextSetLeading="TD",h.NextLine="T*",h.SetCharacterSpacing="Tc",h.SetFontAndSize="Tf",h.SetTextHorizontalScaling="Tz",h.SetTextLineHeight="TL",h.SetTextRenderingMode="Tr",h.SetTextRise="Ts",h.SetWordSpacing="Tw",h.ShowText="Tj",h.ShowTextAdjusted="TJ",h.ShowTextLine="'",h.ShowTextLineAndSpace='"',h.Type3D0="d0",h.Type3D1="d1",h.BeginCompatibilitySection="BX",h.EndCompatibilitySection="EX",h))(eo||{}),fn=eo;var zo={deflate(){throw Error("Read only")}},dn=class extends X{constructor(t,r){super(t);u(this,"contentsCache");u(this,"encode");u(this,"computeContents",()=>{let t=this.getUnencodedContents();return this.encode?zo.deflate(t):t});this.encode=r,r&&t.set(a.of("Filter"),a.of("FlateDecode")),this.contentsCache=qe.populatedBy(this.computeContents)}getContents(){return this.contentsCache.access()}getContentsSize(){return this.contentsCache.access().length}getUnencodedContents(){throw new M(this.constructor.name,"getUnencodedContents")}},ro=dn;var qt=class qt extends ro{constructor(t,r,n=!0){super(t,n);u(this,"operators");this.operators=r}push(...t){this.operators.push(...t)}clone(t){let r=new Array(this.operators.length);for(let c=0,f=this.operators.length;c<f;c++)r[c]=this.operators[c].clone(t);let{dict:n,encode:o}=this;return qt.of(n.clone(t),r,o)}getContentsString(){let t="";for(let r=0,n=this.operators.length;r<n;r++)t+=`${this.operators[r]}
`;return t}getUnencodedContents(){let t=new Uint8Array(this.getUnencodedContentsSize()),r=0;for(let n=0,o=this.operators.length;n<o;n++)r+=this.operators[n].copyBytesInto(t,r),t[r++]=s.Newline;return t}getUnencodedContentsSize(){let t=0;for(let r=0,n=this.operators.length;r<n;r++)t+=this.operators[r].sizeInBytes()+1;return t}};u(qt,"of",(t,r,n=!0)=>new qt(t,r,n));var ln=qt,Me=ln;var ze=class ze{constructor(e){u(this,"seed");this.seed=e}nextInt(){let e=Math.sin(this.seed++)*1e4;return e-Math.floor(e)}};u(ze,"withSeed",e=>new ze(e));var Ue=ze;var Ko={deflate(){throw Error("Read only")}},Ho=([i],[e])=>i.objectNumber-e.objectNumber,Ke=class Ke{constructor(){u(this,"largestObjectNumber");u(this,"header");u(this,"trailerInfo");u(this,"rng");u(this,"indirectObjects");u(this,"pushGraphicsStateContentStreamRef");u(this,"popGraphicsStateContentStreamRef");this.largestObjectNumber=0,this.header=De.forVersion(1,7),this.trailerInfo={},this.indirectObjects=new Map,this.rng=Ue.withSeed(1)}assign(e,t){this.indirectObjects.set(e,t),e.objectNumber>this.largestObjectNumber&&(this.largestObjectNumber=e.objectNumber)}nextRef(){return this.largestObjectNumber+=1,B.of(this.largestObjectNumber)}register(e){let t=this.nextRef();return this.assign(t,e),t}delete(e){return this.indirectObjects.delete(e)}lookupMaybe(e,...t){let r=t.includes(E),n=e instanceof B?this.indirectObjects.get(e):e;if(!(!n||n===E&&!r)){for(let o=0,c=t.length;o<c;o++){let f=t[o];if(f===E){if(n===E)return n}else if(n instanceof f)return n}throw new ct(t,n)}}lookup(e,...t){let r=e instanceof B?this.indirectObjects.get(e):e;if(t.length===0)return r;for(let n=0,o=t.length;n<o;n++){let c=t[n];if(c===E){if(r===E)return r}else if(r instanceof c)return r}throw new ct(t,r)}getObjectRef(e){let t=Array.from(this.indirectObjects.entries());for(let r=0,n=t.length;r<n;r++){let[o,c]=t[r];if(c===e)return o}}enumerateIndirectObjects(){return Array.from(this.indirectObjects.entries()).sort(Ho)}obj(e){if(e instanceof k)return e;if(e==null)return E;if(typeof e=="string")return a.of(e);if(typeof e=="number")return y.of(e);if(typeof e=="boolean")return e?nt.True:nt.False;if(Array.isArray(e)){let t=F.withContext(this);for(let r=0,n=e.length;r<n;r++)t.push(this.obj(e[r]));return t}else{let t=g.withContext(this),r=Object.keys(e);for(let n=0,o=r.length;n<o;n++){let c=r[n],f=e[c];f!==void 0&&t.set(a.of(c),this.obj(f))}return t}}stream(e,t={}){return ft.of(this.obj(t),Ve(e))}flateStream(e,t={}){return this.stream(Ko.deflate(Ve(e)),{...t,Filter:"FlateDecode"})}contentStream(e,t={}){return Me.of(this.obj(t),e)}formXObject(e,t={}){return this.contentStream(e,{BBox:this.obj([0,0,0,0]),Matrix:this.obj([1,0,0,1,0,0]),...t,Type:"XObject",Subtype:"Form"})}getPushGraphicsStateContentStream(){if(this.pushGraphicsStateContentStreamRef)return this.pushGraphicsStateContentStreamRef;let e=this.obj({}),t=un.of(fn.PushGraphicsState),r=Me.of(e,[t]);return this.pushGraphicsStateContentStreamRef=this.register(r),this.pushGraphicsStateContentStreamRef}getPopGraphicsStateContentStream(){if(this.popGraphicsStateContentStreamRef)return this.popGraphicsStateContentStreamRef;let e=this.obj({}),t=un.of(fn.PopGraphicsState),r=Me.of(e,[t]);return this.popGraphicsStateContentStreamRef=this.register(r),this.popGraphicsStateContentStreamRef}addRandomSuffix(e,t=4){return`${e}-${Math.floor(this.rng.nextInt()*10**t)}`}};u(Ke,"create",()=>new Ke);var mn=Ke,no=mn;var He=class He extends Oe{constructor(t,r=1/0,n=!1,o=!1){super(rt.of(t),no.create(),o);u(this,"objectsPerTick");u(this,"throwOnInvalidObject");u(this,"alreadyParsed",!1);u(this,"parsedObjects",0);u(this,"shouldWaitForTick",()=>(this.parsedObjects+=1,this.parsedObjects%this.objectsPerTick===0));this.objectsPerTick=r,this.throwOnInvalidObject=n}parseDocument(){if(this.alreadyParsed)throw new _("PDFParser","parseDocument");this.alreadyParsed=!0,this.context.header=this.parseHeader();let t;for(;!this.bytes.done();){this.parseDocumentSection();let r=this.bytes.offset();if(r===t)throw new he(this.bytes.position());t=r}return this.maybeRecoverRoot(),this.context.lookup(B.of(0))&&(console.warn("Removing parsed object: 0 0 R"),this.context.delete(B.of(0))),this.context}maybeRecoverRoot(){let t=n=>n instanceof g&&n.lookup(a.of("Type"))===a.of("Catalog"),r=this.context.lookup(this.context.trailerInfo.Root);if(!t(r)){let n=this.context.enumerateIndirectObjects();for(let o=0,c=n.length;o<c;o++){let[f,m]=n[o];t(m)&&(this.context.trailerInfo.Root=f)}}}parseHeader(){for(;!this.bytes.done();){if(this.matchKeyword(w.header)){let t=this.parseRawInt();this.bytes.assertNext(s.Period);let r=this.parseRawInt(),n=De.forVersion(t,r);return this.skipBinaryHeaderComment(),n}this.bytes.next()}throw new xe(this.bytes.position())}parseIndirectObjectHeader(){this.skipWhitespaceAndComments();let t=this.parseRawInt();this.skipWhitespaceAndComments();let r=this.parseRawInt();if(this.skipWhitespaceAndComments(),!this.matchKeyword(w.obj))throw new ye(this.bytes.position(),w.obj);return B.of(t,r)}matchIndirectObjectHeader(){let t=this.bytes.offset();try{return this.parseIndirectObjectHeader(),!0}catch{return this.bytes.moveTo(t),!1}}parseIndirectObject(){let t=this.parseIndirectObjectHeader();this.skipWhitespaceAndComments();let r=this.parseObject();return this.skipWhitespaceAndComments(),this.matchKeyword(w.endobj),r instanceof ft&&r.dict.lookup(a.of("Type"))===a.of("ObjStm")?_n.forStream(r,this.shouldWaitForTick).parseIntoContext():r instanceof ft&&r.dict.lookup(a.of("Type"))===a.of("XRef")?to.forStream(r).parseIntoContext():this.context.assign(t,r),t}tryToParseInvalidIndirectObject(){let t=this.bytes.position(),r=`Trying to parse invalid object: ${JSON.stringify(t)})`;if(this.throwOnInvalidObject)throw new Error(r);console.warn(r);let n=this.parseIndirectObjectHeader();console.warn(`Invalid object ref: ${n}`),this.skipWhitespaceAndComments();let o=this.bytes.offset(),c=!0;for(;!this.bytes.done()&&(this.matchKeyword(w.endobj)&&(c=!1),!!c);)this.bytes.next();if(c)throw new le(t);let f=this.bytes.offset()-w.endobj.length,m=On.of(this.bytes.slice(o,f));return this.context.assign(n,m),n}parseIndirectObjects(){for(this.skipWhitespaceAndComments();!this.bytes.done()&&j[this.bytes.peek()];){let t=this.bytes.offset();try{this.parseIndirectObject()}catch{this.bytes.moveTo(t),this.tryToParseInvalidIndirectObject()}this.skipWhitespaceAndComments(),this.skipJibberish(),this.shouldWaitForTick()&&_t()}}maybeParseCrossRefSection(){if(this.skipWhitespaceAndComments(),!this.matchKeyword(w.xref))return;this.skipWhitespaceAndComments();let t=-1,r=vn.createEmpty();for(;!this.bytes.done()&&j[this.bytes.peek()];){let n=this.parseRawInt();this.skipWhitespaceAndComments();let o=this.parseRawInt();this.skipWhitespaceAndComments();let c=this.bytes.peek();if(c===s.n||c===s.f){let f=B.of(t,o);this.bytes.next()===s.n?r.addEntry(f,n):r.addDeletedEntry(f,n),t+=1}else t=n;this.skipWhitespaceAndComments()}return r}maybeParseTrailerDict(){if(this.skipWhitespaceAndComments(),!this.matchKeyword(w.trailer))return;this.skipWhitespaceAndComments();let t=this.parseDict(),{context:r}=this;r.trailerInfo={Root:t.get(a.of("Root"))||r.trailerInfo.Root,Encrypt:t.get(a.of("Encrypt"))||r.trailerInfo.Encrypt,Info:t.get(a.of("Info"))||r.trailerInfo.Info,ID:t.get(a.of("ID"))||r.trailerInfo.ID}}maybeParseTrailer(){if(this.skipWhitespaceAndComments(),!this.matchKeyword(w.startxref))return;this.skipWhitespaceAndComments();let t=this.parseRawInt();return this.skipWhitespace(),this.matchKeyword(w.eof),this.skipWhitespaceAndComments(),this.matchKeyword(w.eof),this.skipWhitespaceAndComments(),Cn.forLastCrossRefSectionOffset(t)}parseDocumentSection(){this.parseIndirectObjects(),this.maybeParseCrossRefSection(),this.maybeParseTrailerDict(),this.maybeParseTrailer(),this.skipJibberish()}skipJibberish(){for(this.skipWhitespaceAndComments();!this.bytes.done();){let t=this.bytes.offset(),r=this.bytes.peek();if(r>=s.Space&&r<=s.Tilde&&(this.matchKeyword(w.xref)||this.matchKeyword(w.trailer)||this.matchKeyword(w.startxref)||this.matchIndirectObjectHeader())){this.bytes.moveTo(t);break}this.bytes.next()}}skipBinaryHeaderComment(){this.skipWhitespaceAndComments();try{let t=this.bytes.offset();this.parseIndirectObjectHeader(),this.bytes.moveTo(t)}catch{this.bytes.next(),this.skipWhitespaceAndComments()}}};u(He,"forBytesWithOptions",(t,r,n,o)=>new He(t,r,n,o));var pn=He,oo=pn;return lo(Wo);})();

  const title = 'PDF Review Import';
  function fail(message) {
    throw Error(message);
  }
  const clean = (s) =>
    String(s || '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .trim();
  function extract(bytes) {
    if (!bytes.length || bytes.length > 67108864) fail('Choose a PDF up to 64 MiB.');
    if (!String.fromCharCode(...bytes.slice(0, 1024)).includes('%PDF-')) fail('Select a PDF file.');
    const ctx = pdfCore.Parser.forBytesWithOptions(bytes, Infinity, true).parseDocument();
    if (ctx.trailerInfo.Encrypt) fail('Open an unencrypted review copy.');
    const get = (o, key) => o?.lookup?.(pdfCore.Name.of(key));
    const text = (o, k) => clean(get(o, k)?.decodeText?.());
    const list = (a) => a?.asArray?.().map((v) => ctx.lookup(v)) || [];
    const nums = (a) => list(a).map((v) => v?.asNumber?.());
    function box(raw) {
      if (raw.length !== 4 || !raw.every(Number.isFinite)) return null;
      const [x, y, u, v] = raw;
      return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)];
    }
    const seen = new Set(),
      pages = [];
    let skipped = 0,
      total = 0,
      points = 0,
      characters = 0;
    function page(node, inherited, depth) {
      if (!node || depth > 64 || seen.has(node) || seen.size > 10000)
        fail('Invalid or excessively deep PDF page tree.');
      seen.add(node);
      const opts = { ...inherited };
      for (const k of ['MediaBox', 'CropBox', 'Rotate']) opts[k] = get(node, k) || opts[k];
      const kids = get(node, 'Kids');
      if (kids) {
        for (const kid of list(kids)) page(kid, opts, depth + 1);
        return;
      }
      const media = box(nums(opts.MediaBox)),
        crop = box(nums(opts.CropBox)) || media;
      const rotation = (((opts.Rotate?.asNumber?.() || 0) % 360) + 360) % 360;
      if (!media || !crop || rotation % 90) fail('Unsupported page geometry.');
      const x = Math.max(media[0], crop[0]),
        y = Math.max(media[1], crop[1]);
      const w = Math.min(media[2], crop[2]) - x,
        h = Math.min(media[3], crop[3]) - y;
      if (!(w > 0 && h > 0)) fail('Invalid PDF crop box.');
      function point(X, Y) {
        const u = (X - x) / w,
          v = (Y - y) / h;
        return [
          [u, 1 - v],
          [v, u],
          [1 - u, v],
          [1 - v, 1 - u],
        ][rotation / 90];
      }
      const result = { index: pages.length, ratio: rotation % 180 ? h / w : w / h, notes: [] };
      pages.push(result);
      const entries = new Map();
      for (const a of list(get(node, 'Annots'))) {
        const kind = text(a, 'Subtype');
        if (['Link', 'Popup', 'Widget'].includes(kind)) continue;
        if (
          ![
            'Text',
            'FreeText',
            'Highlight',
            'Underline',
            'Squiggly',
            'StrikeOut',
            'Caret',
            'Stamp',
            'Square',
            'Circle',
            'Ink',
            'Line',
            'Polygon',
            'PolyLine',
            'Redact',
            'FileAttachment',
          ].includes(kind)
        ) {
          skipped++;
          continue;
        }
        if (++total > 1500) fail('Import at most 1,500 annotations at once.');
        const contents =
          text(a, 'Contents') ||
          text(a, 'RC')
            .replace(/<[^>]*>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        characters += contents.length + text(a, 'T').length;
        if (characters > 500000) fail('Import fewer comments at once.');
        if (contents.length > 12000) fail('One comment exceeds 12,000 characters.');
        const rect = box(nums(get(a, 'Rect'))),
          parent = get(a, 'IRT');
        const author = text(a, 'T') || 'Reviewer';
        const note = { uid: text(a, 'NM'), kind, author, contents, parent, rect, marks: [], replies: [] };
        const quad = nums(get(a, 'QuadPoints'));
        for (let i = 0; i + 7 < quad.length; i += 8) {
          const q = quad.slice(i, i + 8);
          if (q.every(Number.isFinite)) note.marks.push([0, 2, 6, 4].map((j) => point(q[j], q[j + 1])));
        }
        const paths = kind === 'Ink' ? list(get(a, 'InkList')) : [get(a, kind === 'Line' ? 'L' : 'Vertices')];
        for (const path of paths) {
          const values = nums(path);
          if (values.length >= 4 && values.length % 2 === 0 && values.every(Number.isFinite)) {
            const pts = [];
            for (let i = 0; i < values.length; i += 2) pts.push(point(values[i], values[i + 1]));
            note.marks.push(pts);
          }
        }
        points += note.marks.reduce((sum, m) => sum + m.length, 0);
        if (points > 100000) fail('Too many annotation points.');
        if (rect) {
          const [l, b, r, t] = rect;
          note.pin = point((l + r) / 2, (b + t) / 2);
          if (
            !note.marks.length &&
            [
              'FreeText',
              'Highlight',
              'Underline',
              'StrikeOut',
              'Squiggly',
              'Circle',
              'Square',
              'Redact',
            ].includes(kind)
          )
            note.marks.push([point(l, t), point(r, t), point(r, b), point(l, b)]);
        }
        entries.set(a, note);
      }
      for (const n of entries.values()) {
        let root = n;
        const chain = new Set([n]);
        while (entries.has(root.parent) && !chain.has(entries.get(root.parent))) {
          root = entries.get(root.parent);
          chain.add(root);
        }
        if (root !== n && root.pin) {
          root.replies.push({ author: n.author, contents: n.contents });
          continue;
        }
        if (!n.pin) n.pin = n.marks[0]?.[0];
        if (!n.pin || n.pin.some((v) => !Number.isFinite(v) || v < -0.03 || v > 1.03)) {
          skipped++;
          continue;
        }
        result.notes.push(n);
      }
      for (const n of result.notes) delete n.parent;
    }
    page(get(ctx.lookup(ctx.trailerInfo.Root), 'Pages'), {}, 0);
    return { pages, skipped };
  }
  function targets(doc) {
    const out = [];
    for (const spread of doc.spreads) {
      if (spread.artboardCount) {
        for (const board of spread.artboards)
          out.push({
            node: board.node,
            box: board.spreadBaseBox,
            label: board.description || 'Artboard',
            board: true,
          });
      } else {
        const box = spread.baseBox,
          count = spread.pageCount || 1,
          vertical = spread.isVerticalPageStack;
        const width = box.width / (vertical ? 1 : count),
          height = box.height / (vertical ? count : 1);
        for (let i = 0; i < count; i++)
          out.push({
            node: spread,
            label: 'Page ' + (spread.firstPageIndex + i + 1),
            box: {
              x: box.x + (vertical ? 0 : i * width),
              y: box.y + (vertical ? i * height : 0),
              width,
              height,
            },
          });
      }
    }
    return out;
  }
  const states = ['Open', 'In Progress', 'Resolved'];
  const flat = (s) => clean(s).replace(/\s+/g, ' ');
  const keyText = (s) => flat(s).split('↳')[0].replace(/\s/g, '');
  function scan(options) {
    const rows = [],
      visited = [];
    for (const t of options) {
      if (visited.some((v) => v.isSameNode(t.node))) continue;
      visited.push(t.node);
      const candidates = options.filter((p) => p.node.isSameNode(t.node));
      for (const root of t.node.children) {
        const header = /^PDF Review · (.+) · (\d+)$/.exec(root.userDescription);
        if (!header || !root.isContainerNode) continue;
        for (const layer of root.children) {
          const m = /^(?:\[(Open|In Progress|Resolved)\] )?(\d+) · (.+) · (\w+)$/.exec(layer.userDescription);
          if (!m || !layer.isContainerNode) continue;
          const nodes = Array.from(layer.children);
          const marker = nodes.find((x) => x.isShapeNode && x.userDescription === 'Marker ' + m[2]);
          const comment = nodes.find((x) => x.isArtTextNode && /^Comment \d+/.test(x.userDescription));
          if (!marker || !comment) continue;
          const box = marker.spreadBaseBox,
            x = box.x + box.width / 2,
            y = box.y + box.height / 2;
          const target =
            candidates.find(
              ({ box: b }) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height,
            ) || t;
          const number = nodes.find(
            (v) => v.isArtTextNode && v.userDescription.startsWith('Number ' + m[2] + ' · '),
          );
          const uid = number?.userDescription.slice(('Number ' + m[2] + ' · ').length) || '';
          const body = flat(comment.storyInterface.story.getText());
          const prefix = m[3] + ' — ' + m[4];
          rows.push({
            source: header[1],
            page: +header[2],
            id: m[2],
            author: m[3],
            kind: m[4],
            state: m[1] || states[0],
            body: body.startsWith(prefix) ? body.slice(prefix.length).trim() : body,
            uid,
            root,
            layer,
            marker,
            target,
            pin: [(x - target.box.x) / target.box.width, (y - target.box.y) / target.box.height],
          });
        }
      }
    }
    return rows;
  }
  function activate(doc, target) {
    const spread = target.board ? target.node.spread : target.node;
    if (!doc.currentSpread.isSameNode(spread))
      doc.executeCommand(require('/commands').DocumentCommand.createSetCurrentSpread(spread));
  }
  function status(doc, row, value) {
    const { DocumentCommand: C, CompoundCommandBuilder: Batch } = require('/commands');
    if (!states.includes(value) || row.layer.isLocked || row.root.isLocked || row.target.node.isLocked)
      fail('Unlock the review layer first.');
    activate(doc, row.target);
    const b = Batch.create();
    b.addCommand(
      C.createSetDescription(
        row.layer.selfSelection,
        '[' + value + '] ' + row.id + ' · ' + row.author + ' · ' + row.kind,
      ),
    );
    if (row.layer.isVisible !== (value !== 'Resolved'))
      b.addCommand(C.createSetVisibility(row.layer.selfSelection, value !== 'Resolved'));
    doc.executeCommand(b.createCommand());
    row.state = value;
  }
  function focus(doc, row) {
    const C = require('/commands').DocumentCommand;
    if (row.layer.isLocked || row.root.isLocked || row.target.node.isLocked)
      fail('Unlock the review layer first.');
    activate(doc, row.target);
    for (const v of [row.root, row.layer, row.marker])
      if (!v.isVisible) doc.executeCommand(C.createSetVisibility(v.selfSelection, true));
    doc.selection = [row.marker];
  }
  // Prefer PDF annotation names. A fallback match must be unambiguous in both directions.
  function transfer(old, pages) {
    const fresh = pages.flatMap((page) => page.notes.map((n) => ({ n, page: page.index + 1 })));
    const taken = new Set();
    function match(predicate) {
      const available = old.filter((r) => !taken.has(r));
      const hits = new Map(),
        claimed = new Set();
      for (const entry of fresh) {
        if (entry.n.state) continue;
        const matches = available.filter((r) => predicate(r, entry.n, entry.page));
        if (matches.length !== 1) continue;
        const r = matches[0];
        if (claimed.has(r)) hits.delete(r);
        else hits.set(r, entry.n);
        claimed.add(r);
      }
      for (const [r, n] of hits) {
        n.state = r.state;
        taken.add(r);
      }
    }
    match((r, n) => n.uid && n.uid === r.uid && r.kind === n.kind);
    const similar = (r, n, page) =>
      r.page === page &&
      (!r.uid || !n.uid) &&
      r.author === flat(n.author).slice(0, 40) &&
      r.kind === n.kind &&
      keyText(r.body) === keyText(n.contents || n.kind);
    match(
      (r, n, page) => similar(r, n, page) && Math.hypot(n.pin[0] - r.pin[0], n.pin[1] - r.pin[1]) < 0.025,
    );
    match(similar);
    return taken.size;
  }
  function update(doc, config, source, rows) {
    const { DocumentCommand: C } = require('/commands');
    const pages = config.pairs.map(([p]) => p);
    const old = rows.filter((r) => r.source === source && pages.some((p) => p.index + 1 === r.page));
    const roots = [...new Set(old.map((r) => r.root))];
    if (roots.some((v) => v.isLocked || v.parent.isLocked)) fail('Unlock the old review layers first.');
    const kept = transfer(old, pages),
      pos = doc.history.position;
    try {
      const result = render(
        doc,
        { ...config, pairs: config.pairs.filter(([p]) => p.notes.length), repeat: true },
        source,
      );
      for (const root of roots) {
        activate(doc, old.find((r) => r.root === root).target);
        doc.executeCommand(C.createSetDescription(root.selfSelection, 'Archived · ' + root.userDescription));
        if (root.isVisible) doc.executeCommand(C.createSetVisibility(root.selfSelection, false));
      }
      return { ...result, kept, archived: roots.length };
    } catch (e) {
      if (doc.history.position > pos) doc.history.position = pos;
      throw e;
    }
  }
  function review(doc, options, rows) {
    const { Dialog, DialogResult } = require('/dialog');
    const ok = (d) => d.runModal().value === DialogResult.Ok.value;
    const authors = [...new Set(rows.map((r) => r.author))].sort(),
      sources = [...new Set(rows.map((r) => r.source))];
    const locations = options.filter((t) => rows.some((r) => r.target === t));
    const location = (t) => (t.board ? 'Artboard ' + (options.indexOf(t) + 1) + ' · ' : '') + t.label;
    const label = (r) => location(r.target) + '   /   #' + r.id + '   /   ' + r.author;
    const dlg = Dialog.create('Review Manager');
    dlg.initialWidth = 560;
    const g = dlg.addColumn().addGroup(rows.length + ' comments');
    g.addStaticText(
      '',
      states.map((v) => v + ' ' + rows.filter((r) => r.state === v).length).join('     ·     '),
    );
    const action = g.addComboBox(
      'Action',
      [
        'Review comments',
        'Update from revised PDF',
        'Import another PDF',
        'Hide review layers',
        'Show active comments',
      ],
      0,
    );
    const source = g.addComboBox('Review', ['All reviews', ...sources], sources.length === 1 ? 1 : 0);
    const author = g.addComboBox('Author', ['All authors', ...authors], 0);
    const target = g.addComboBox('Location', ['All pages and artboards', ...locations.map(location)], 0);
    const state = g.addComboBox('Status', ['All statuses', ...states], 0);
    const search = g.addTextBox('Search', '');
    function enable() {
      for (const c of [author, target, state, search]) c.isEnabled = action.selectedIndex === 0;
      source.isEnabled = action.selectedIndex !== 2;
    }
    action.onValueChangedHandler = enable;
    enable();
    if (!ok(dlg)) return null;
    const file = sources[source.selectedIndex - 1],
      kind = action.selectedIndex;
    if (kind === 2) return {};
    if (kind === 1) {
      if (!file) fail('Choose a single review to update.');
      return { file };
    }
    const selected = rows.filter((r) => !file || r.source === file);
    if (kind === 3 || kind === 4) {
      const { DocumentCommand: C } = require('/commands');
      const pos = doc.history.position,
        spread = doc.currentSpread;
      try {
        for (const root of new Set(selected.map((r) => r.root))) {
          const group = selected.filter((r) => r.root === root);
          activate(doc, group[0].target);
          if (root.isVisible !== (kind === 4))
            doc.executeCommand(C.createSetVisibility(root.selfSelection, kind === 4));
          if (kind === 4)
            for (const r of group)
              if (r.layer.isVisible !== (r.state !== 'Resolved'))
                doc.executeCommand(C.createSetVisibility(r.layer.selfSelection, r.state !== 'Resolved'));
        }
        if (!doc.currentSpread.isSameNode(spread)) doc.executeCommand(C.createSetCurrentSpread(spread));
      } catch (e) {
        if (doc.history.position > pos) doc.history.position = pos;
        throw e;
      }
      return null;
    }
    const query = flat(search.text).toLowerCase();
    const filtered = selected.filter(
      (r) =>
        (!author.selectedIndex || authors[author.selectedIndex - 1] === r.author) &&
        (!target.selectedIndex || locations[target.selectedIndex - 1] === r.target) &&
        (!state.selectedIndex || states[state.selectedIndex - 1] === r.state) &&
        (r.author + ' ' + r.kind + ' ' + r.body).toLowerCase().includes(query),
    );
    if (!filtered.length) fail('No comments match these filters.');
    let index = 0;
    while (true) {
      const d = Dialog.create('Review Manager');
      d.initialWidth = 620;
      const panel = d.addColumn().addGroup(filtered.length + ' matching comments');
      const pick = panel.addComboBox(
        'Comment',
        filtered.map((r) => r.state + ' · ' + label(r) + ' · ' + r.body.slice(0, 43)),
        index,
      );
      const info = panel.addStaticText('', ''),
        body = panel.addTextBox('Text', '');
      body.isMultiLine = true;
      body.rowSpan = 4;
      body.isEnabled = false;
      const next = panel.addComboBox('Status', states, 0);
      const done = panel.addComboBox(
        'On OK',
        ['Save and next', 'Save and close', 'Save and locate marker'],
        filtered.length === 1 ? 1 : 0,
      );
      const show = () => {
        const r = filtered[pick.selectedIndex];
        info.text = r.source.slice(0, 45) + ' · PDF ' + r.page + ' · ' + r.kind;
        body.text = r.body.replace(/↳ /g, '\n↳ ');
        next.selectedIndex = states.indexOf(r.state);
      };
      pick.onValueChangedHandler = show;
      show();
      panel.addStaticText(
        '',
        'Edit text in Layers. Locating a resolved marker reveals it until you hide it again.',
      );
      if (!ok(d)) return null;
      index = pick.selectedIndex;
      const row = filtered[index],
        value = states[next.selectedIndex];
      if (value !== row.state || (value === 'Resolved' && row.layer.isVisible)) status(doc, row, value);
      if (done.selectedIndex === 2) focus(doc, row);
      if (done.selectedIndex || ++index >= filtered.length) return null;
    }
  }

  function choose(data, options, previous = []) {
    const { Dialog, DialogResult } = require('/dialog');
    const pages = data.pages.filter((p) => p.notes.length || previous.some((r) => r.page === p.index + 1));
    if (!pages.length) fail('No supported PDF annotations found. Flattened marks have no comment data.');
    const boards = options.some((t) => t.board);
    const dlg = Dialog.create(title);
    dlg.initialWidth = 520;
    const g = dlg.addColumn().addGroup('Review layers');
    const count = pages.reduce((v, p) => v + p.notes.length, 0);
    g.addStaticText(
      '',
      count +
        ' comments on ' +
        pages.length +
        ' of ' +
        data.pages.length +
        ' PDF pages · ' +
        data.skipped +
        ' skipped',
    );
    const start = g.addComboBox(
      boards ? 'PDF page 1 starts at' : 'First target',
      options.map((t, i) => i + 1 + ' · ' + t.label),
      0,
    );
    const cards = g.addSwitch('Show editable comment cards', true);
    const marks = g.addSwitch('Draw highlights and markup', true);
    const repeat = previous.length
      ? { value: true }
      : g.addSwitch('Allow another copy of existing review layers', false);
    if (previous.length)
      g.addStaticText('', 'Mapped pages replace their review layers. Old layers are hidden as archives.');
    g.addStaticText('', 'Hide review layers before exporting or printing.');
    if (dlg.runModal().value !== DialogResult.Ok.value) return null;
    const pairs = [];
    for (let i = 0; i < pages.length; i += 8) {
      const confirm = Dialog.create('Map PDF pages');
      confirm.initialWidth = 540;
      const panel = confirm.addColumn().addGroup(boards ? 'Choose artboards' : 'Choose document pages');
      const labels = [
        'Skip',
        ...options.map(
          (t, j) =>
            j +
            1 +
            ' · ' +
            t.label +
            '  (' +
            Math.round(t.box.width) +
            ' × ' +
            Math.round(t.box.height) +
            ')',
        ),
      ];
      const controls = pages.slice(i, i + 8).map((p) => {
        const prior = previous.find((r) => r.page === p.index + 1);
        const j =
          prior && start.selectedIndex === 0 ? options.indexOf(prior.target) : start.selectedIndex + p.index;
        return [
          p,
          panel.addComboBox(
            'PDF ' +
              (p.index + 1) +
              ' · ' +
              p.notes.length +
              ' notes · ' +
              (p.ratio > 1 ? 'landscape' : 'portrait'),
            labels,
            p.notes.length && j < options.length ? j + 1 : 0,
          ),
        ];
      });
      panel.addStaticText(
        '',
        previous.length
          ? 'Mapping a page with no notes only archives its old review.'
          : 'Each PDF page is scaled to its target. Check order and orientation.',
      );
      if (confirm.runModal().value !== DialogResult.Ok.value) return null;
      for (const [p, c] of controls) if (c.selectedIndex > 0) pairs.push([p, options[c.selectedIndex - 1]]);
    }
    if (new Set(pairs.map((pair) => pair[1])).size !== pairs.length)
      fail('Choose a different target for each PDF page.');
    if (!pairs.length) return null;
    return { pairs, cards: cards.value, marks: marks.value, repeat: repeat.value };
  }
  function render(doc, config, filename) {
    const N = require('/nodes'),
      { AddChildNodesCommandBuilder: Add } = require('/commands');
    const { CurveBuilder, PolyCurve, Rectangle } = require('/geometry');
    const { ShapeEllipse, ShapeRectangle } = require('/shapes');
    const { LineStyleDescriptor } = require('/linestyle');
    const { StoryBuilder } = require('/storybuilder');
    const { Colour } = require('/colours'),
      { FillDescriptor } = require('/fills');
    const ink = (r, g, b, alpha = 255) => FillDescriptor.createSolid(Colour.createRGBA8({ r, g, b, alpha }));
    const navy = ink(29, 40, 65),
      paper = ink(255, 249, 217),
      gold = ink(255, 181, 54),
      red = ink(222, 66, 79);
    const before = doc.history.position;
    let imported = 0,
      replies = 0,
      duplicates = 0,
      compact = 0;
    function builder(parent) {
      const b = Add.create();
      b.setInsertionTarget(parent);
      return b;
    }
    function layer(parent, name) {
      const b = builder(parent);
      b.addNode(N.ContainerNodeDefinition.create(name));
      const cmd = b.createCommand(false);
      doc.executeCommand(cmd);
      const v = cmd.newNodes[0];
      if (!v || !v.parent.isSameNode(parent)) fail('Unable to create the review layer.');
      return v;
    }
    try {
      for (const [page, target] of config.pairs) {
        const { box, node } = target;
        if (!node || node.isLocked || !(box.width > 0 && box.height > 0))
          fail('Target is locked or unavailable.');
        const name = 'PDF Review · ' + filename + ' · ' + (page.index + 1);
        if (!config.repeat && Array.from(node.children).some((v) => v.userDescription === name)) {
          duplicates++;
          continue;
        }
        activate(doc, target);
        const root = layer(node, name);
        const unit = Math.min(box.width / 400, box.height / 520);
        const from = ([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
        let next = box.y + 6 * unit;
        const pins = page.notes.map((note) => from(note.pin)).sort((a, b) => a.y - b.y);
        for (const [index, n] of page.notes.entries()) {
          const id = String(index + 1);
          const body = [
            n.contents || n.kind,
            ...n.replies.map((r) => '↳ ' + r.author + ' — ' + r.contents),
          ].join('\n');
          const parent = layer(
            root,
            '[' + (n.state || 'Open') + '] ' + id + ' · ' + flat(n.author).slice(0, 40) + ' · ' + n.kind,
          );
          const b = builder(parent);
          function add(def, label) {
            def.userDescription = label;
            b.addNode(def);
          }
          function shape(x, y, w, h, paint, ellipse, label) {
            add(
              N.ShapeNodeDefinition.create(
                (ellipse ? ShapeEllipse : ShapeRectangle).create(),
                new Rectangle(x, y, w, h),
                paint,
              ),
              label,
            );
          }
          function text(x, y, lines, height, paint, label) {
            const sb = StoryBuilder.create();
            sb.setToArtisticTextDefaultStyle(doc.dpi, doc.format);
            const ga = sb.glyphAtts.clone();
            ga.height = height;
            ga.brushFill = paint;
            sb.setGlyphAtts(ga);
            lines.forEach((s, i) => {
              if (i) sb.addParagraphBreak();
              sb.addText(s);
            });
            add(N.ArtTextNodeDefinition.createFromStoryBuilder({ x, y }, sb), label);
          }
          if (config.marks)
            for (const mark of n.marks) {
              let pts = mark.map(from);
              const highlight = n.kind === 'Highlight';
              const closed =
                highlight || ['FreeText', 'Square', 'Circle', 'Polygon', 'Redact'].includes(n.kind);
              if (['Underline', 'StrikeOut', 'Squiggly'].includes(n.kind) && pts.length === 4) {
                const t = n.kind === 'StrikeOut' ? 0.5 : 1;
                const edge = (a, b) => ({ x: a.x * (1 - t) + b.x * t, y: a.y * (1 - t) + b.y * t });
                pts = [edge(pts[0], pts[3]), edge(pts[1], pts[2])];
              }
              if (pts.length < 2 || pts.some((p) => !Number.isFinite(p.x + p.y))) continue;
              const pc = PolyCurve.create(),
                curve = CurveBuilder.create();
              curve.begin(pts[0]);
              for (const pt of pts.slice(1)) curve.lineTo(pt);
              if (closed) curve.close();
              pc.addCurve(curve.createCurve());
              add(
                N.PolyCurveNodeDefinition.create(
                  pc,
                  highlight ? ink(255, 211, 0, 95) : FillDescriptor.createNone(),
                  highlight ? undefined : red,
                  highlight ? undefined : LineStyleDescriptor.createDefault(1.3 * unit),
                ),
                n.kind,
              );
            }
          const pt = from(n.pin),
            r = 8 * unit;
          const x = Math.max(box.x + r, Math.min(box.x + box.width - r, pt.x)),
            y = Math.max(box.y + r, Math.min(box.y + box.height - r, pt.y));
          shape(x - r, y - r, 2 * r, 2 * r, gold, true, 'Marker ' + id);
          text(
            x - 2.2 * unit * id.length,
            y + 2.7 * unit,
            [id],
            7.5 * unit,
            navy,
            'Number ' + id + (n.uid ? ' · ' + n.uid : ''),
          );
          const lines = [];
          for (const row of body.split(/\r\n?|\n/)) {
            let words = row.trim();
            while (words.length > 27) {
              const at = words.lastIndexOf(' ', 27),
                cut = at > 9 ? at : 27;
              lines.push(words.slice(0, cut));
              words = words.slice(cut).trimStart();
            }
            lines.push(words);
          }
          const width = 154 * unit,
            height = (23 + lines.length * 10.5) * unit;
          const tx = box.x + box.width - width - 6 * unit;
          // Keep the entire column clear of the numbered pins.
          if (config.cards)
            for (const p of pins) {
              if (p.x >= tx - r && next < p.y + r && next + height > p.y - r) next = p.y + r + 3 * unit;
            }
          const show = config.cards && next + height < box.y + box.height - 3 * unit;
          if (show) {
            shape(tx, next, width, height, paper, false, 'Card');
            text(
              tx + 6 * unit,
              next + 11 * unit,
              [id + ' · ' + n.author.slice(0, 23)],
              8 * unit,
              navy,
              n.author,
            );
            text(tx + 6 * unit, next + 22 * unit, lines, 7.5 * unit, navy, 'Comment ' + id);
            next += height + 5 * unit;
          } else {
            text(
              x,
              y,
              [n.author + ' — ' + n.kind, ...lines],
              8 * unit,
              navy,
              'Comment ' + id + ' · show to read',
            );
          }
          const cmd = b.createCommand(false);
          doc.executeCommand(cmd);
          if (!show) {
            const notes = cmd.newNodes;
            const last = Array.from(notes).find(
              (v) => v.isArtTextNode && v.userDescription.startsWith('Comment '),
            );
            if (!last) fail('Cannot create a hidden comment.');
            doc.executeCommand(
              require('/commands').DocumentCommand.createSetVisibility(last.selfSelection, false),
            );
            compact++;
          }
          if (n.state === 'Resolved')
            doc.executeCommand(
              require('/commands').DocumentCommand.createSetVisibility(parent.selfSelection, false),
            );
          imported++;
          replies += n.replies.length;
        }
      }
      return { imported, replies, duplicates, compact };
    } catch (e) {
      if (doc.history.position > before) doc.history.position = before;
      throw e;
    }
  }
  function chooseReadablePDF(app, File) {
    while (true) {
      const path = app.chooseFile();
      if (!path) return null;
      try {
        const file = File.create(path, 'rb');
        try {
          const length = file.length;
          if (!length || length > 67108864) fail('Select a nonempty PDF up to 64 MiB.');
          const buffer = require('/buffer').Buffer.create(length);
          file.read(buffer, length);
          return { path, buffer };
        } finally {
          file.close();
        }
      } catch (e) {
        if (!/PERMISSION_DENIED|permission denied|EACCES/i.test(String(e.message || e))) throw e;
        const retry = app.confirm(
          'Affinity cannot read this PDF in its current location.\n\n' +
            'Save a local copy on your Desktop and select that copy. Keep the same filename for existing reviews.\n\n' +
            'Choose a PDF again?',
          title,
        );
        if (!retry) return null;
      }
    }
  }
  function main() {
    const doc = require('/document').Document.current;
    if (!doc) fail('Open the Affinity document to review first.');
    const { app } = require('/application'),
      { File } = require('/fs');
    const options = targets(doc);
    if (!options.length) fail('No pages or artboards found.');
    const rows = scan(options);
    const mode = rows.length ? review(doc, options, rows) : {};
    if (!mode) return;
    const selected = chooseReadablePDF(app, File);
    if (!selected) return;
    const { path, buffer } = selected;
    const data = extract(new Uint8Array(buffer.buffer));
    const config = choose(
      data,
      options,
      rows.filter((r) => r.source === mode.file),
    );
    if (!config) return;
    const filename = String(path).split(/[\\/]/).pop();
    const result = mode.file ? update(doc, config, mode.file, rows) : render(doc, config, filename);
    app.alert(
      (mode.file
        ? result.kept + ' statuses carried over · ' + result.archived + ' review layers archived.\n'
        : '') +
        result.imported +
        ' comments · ' +
        result.replies +
        ' replies · ' +
        result.duplicates +
        ' existing layers skipped.\n' +
        result.compact +
        ' hidden comment texts. Toggle their visibility in Layers to read them.\nHide PDF Review layers before export.',
      title,
    );
  }
  // ENTRY_POINT
  try {
    main();
  } catch (e) {
    require('/application').app.alert(String(e.message || e), title);
  }
})();

/*
pdf-lib 1.17.1, modified for synchronous read-only parsing and bounded stream buffers.
MIT License

Copyright (c) 2019 Andrew Dillon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Includes stream decoders adapted from PDF.js, copyright 2012 Mozilla Foundation, and XPDF, copyright 1996-2003 Glyph & Cog, LLC.

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

*/
