/**
 * name: MR Film Grain 3.0.2
 * description: Advanced dual-engine procedural film grain with nine grain algorithms, customizable texture synthesis, and built-in presets for Affinity 3.3+.
 * version: 3.0.2
 * author: Maxson Richards
 */
'use strict';
const MR3_VERSION='3.0.2';
const MR3_TYPES=['Photographic Emulsion','Silver Halide','Gaussian','Uniform','Blue Noise','Fractal','Cellular','Gabor','Sparse'];
const MR3_TAG='MRFilmGrain3.settings';
const MR3_TAU=2*Math.PI;
const mr3Clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function mr3Hash(x,y,s) {
    let h=(Math.imul(x,0x1f123bb5)^Math.imul(y,0x5f356495)^s)|0;
    h=Math.imul(h^(h>>>16),0x7feb352d); h=Math.imul(h^(h>>>15),0x846ca68b);
    return (h^(h>>>16))>>>0;
}
function mr3U(x,y,s) {return (mr3Hash(x,y,s)+0.5)/4294967296;}
function mr3Rng(seed) {
    let state=seed|0;
    return ()=>{state=(state+0x6d2b79f5)|0;let t=Math.imul(state^(state>>>15),1|state);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)+0.5;};
}
function mr3Random(seed) {const r=mr3Rng(seed);return ()=>r()/4294967296;}
function mr3Smooth(t){return t*t*(3-2*t);}
function mr3Lerp(a,b,t){return a+(b-a)*t;}
function mr3Normal(u,v){return Math.sqrt(-2*Math.log(u))*Math.cos(MR3_TAU*v);}
function mr3Noise(x,y,s) {
    const i=Math.floor(x),j=Math.floor(y),a=mr3Smooth(x-i),b=mr3Smooth(y-j);
    return mr3Lerp(mr3Lerp(mr3U(i,j,s),mr3U(i+1,j,s),a),mr3Lerp(mr3U(i,j+1,s),mr3U(i+1,j+1,s),a),b);
}
function mr3Stats(a) {
    let s=0,q=0;for(let i=0;i<a.length;i++){s+=a[i];q+=a[i]*a[i];}
    const mean=s/a.length;return {mean,sd:Math.sqrt(Math.max(0,q/a.length-mean*mean))};
}
function mr3Standardize(a) {
    const st=mr3Stats(a);return mr3NormalizeKnown(a,st.mean,st.sd);
}
function mr3NormalizeKnown(a,mean,sd){
    if(!Number.isFinite(sd)||sd<=1e-8){a.fill(0);return a;}
    const k=1/sd;for(let i=0;i<a.length;i++)a[i]=(a[i]-mean)*k;return a;
}
function mr3EngineDefaults(type='Photographic Emulsion',size=3,seed=1) {
    return {type,size,seed,density:0.6,variation:0.35,clustering:0.2,irregularity:0.25,softness:0.4,bandwidth:0.55,anisotropy:0,orientation:0,octaves:4,persistence:0.5,lacunarity:2};
}
function mr3Defaults(){return {primary:mr3EngineDefaults(),secondary:mr3EngineDefaults('Gaussian',3,28419),mix:0,amount:0.3,contrast:1,color:0,colorScale:1,polarity:0,relativeScale:false,tones:[0.8,1,1,1,0.8]};}

// Aesthetic starting points, not calibrated film-stock reproductions.
const MR3_PRESETS=[
    ['Default',{}],
    ['Micrograin',{primary:{type:'Gaussian',size:0.5,softness:0.12},amount:0.20}],
    ['Fine Emulsion',{primary:{size:2,softness:0.38,variation:0.42},amount:0.28}],
    ['Fine 65mm',{primary:{size:2.8,density:0.72,variation:0.50,clustering:0.14,irregularity:0.30,softness:0.38},secondary:{type:'Photographic Emulsion',size:1.35,density:0.80,variation:0.35,clustering:0.08,irregularity:0.15,softness:0.25},mix:0.25,amount:0.30,color:0.08,colorScale:0.85,tones:[0.8,1,1,0.9,0.75]}],
    ['Classic 35mm',{primary:{size:4.5,variation:0.55,irregularity:0.42,softness:0.36},amount:0.36}],
    ['Coarse 16mm',{primary:{size:10,variation:0.62,irregularity:0.52,clustering:0.32,softness:0.28},amount:0.48,contrast:1.2}],
    ['High-Speed B&W',{primary:{size:6.5,density:0.36,variation:0.65,irregularity:0.58,clustering:0.35,softness:0.2},amount:0.55,contrast:1.35}],
    ['Silver Emulsion',{primary:{type:'Silver Halide',size:6,density:0.48,variation:0.5,softness:0.35},amount:0.4,polarity:-0.12}],
    ['Color Negative',{primary:{size:3.8,variation:0.48,softness:0.48},amount:0.34,color:0.20,colorScale:1.25}],
    ['Dual Emulsion',{primary:{size:7,variation:0.45,irregularity:0.4},secondary:{type:'Photographic Emulsion',size:1.2,softness:0.2},mix:0.35,amount:0.36}],
    ['Hybrid Emulsion',{
        primary:{type:'Photographic Emulsion',size:2,seed:1,density:0.60,variation:0.35,clustering:0.20,irregularity:0.25,softness:0.40},
        secondary:{type:'Gaussian',size:1,seed:2,softness:0.40},
        mix:0.50,amount:0.50,contrast:1,color:0,colorScale:1,polarity:0,tones:[1,1,1,1,1]
    }],
    ['Velvet',{primary:{type:'Gaussian',size:5.5,softness:0.85},secondary:{type:'Gaussian',size:1.4,softness:0.5},mix:0.18,amount:0.22}],
    ['Crisp Digital',{primary:{type:'Gaussian',size:0.1,softness:0},amount:1,contrast:1.67,tones:[1,1,1,1,1]}],
    ['Gradient Dither',{primary:{type:'Blue Noise',size:0.3,softness:0,bandwidth:1},amount:0.02,contrast:0.65,tones:[1,1,1,1,1]}],
    ['Grit',{primary:{type:'Sparse',size:7,density:0.24,variation:0.62,irregularity:0.66,softness:0.1},secondary:{type:'Uniform',size:0.8,softness:0},mix:0.22,amount:0.65,contrast:1.45}],
    ['Distressed',{primary:{type:'Sparse',size:14,density:0.12,variation:0.7,clustering:0.5,irregularity:0.7,softness:0.24},secondary:{type:'Fractal',size:5,octaves:3,persistence:0.55},mix:0.3,amount:0.55,contrast:1.25}],
    ['Cellular Texture',{primary:{type:'Cellular',size:9,variation:0.65,irregularity:0.8,softness:0.4},secondary:{type:'Gaussian',size:1.5},mix:0.15,amount:0.38}]
];
function mr3Preset(index){return mr3Validate(MR3_PRESETS[index][1]);}
function mr3PresetIndex(o){
    for(let i=0;i<MR3_PRESETS.length;i++){
        const p=mr3Preset(i);
        if(Math.abs(p.amount-o.amount)<=0.0001&&JSON.stringify({...o,amount:p.amount,relativeScale:false})===JSON.stringify(p))return i+1;
    }
    return 0;
}

function mr3Number(v,d,a,b){return typeof v==='number'&&Number.isFinite(v)?mr3Clamp(v,a,b):d;}
function mr3ValidateEngine(input,d) {
    const p=input||{},o={...d};o.type=MR3_TYPES.includes(p.type)?p.type:d.type;
    for(const k of ['density','variation','clustering','irregularity','softness','bandwidth','anisotropy','persistence'])o[k]=mr3Number(p[k],d[k],0,1);
    o.size=mr3Number(p.size,d.size,0.1,128);o.seed=Math.round(mr3Number(p.seed,d.seed,1,2147483647));
    o.orientation=mr3Number(p.orientation,d.orientation,0,180);o.octaves=Math.round(mr3Number(p.octaves,d.octaves,1,6));o.lacunarity=mr3Number(p.lacunarity,d.lacunarity,1.1,3);
    return o;
}
function mr3Validate(input) {
    const p=input||{},d=mr3Defaults();return {primary:mr3ValidateEngine(p.primary,d.primary),secondary:mr3ValidateEngine(p.secondary,d.secondary),mix:mr3Number(p.mix,d.mix,0,1),amount:mr3Number(p.amount,d.amount,0,1),contrast:mr3Number(p.contrast,d.contrast,0,3),color:mr3Number(p.color,d.color,0,1),colorScale:mr3Number(p.colorScale,d.colorScale,0.25,3),polarity:mr3Number(p.polarity,d.polarity,-1,1),relativeScale:p.relativeScale===true,tones:d.tones.map((v,i)=>mr3Number(p.tones&&p.tones[i],v,0,1))};
}
// A fractional-width box convolution. Two passes per axis give a smooth
// compact kernel; all support outside the requested tile is generated too.
function mr3Box(src,dst,w,h,r,vertical) {
    if(r<=0){dst.set(src);return;}
    const n=Math.floor(r),f=r-n,den=2*n+1+2*f;
    const lines=vertical?w:h,len=vertical?h:w,step=vertical?w:1;
    if(len===1){dst.set(src);return;}
    if(n===0){
        const a=1/den,b=f/den;
        if(!vertical){for(let y=0;y<h;y++){let i=y*w,end=i+w-1;dst[i]=(a+b)*src[i]+b*src[Math.min(i+1,end)];for(i++;i<end;i++)dst[i]=a*src[i]+b*(src[i-1]+src[i+1]);if(w>1)dst[end]=(a+b)*src[end]+b*src[end-1];}}
        else {for(let x=0;x<w;x++)dst[x]=(a+b)*src[x]+b*src[Math.min(x+w,src.length-1)];for(let i=w;i<src.length-w;i++)dst[i]=a*src[i]+b*(src[i-w]+src[i+w]);if(h>1)for(let i=src.length-w;i<src.length;i++)dst[i]=(a+b)*src[i]+b*src[i-w];}
        return;
    }
    const inv=1/den;
    for(let l=0;l<lines;l++){
        const base=vertical?l:l*w;
        let sum=0;for(let j=-n;j<=n;j++)sum+=src[base+Math.max(0,Math.min(len-1,j))*step];
        for(let j=0;j<len;j++){
            const left=Math.max(0,j-n-1),right=Math.min(len-1,j+n+1);
            dst[base+j*step]=(sum+f*(src[base+left*step]+src[base+right*step]))*inv;
            sum+=src[base+right*step]-src[base+Math.max(0,j-n)*step];
        }
    }
}
const MR3_NORMAL_TABLE=(()=>{const a=new Float32Array(16384),r=mr3Random(0x45627a19);for(let i=0;i<a.length;i++)a[i]=mr3Normal(r(),r());return a;})();
function mr3DoubleBox(src,dst,w,h,r,vertical){
    const inv=1/(1+2*r),a=inv,b=r*inv,k0=a*a+2*b*b,k1=2*a*b,k2=b*b;
    if(!vertical){
        for(let y=0;y<h;y++){
            const start=y*w,end=start+w-1;
            const l=Math.min(end+1,start+2),r0=Math.max(l,end-1);
            for(let i=start;i<l;i++)dst[i]=k0*src[i]+k1*(src[Math.max(start,i-1)]+src[Math.min(end,i+1)])+k2*(src[Math.max(start,i-2)]+src[Math.min(end,i+2)]);
            for(let i=l;i<r0;i++)dst[i]=k0*src[i]+k1*(src[i-1]+src[i+1])+k2*(src[i-2]+src[i+2]);
            for(let i=r0;i<=end;i++)dst[i]=k0*src[i]+k1*(src[Math.max(start,i-1)]+src[Math.min(end,i+1)])+k2*(src[Math.max(start,i-2)]+src[Math.min(end,i+2)]);
        }
    }else{
        const end=(h-1)*w;
        const l=Math.min(src.length,2*w),r0=Math.max(l,end-w);
        for(let i=0;i<l;i++){const y=Math.floor(i/w),x=i-y*w;dst[i]=k0*src[i]+k1*(src[Math.max(0,y-1)*w+x]+src[Math.min(h-1,y+1)*w+x])+k2*(src[Math.max(0,y-2)*w+x]+src[Math.min(h-1,y+2)*w+x]);}
        for(let i=l;i<r0;i++)dst[i]=k0*src[i]+k1*(src[i-w]+src[i+w])+k2*(src[i-2*w]+src[i+2*w]);
        for(let i=r0;i<src.length;i++){const y=Math.floor(i/w),x=i-y*w;dst[i]=k0*src[i]+k1*(src[Math.max(0,y-1)*w+x]+src[Math.min(h-1,y+1)*w+x])+k2*(src[Math.max(0,y-2)*w+x]+src[Math.min(h-1,y+2)*w+x]);}
    }
}
function mr3FilterInPlace(a,b,w,h,rx,ry){
    if(rx>0&&rx<1&&ry>0&&ry<1){mr3DoubleBox(a,b,w,h,rx,false);mr3DoubleBox(b,a,w,h,ry,true);return;}
    if(rx>0){mr3Box(a,b,w,h,rx,false);mr3Box(b,a,w,h,rx,false);}
    if(ry>0){mr3Box(a,b,w,h,ry,true);mr3Box(b,a,w,h,ry,true);}
}
function mr3Scratch(pool,key,length,clear=false,ArrayType=Float32Array){
    if(!pool)return new ArrayType(length);
    const id=key+":"+length;let a=pool.get(id);
    if(!a){a=new ArrayType(length);pool.set(id,a);}else if(clear)a.fill(0);
    return a;
}
function mr3FilteredTile(x0,y0,w,h,seed,r,uniform=false,pool=null) {
    const pad=2*Math.ceil(r)+2,W=w+pad*2,H=h+pad*2;
    const a=mr3Scratch(pool,'a',W*H),b=mr3Scratch(pool,'b',W*H),table=MR3_NORMAL_TABLE;
    const xhash=mr3Scratch(pool,'xhash',W,false,Int32Array);for(let x=0;x<W;x++)xhash[x]=Math.imul(x+x0-pad,0x1f123bb5);
    for(let y=0;y<H;y++){
        const yh=Math.imul(y+y0-pad,0x5f356495)^seed;
        for(let x=0,i=y*W;x<W;x++,i++){
            let z=xhash[x]^yh;
            z=Math.imul(z^(z>>>16),0x7feb352d);z=Math.imul(z^(z>>>15),0x846ca68b);z=(z^(z>>>16))>>>0;
            a[i]=uniform?(z/4294967296-0.5)*3.4641016151377544:table[z&16383];
        }
    }
    mr3FilterInPlace(a,b,W,H,r,r);
    const out=mr3Scratch(pool,'out',w*h);for(let y=0;y<h;y++)out.set(a.subarray((y+pad)*W+pad,(y+pad)*W+pad+w),y*w);
    return out;
}
// Fast fine-emulsion approximation: a spatially seeded compound impulse
// field, with two independently filtered particle populations. No explicit
// per-particle geometry is required below the resolved-particle regime.
function mr3KernelMoments(r){
    const n=Math.floor(r),f=r-n,len=2*n+3,a=new Float64Array(len),b=new Float64Array(2*len-1),den=2*n+1+2*f;
    for(let i=0;i<len;i++)a[i]=(i===0||i===len-1?f:1)/den;
    for(let i=0;i<len;i++)for(let j=0;j<len;j++)b[i+j]+=a[i]*a[j];
    let variance=0,lag=0;
    for(let i=0;i<b.length;i++){variance+=b[i]*b[i];if(i+1<b.length)lag+=b[i]*b[i+1];}
    return {variance,correlation:lag/variance};
}
function mr3PopulationGain(r,r1,r2){
    const a=mr3KernelMoments(r1),c=mr3KernelMoments(r2),center=mr3KernelMoments(r);
    const lo=a.correlation,hi=c.correlation;
    const weight=hi-lo>1e-6?mr3Clamp((center.correlation-lo)/(hi-lo),0.25,0.75):0.5;
    return Math.sqrt((a.variance*a.variance)/(c.variance*c.variance)*weight/(1-weight));
}
function mr3FastEmulsionTile(x0,y0,w,h,p,seed,pool,broadGain) {
    const silver=p.type==='Silver Halide',sparse=p.type==='Sparse';
    const r=p.size*(0.085+0.065*p.softness),v=p.variation*0.9,aspect=1;
    const satellite=0.75*p.irregularity*p.irregularity*Math.min(1,p.size/1.2),offset=Math.max(1,Math.round(p.size*0.55));
    const r1=r*(1-v),r2=r*(1+v),pad=2*Math.ceil(r2*aspect)+offset+2,W=w+2*pad,H=h+2*pad;
    const a=mr3Scratch(pool,'a',W*H,true),b=mr3Scratch(pool,'b',W*H),c=mr3Scratch(pool,'c',W*H,true),table=MR3_NORMAL_TABLE;
    const ox=[1,1,0,-1,-1,-1,0,1],oy=[0,1,1,1,0,-1,-1,-1];
    const coverage=sparse?0.06+0.70*p.density:silver?0.25+0.70*p.density:0.35+0.65*p.density;
    const clusterScale=Math.max(3,p.size*5),cluster=p.clustering*1.7;
    // Coarse envelope is evaluated on an integer grid, then interpolated
    // along each row. It controls local impulse density, not particle size.
    const step=Math.max(2,Math.round(clusterScale)),left=Math.floor((x0-pad)/step),top=Math.floor((y0-pad)/step);
    const cw=Math.floor((x0-pad+W-1)/step)-left+2,ch=Math.floor((y0-pad+H-1)/step)-top+2;
    const grid=mr3Scratch(pool,'grid',cw*ch);
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)grid[y*cw+x]=mr3U(left+x,top+y,seed^0x53f9a81b)-0.5;
    const xcell=mr3Scratch(pool,'xcell',W,false,Int32Array),xf=mr3Scratch(pool,'xf',W,false,Float64Array),xh=mr3Scratch(pool,'xh',W,false,Int32Array),row=mr3Scratch(pool,'row',cw,false,Float64Array);
    for(let x=0;x<W;x++){const X=x+x0-pad,t=X/step,k=Math.floor(t);xcell[x]=k-left;xf[x]=t-k;xh[x]=Math.imul(X,0x1f123bb5);}
    for(let y=0;y<H;y++){
        const Y=y+y0-pad,t=Y/step,gy=Math.floor(t)-top,fy=t-Math.floor(t),yh=Math.imul(Y,0x5f356495)^seed;
        for(let k=0;k<cw;k++){const j=gy*cw+k;row[k]=grid[j]+fy*(grid[j+cw]-grid[j]);}
        for(let x=0,i=y*W;x<W;x++,i++){
            const k=xcell[x],start=row[k],prob=coverage*(1+cluster*(start+xf[x]*(row[k+1]-start)));
            let z=xh[x]^yh;z=Math.imul(z^(z>>>16),0x7feb352d);z=Math.imul(z^(z>>>15),0x846ca68b);z=(z^(z>>>16))>>>0;
            if((z>>>16)<prob*65536){
                const n=silver?0.65+0.7*((z>>>1)&255)/255:table[z&16383],field=(z&16384)?a:c;
                field[i]+=n;
                if(satellite>0){
                    const dir=(z>>>5)&7,xx=x+ox[dir]*offset,yy=y+oy[dir]*offset;
                    if(xx>=0&&xx<W&&yy>=0&&yy<H)field[yy*W+xx]+=n*satellite;
                }
            }
        }
    }
    mr3FilterInPlace(a,b,W,H,r1*aspect,r1/aspect);
    mr3FilterInPlace(c,b,W,H,r2/aspect,r2*aspect);
    const out=mr3Scratch(pool,'out',w*h);
    if(silver){for(let y=0;y<h;y++){let i=(y+pad)*W+pad,j=y*w;const end=j+w;for(;j<end;i++,j++){const z=a[i]+broadGain*c[i];out[j]=z/(1+0.7*z);}}}
    else for(let y=0;y<h;y++){let i=(y+pad)*W+pad,j=y*w;const end=j+w;for(;j<end;i++,j++)out[j]=a[i]+broadGain*c[i];}
    return out;
}
function mr3FilterRadius(size,softness){return size*(0.12+0.075*softness);}
function mr3FineTile(x,y,w,h,p,seed,pool=null){return mr3FilteredTile(x,y,w,h,seed,mr3FilterRadius(p.size,p.softness),p.type==='Uniform',pool);}
// Poisson process in globally fixed cells. The same local coordinates produce
// the same particle geometry on any canvas, including across tile boundaries.
function mr3ParticleTile(x0,y0,w,h,p,seed) {
    const silver=p.type==='Silver Halide',gabor=p.type==='Gabor',sparse=p.type==='Sparse';
    const radius=p.size*(gabor?1.35:0.65),cell=Math.max(1, radius*2.5);
    const varSigma=0.90*p.variation, maxFactor=Math.exp(2.2*varSigma-varSigma*varSigma/2);
    const aspectMax=1+1.4*p.irregularity, pad=radius*maxFactor*aspectMax*1.25+2;
    const out=new Float32Array(w*h);
    const coverage=sparse?0.07+0.65*p.density:silver?0.18+1.65*p.density:0.35+2.15*p.density;
    const baseLambda=coverage*cell*cell/(Math.PI*radius*radius);
    const xEnd=x0+w,yEnd=y0+h;
    const startX=Math.floor((x0-pad)/cell),endX=Math.floor((xEnd+pad)/cell);
    const startY=Math.floor((y0-pad)/cell),endY=Math.floor((yEnd+pad)/cell);
    for(let cy=startY;cy<=endY;cy++)for(let cx=startX;cx<=endX;cx++){
        const random=mr3Random(mr3Hash(cx,cy,seed));
        const cluster=mr3Noise(cx/3,cy/3,seed^0x53f9a81b);
        const lambda=baseLambda*(1+p.clustering*1.8*(cluster-0.5));
        const limit=Math.exp(-lambda);let prod=1,n=-1;do{prod*=random();n++;}while(prod>limit);
        for(let j=0;j<n;j++){
            const px=(cx+random())*cell,py=(cy+random())*cell;
            const z=mr3Clamp(mr3Normal(random(),random()),-2.2,2.2);
            const rr=radius*Math.exp(varSigma*z-varSigma*varSigma/2);
            const aspect=1+1.4*p.irregularity*random(),rx=rr*aspect,ry=rr/aspect;
            const angle=gabor?((1-p.anisotropy)*random()*Math.PI+p.anisotropy*p.orientation*Math.PI/180):random()*Math.PI;
            const cs=Math.cos(angle),sn=Math.sin(angle),phase=random()*MR3_TAU;
            const signed=(random()<0.5?-1:1)*(0.7+0.6*random());
            const deform=p.irregularity*0.42*(random()<0.5?-1:1),edge=0.12+0.88*p.softness;
            const extent=Math.max(rx,ry)*1.25;
            const xa=Math.max(x0,Math.floor(px-extent)),xb=Math.min(xEnd-1,Math.floor(px+extent));
            const ya=Math.max(y0,Math.floor(py-extent)),yb=Math.min(yEnd-1,Math.floor(py+extent));
            for(let y=ya;y<=yb;y++)for(let x=xa;x<=xb;x++){
                let v=0;
                // Four stratified area samples for small grains; for coarse
                // kernels use a center sample away from the edge.
                const dx=x+0.5-px,dy=y+0.5-py;
                const uu=(dx*cs+dy*sn)/rx,vv=(-dx*sn+dy*cs)/ry;
                const d2=uu*uu+vv*vv;
                const samples=rr>3&&d2<0.45&&!gabor?1:4;
                for(let a=0;a<samples;a++){
                    const ox=samples===1?0:((a&1)?0.25:-0.25),oy=samples===1?0:((a&2)?0.25:-0.25);
                    const u=uu+(ox*cs+oy*sn)/rx,t=vv+(-ox*sn+oy*cs)/ry;
                    const q=1-u*u-t*t+deform*(u*(1-t*t)+0.65*(u*u*u-3*u*t*t));
                    if(q<=0||u*u+t*t>1.45)continue;
                    let weight=mr3Clamp(q/edge,0,1);weight=weight*weight*(3-2*weight);
                    if(gabor)weight*=Math.exp(-2*(u*u+t*t))*Math.cos(MR3_TAU*(u*(0.30+0.48*p.bandwidth))+phase);
                    v+=weight;
                }
                v/=samples;const i=(y-y0)*w+x-x0;
                if(silver)out[i]+=v*(1-out[i]);else out[i]+=v*signed;
            }
        }
    }
    return out;
}
// Reusable, continuously phase-sampled particle kernels. A large deterministic
// library preserves shape/size distributions while avoiding per-pixel geometry.
function mr3StampBank(p,seed){
    const radius=p.size*(p.type==='Gabor'?1.35:0.65),gabor=p.type==='Gabor',varSigma=0.90*p.variation;
    const bank=[],random=mr3Random(seed^0x1a9bf361),edge=0.12+0.88*p.softness;
    const count=1024;let pad=0;
    for(let k=0;k<count;k++){
        const px=random(),py=random(),z=mr3Clamp(mr3Normal(random(),random()),-2.2,2.2);
        const rr=radius*Math.exp(varSigma*z-varSigma*varSigma/2),aspect=1+1.4*p.irregularity*random(),rx=rr*aspect,ry=rr/aspect;
        const angle=gabor?((1-p.anisotropy)*random()*Math.PI+p.anisotropy*p.orientation*Math.PI/180):random()*Math.PI;
        const cs=Math.cos(angle),sn=Math.sin(angle),phase=random()*MR3_TAU,deform=p.irregularity*0.42*(random()<0.5?-1:1);
        const extent=Math.max(rx,ry)*1.25+0.5,loX=Math.floor(px-extent),hiX=Math.ceil(px+extent),loY=Math.floor(py-extent),hiY=Math.ceil(py+extent),rows=[];
        for(let y=loY;y<=hiY;y++){
            let first=0,last=-1;const vals=new Float32Array(hiX-loX+1);
            for(let x=loX;x<=hiX;x++){
                let value=0;
                for(let a=0;a<4;a++){
                    const dx=x+0.5-px+((a&1)?0.25:-0.25),dy=y+0.5-py+((a&2)?0.25:-0.25);
                    const u=(dx*cs+dy*sn)/rx,t=(-dx*sn+dy*cs)/ry,q=1-u*u-t*t+deform*(u*(1-t*t)+0.65*(u*u*u-3*u*t*t));
                    if(q<=0||u*u+t*t>1.45)continue;
                    let weight=Math.min(1,q/edge);weight=weight*weight*(3-2*weight);
                    if(gabor)weight*=Math.exp(-2*(u*u+t*t))*Math.cos(MR3_TAU*(u*(0.30+0.48*p.bandwidth))+phase);
                    value+=weight;
                }
                if(value!==0){const i=x-loX;vals[i]=value*0.25;if(last<0)first=i;last=i;}
            }
            if(last>=0){const x=loX+first,values=vals.slice(first,last+1);rows.push({y,x,values});pad=Math.max(pad,Math.abs(y),Math.abs(x),Math.abs(x+values.length-1));}
        }
        bank.push(rows);
    }
    return {bank,pad:pad+2,radius};
}
function mr3StampTile(x0,y0,w,h,p,seed,library){
    const {bank,pad,radius}=library,silver=p.type==='Silver Halide',sparse=p.type==='Sparse',cell=Math.max(1,radius*2.5),out=new Float32Array(w*h);
    const coverage=sparse?0.07+0.65*p.density:silver?0.18+1.65*p.density:0.35+2.15*p.density;
    const baseLambda=coverage*cell*cell/(Math.PI*radius*radius),xEnd=x0+w,yEnd=y0+h;
    const startX=Math.floor((x0-pad)/cell),endX=Math.floor((xEnd+pad)/cell),startY=Math.floor((y0-pad)/cell),endY=Math.floor((yEnd+pad)/cell);
    for(let cy=startY;cy<=endY;cy++)for(let cx=startX;cx<=endX;cx++){
        const random=mr3Random(mr3Hash(cx,cy,seed));
        const cluster=p.clustering?mr3Noise(cx/3,cy/3,seed^0x53f9a81b):0.5;
        const limit=Math.exp(-baseLambda*(1+p.clustering*1.8*(cluster-0.5)));let prod=1,n=-1;do{prod*=random();n++;}while(prod>limit);
        for(let j=0;j<n;j++){
            const px=Math.floor((cx+random())*cell),py=Math.floor((cy+random())*cell),rows=bank[Math.floor(random()*bank.length)],mark=(random()<0.5?-1:1)*(0.7+0.6*random());
            for(let r=0;r<rows.length;r++){
                const row=rows[r],y=py+row.y;if(y<y0||y>=yEnd)continue;
                const x=px+row.x,values=row.values,start=Math.max(0,x0-x),end=Math.min(values.length,xEnd-x),base=(y-y0)*w+x-x0;
                if(silver){for(let i=start;i<end;i++){const k=base+i;out[k]+=values[i]*(1-out[k]);}}
                else for(let i=start;i<end;i++)out[base+i]+=values[i]*mark;
            }
        }
    }
    return out;
}
function mr3ResolvedField(w,h,p,seed){
    if(p.type==='Cellular')return mr3FillTiles(w,h,(x,y,W,H)=>mr3CellTile(x,y,W,H,p,seed));
    if(p.size>12)return mr3FillTiles(w,h,(x,y,W,H)=>mr3ParticleTile(x,y,W,H,p,seed));
    const library=mr3StampBank(p,seed);
    return mr3StampTile(0,0,w,h,p,seed,library);
}
function mr3CellTile(x0,y0,w,h,p,seed) {
    const cell=Math.max(0.5,p.size),out=new Float32Array(w*h),jitter=0.25+0.73*p.irregularity;
    // Precompute the Voronoi seed sites for this tile.
    const a=Math.floor(x0/cell)-2,b=Math.floor(y0/cell)-2;
    const W=Math.floor((x0+w)/cell)+3-a,H=Math.floor((y0+h)/cell)+3-b;
    const xs=new Float32Array(W*H),ys=new Float32Array(W*H),vals=new Float32Array(W*H);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const i=y*W+x,X=x+a,Y=y+b;
        xs[i]=X+0.5+(mr3U(X,Y,seed)-0.5)*jitter;ys[i]=Y+0.5+(mr3U(X,Y,seed^0x4c11db7)-0.5)*jitter;vals[i]=mr3U(X,Y,seed^0x2f635bad)*2-1;
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const X=(x+x0+0.5)/cell,Y=(y+y0+0.5)/cell,ix=Math.floor(X)-a,iy=Math.floor(Y)-b;
        let f1=Infinity,f2=Infinity,v1=0,v2=0;
        for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
            const i=(iy+j)*W+ix+k,dx=X-xs[i],dy=Y-ys[i],d=dx*dx+dy*dy;
            if(d<f1){f2=f1;v2=v1;f1=d;v1=vals[i];}else if(d<f2){f2=d;v2=vals[i];}
        }
        const blend=0.5*Math.max(0,1-(Math.sqrt(f2)-Math.sqrt(f1))/(0.02+0.45*p.softness));
        out[y*w+x]=mr3Lerp(v1,v2,mr3Smooth(blend))*(1-p.variation*0.75)+p.variation*0.75*(1-2*Math.sqrt(f1));
    }
    return out;
}
function mr3FillTiles(w,h,make) {
    const out=new Float32Array(w*h),T=512;
    for(let y=0;y<h;y+=T)for(let x=0;x<w;x+=T){
        const W=Math.min(T,w-x),H=Math.min(T,h-y),tile=make(x,y,W,H);
        for(let j=0;j<H;j++)out.set(tile.subarray(j*W,(j+1)*W),(y+j)*w+x);
    }return out;
}
function mr3BlendFields(a,b,m,reuse=false) {
    if(m<=0)return a;if(m>=1)return b;
    const out=reuse?a:new Float32Array(a.length),u=Math.sqrt(1-m),v=Math.sqrt(m);
    let sum=0,sq=0;
    for(let i=0;i<a.length;i++){out[i]=a[i]*u+b[i]*v;const z=out[i];sum+=z;sq+=z*z;}
    const mean=sum/out.length;return mr3NormalizeKnown(out,mean,Math.sqrt(Math.max(0,sq/out.length-mean*mean)));
}
// Scale is a calibrated relative measure, not a literal particle diameter.
const MR3_SCALE_FACTORS={'Photographic Emulsion':0.4,'Silver Halide':0.4,'Gaussian':0.30,'Uniform':0.30,'Blue Noise':0.72,'Fractal':0.36,'Cellular':0.82,'Gabor':0.72,'Sparse':0.4};
function mr3EffectiveSize(type,scale){
    const f=MR3_SCALE_FACTORS[type];
    scale*=0.5;
    const d=Math.max(0,scale-8);
    return scale*f+(64*(1-f)/(56*56))*d*d;
}
function mr3Field(w,h,p,salt=0) {
    p={...p,size:mr3EffectiveSize(p.type,p.size)};
    const seed=(p.seed^salt)|0;
    const filter=(q,s)=>{const pool=new Map();return mr3FillTiles(w,h,(x,y,W,H)=>mr3FineTile(x,y,W,H,q,s,pool));};
    if(p.type==='Gaussian'||p.type==='Uniform')return mr3Standardize(filter(p,seed));
    if(p.type==='Blue Noise'){
        const fine=filter(p,seed),coarse=filter({...p,size:p.size*3.2+0.65},seed);
        // Same underlying white noise, so this removes low spatial frequencies.
        const strength=0.60+0.40*p.bandwidth;
        for(let i=0;i<fine.length;i++)fine[i]-=strength*coarse[i];return mr3Standardize(fine);
    }
    if(p.type==='Fractal'){
        const out=new Float32Array(w*h);let amp=1;
        for(let i=0;i<p.octaves;i++){
            const size=p.size*1.25/Math.pow(p.lacunarity,i);
            if(i>0&&size<0.16)break;
            const band=mr3Standardize(filter({...p,size},seed^Math.imul(i+1,0x6ac690c5)));
            for(let j=0;j<out.length;j++)out[j]+=amp*band[j];amp*=p.persistence;
            if(amp<0.001)break;
        }return mr3Standardize(out);
    }
    const emulsion=p.type==='Photographic Emulsion'||p.type==='Silver Halide'||p.type==='Sparse';
    if(emulsion){
        const t=mr3Smooth(mr3Clamp((p.size-2.0)/1.5,0,1));
        const fast=()=>{const pool=new Map(),r=p.size*(0.085+0.065*p.softness),v=p.variation*0.9,gain=p.type==='Silver Halide'?1:mr3PopulationGain(r,r*(1-v),r*(1+v));return mr3Standardize(mr3FillTiles(w,h,(x,y,W,H)=>mr3FastEmulsionTile(x,y,W,H,p,seed,pool,gain)));};
        if(t===0)return fast();
        const coarse=mr3Standardize(mr3ResolvedField(w,h,p,seed));
        return t===1?coarse:mr3BlendFields(fast(),coarse,t,true);
    }
    const t=mr3Smooth(mr3Clamp((p.size-0.55)/0.95,0,1));
    if(t===0)return mr3Standardize(filter(p,seed^0x43fdc6b1));
    const coarse=mr3Standardize(mr3ResolvedField(w,h,p,seed));
    if(t===1)return coarse;
    return mr3BlendFields(mr3Standardize(filter(p,seed^0x43fdc6b1)),coarse,t,true);
}
function mr3Polarity(field,p,reuse=false) {
    // Soft compression and asymmetric contrast with mean compensation.
    // Final standardization keeps Amount independent of these changes.
    const out=reuse?field:new Float32Array(field.length);let sum=0,sq=0;
    const pos=1+p*0.65,neg=1-p*0.65;
    for(let i=0;i<field.length;i++){
        let z=field[i];z=z/(1+0.13*Math.abs(z));
        out[i]=z*(z>=0?pos:neg);const rounded=out[i];sum+=rounded;sq+=rounded*rounded;
    }
    const mean=sum/out.length;return mr3NormalizeKnown(out,mean,Math.sqrt(Math.max(0,sq/out.length-mean*mean)));
}
const MR3_ENGINE_CONTROLS={ 'Photographic Emulsion':['density','variation','clustering','irregularity','softness'], 'Silver Halide':['density','variation','clustering','irregularity','softness'], 'Sparse':['density','variation','clustering','irregularity','softness'], 'Gaussian':['softness'], 'Uniform':['softness'], 'Blue Noise':['softness','bandwidth'], 'Fractal':['softness','octaves','persistence','lacunarity'], 'Cellular':['variation','irregularity','softness'], 'Gabor':['density','variation','clustering','irregularity','softness','bandwidth','anisotropy','orientation']};
function mr3FieldKey(p){
    return JSON.stringify([p.type,p.size,p.seed,...MR3_ENGINE_CONTROLS[p.type].map(k=>p[k])]);
}
function mr3TextureKey(o){return JSON.stringify([o.mix<1?mr3FieldKey(o.primary):null,o.mix>0?mr3FieldKey(o.secondary):null,o.mix,o.color,o.color>0?o.colorScale:1,o.polarity,o.contrast]);}
function mr3RenderOptions(o,w,h){
    if(!o.relativeScale)return o;
    const factor=Math.sqrt(w*h/(1440*1920));
    const scale=p=>({...p,size:mr3Clamp(p.size*factor,0.05,128)});
    return {...o,primary:scale(o.primary),secondary:scale(o.secondary)};
}
function mr3Renderer(w,h){
    if(!Number.isSafeInteger(w*h)||w<1||h<1)throw Error('Invalid grain dimensions');
    let chroma=null,lastKey=null,lastBitmap=null,lumaCache=null;
    const fieldBytes=w*h*4,rawBudget=48*1024*1024,processedBudget=96*1024*1024;
    const compact=fieldBytes*2>rawBudget,fieldCache=new Map();
    const limit=compact?0:Math.min(4,Math.floor(rawBudget/fieldBytes));
    function get(p,salt,protectedKey){
        const key=salt+':'+mr3FieldKey(p);
        if(fieldCache.has(key)){const f=fieldCache.get(key);fieldCache.delete(key);fieldCache.set(key,f);return f;}
        if(limit===0)return mr3Field(w,h,p,salt);
        while(fieldCache.size>=limit){
            let evicted=false;
            for(const k of fieldCache.keys())if(k!==protectedKey){fieldCache.delete(k);evicted=true;break;}
            if(!evicted)break;
        }
        const f=mr3Field(w,h,p,salt);fieldCache.set(key,f);return f;
    }
    function fields(o){
        const reference=o.mix>=1?o.secondary:o.primary;
        const cp=o.color?mr3EngineDefaults('Gaussian',reference.size*o.colorScale,reference.seed):null;
        const ck=cp?mr3FieldKey(cp):null;
        if(!o.color||(chroma&&chroma.key!==ck))chroma=null;
        const lk=JSON.stringify([o.mix<1?mr3FieldKey(o.primary):null,o.mix>0?mr3FieldKey(o.secondary):null,o.mix,o.polarity]);
        if(!lumaCache||lumaCache.key!==lk){
            lumaCache=null;
            const a=o.mix<1?get(o.primary,0x1259b43d,null):null;
            const b=o.mix>0?get(o.secondary,0x24bc07ad,a?0x1259b43d+':'+mr3FieldKey(o.primary):null):null;
            const dual=o.mix>0&&o.mix<1;
            const base=o.mix<=0?a:o.mix>=1?b:mr3BlendFields(a,b,o.mix,compact);
            lumaCache={key:lk,field:mr3Polarity(base,o.polarity,compact||dual)};
        }
        const luma=lumaCache.field;
        if(!o.color)return {luma,u:null,v:null};
        if(!chroma)chroma={key:ck,u:mr3Field(w,h,cp,0x2e83c5a1),v:mr3Field(w,h,cp,0x6af1bc3e)};
        return {luma,u:chroma.u,v:chroma.v};
    }
    function releaseLarge(o){
        if(fieldBytes*(o.color?3:1)>processedBudget){lumaCache=null;chroma=null;}
    }
    function encode(o,pixels){
        const f=fields(o),k=3276.75*o.contrast,c=o.color;
        // Two orthonormal axes in the plane orthogonal to Rec.709 RGB luma.
        // The weighted encoded RGB luma is unchanged by chroma (before clipping).
        const R=0.2126,G=0.7152,B=0.0722,q=Math.hypot(R,G),norm=Math.hypot(R,G,B);
        const ax=G/q,ay=-R/q,az=0,bx=R*B/(q*norm),by=G*B/(q*norm),bz=-q/norm;
        const gain=c*Math.sqrt(1.5);
        const l=f.luma,uu=f.u,vv=f.v;
        if(!c){for(let i=0,j=0;i<l.length;i++,j+=4){const z=32768+k*l[i],value=z<0?0:z>=65535?65535:z|0;pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=65535;}}
        else for(let i=0,j=0;i<l.length;i++,j+=4){
            const base=32768+k*l[i],u=uu[i]*gain*k,v=vv[i]*gain*k;
            const r=base+ax*u+bx*v,g=base+ay*u+by*v,b=base+az*u+bz*v;
            pixels[j]=r<0?0:r>=65535?65535:r|0;pixels[j+1]=g<0?0:g>=65535?65535:g|0;pixels[j+2]=b<0?0:b>=65535?65535:b|0;pixels[j+3]=65535;
        }
        releaseLarge(o);
    }
    function releaseBitmap(){lastKey=null;lastBitmap=null;}
    function release(){releaseBitmap();lumaCache=null;chroma=null;fieldCache.clear();}
    return {releaseBitmap,release,bitmap(o){
        const key=mr3TextureKey(o);if(lastKey===key&&lastBitmap)return lastBitmap;
        lastBitmap=null;lastKey=null;const {PixelBuffer,RasterFormat}=require('/rasterobject.js');
        const buffer=PixelBuffer.create(w,h,RasterFormat.RGBA16);
        if(buffer.buffer.byteLength!==w*h*8)throw Error('Unexpected RGBA16 pixel layout');
        encode(o,new Uint16Array(buffer.buffer));
        lastBitmap=buffer.createCompatibleBitmap(true);lastKey=key;
        return lastBitmap;
    }};
}
function mr3OK(result,DialogResult){return (result&&result.value!==undefined?result.value:result)===(DialogResult.Ok.value!==undefined?DialogResult.Ok.value:DialogResult.Ok);}
function mr3Target(doc) {
    const spread=doc.currentSpread,boards=spread.artboards;
    if(!boards.length)return {parent:spread,board:null};
    const selected=[];
    for(const item of doc.selection.nodes.toArray())for(let node=item;node&&!node.isSameNode(spread);node=node.parent){
        let board=null;
        for(let i=0;i<boards.length;i++){if(boards[i].node.isSameNode(node)){board=boards[i];break;}}
        if(board){let found=false;for(let i=0;i<selected.length;i++){if(selected[i].isSameObject(board)){found=true;break;}}if(!found)selected.push(board);break;}
    }
    let board=selected.length===1?selected[0]:boards.length===1?boards[0]:null;
    if(!board){
        const {Dialog,DialogResult}=require('/dialog.js'),d=Dialog.create('MR Film Grain 3 — Choose artboard');
        d.initialWidth=420;
        const c=d.addColumn().addGroup().addComboBox('Artboard',boards.map(a=>a.description+' ('+Math.round(a.spreadBaseBox.width)+' × '+Math.round(a.spreadBaseBox.height)+')'),0);
        if(!mr3OK(d.runModal(),DialogResult))return null;board=boards[c.selectedIndex];
    }
    return {parent:board.node,board};
}
function mr3Spec(doc,target){
    const b=target.board?target.board.spreadBaseBox:doc.currentSpread.getSpreadExtents({includeSpread:true,includeBleed:false,includeChildren:false});
    if(target.board&&(!b||!Number.isFinite(b.width)||!Number.isFinite(b.height)||b.width<=0||b.height<=0))throw Error('Cannot determine artboard dimensions');
    const box=b&&Number.isFinite(b.width)&&Number.isFinite(b.height)&&b.width>0&&b.height>0?b:{x:0,y:0,width:doc.widthPixels,height:doc.heightPixels};
    const snap=v=>Math.abs(v-Math.round(v))<=1e-7?Math.round(v):v;
    const x=Math.floor(snap(box.x)),y=Math.floor(snap(box.y)),width=Math.ceil(snap(box.x+box.width))-x,height=Math.ceil(snap(box.y+box.height))-y;
    if(!Number.isSafeInteger(width*height)||width<1||height<1)throw Error('Invalid canvas dimensions');
    if(width*height>33554432||width>16384||height>16384)throw Error('Document exceeds the current safety limit of 33,554,432 pixels or 16,384 pixels per side. No grain was generated.');
    const spec={x,y,width,height,artboard:target.board?target.board.description:null};
    if(target.board&&(width*height>8388608||width>16384||height>16384))throw Error('Artboard exceeds the current safety limit of 8,388,608 pixels. No grain was generated.');
    return spec;
}
function mr3Layer(target){
    const nodes=target.parent.children.toArray();
    for(let i=nodes.length-1;i>=0;i--)if(nodes[i].isRasterNode&&nodes[i].hasKey(MR3_TAG))return nodes[i];
    return null;
}
function mr3ActualOpacity(node){
    const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
    try{
        const api=require('affinity:dom'),n=api.NodeApi,vis=api.VisibilityInterfaceApi;
        if(n&&vis&&node.handle){
            const h=n.getVisibilityInterface(node.handle);
            if(h){const v=vis.getGlobalOpacity(h);if(valid(v))return v;}
        }
    }catch(e){}
    try{const v=node.globalOpacity;if(valid(v))return v;}catch(e){}
    return null;
}
function mr3Read(node){
    if(!node)return mr3Defaults();
    const o=mr3Validate(JSON.parse(node.getValueForKey(MR3_TAG))),actual=mr3ActualOpacity(node);
    if(actual===null)throw Error('Cannot read actual grain layer opacity safely. No changes were made.');
    o.amount=actual;
    return o;
}
function mr3Near(a,b){return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-5;}
function mr3BoundsMatch(box,spec){return Boolean(box)&&mr3Near(box.x,spec.x)&&mr3Near(box.y,spec.y)&&mr3Near(box.width,spec.width)&&mr3Near(box.height,spec.height);}
function mr3Fits(node,target,spec){
    if(!node||!node.isRasterNode)return false;
    try{
        if(!node.parent.isSameNode(target.parent)||!mr3BoundsMatch(node.getSpreadBaseBox(false),spec))return false;
        if(!target.board)return node.rasterWidth===spec.width&&node.rasterHeight===spec.height;
        return Number.isSafeInteger(node.rasterWidth)&&Number.isSafeInteger(node.rasterHeight)&&node.rasterWidth>0&&node.rasterHeight>0;
    }catch(e){return false;}
}
function mr3Convert(bitmap,format){
    if(bitmap.format.value===format.value)return bitmap;
    const {Bitmap}=require('/rasterobject.js'),out=Bitmap.create(bitmap.width,bitmap.height,format);
    bitmap.copyTo(out,{x:0,y:0,width:bitmap.width,height:bitmap.height},0,0);return out;
}
function mr3Ranges(node,o){
    const {Spline}=require('/geometry.js'),{BlendOptions}=require('/blendmodeinterface.js');
    const ranges=new BlendOptions(node.blendOptions.handle),points=[];
    for(let i=0;i<=64;i++){
        const t=i/16,k=Math.min(3,Math.floor(t));
        points.push({x:i/64,y:mr3Lerp(o.tones[k],o.tones[k+1],mr3Smooth(t-k))});
    }
    ranges.masterUnderlyingCompositionRanges=Spline.createFromPoints(points);return ranges;
}
// Bound the size of a single native backing bitmap, not its pixel count.
// Other renderer and host allocations are additional to this budget.
function mr3CheckBackingRaster(w,h,rw,rh,spec,bytes){
    const detail=' (native '+w+' × '+h+'; reported '+rw+' × '+rh+'; artboard '+spec.width+' × '+spec.height+')';
    const suffix=detail+'. No bitmap replacement was attempted.';
    if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||!Number.isSafeInteger(w*h)||w<spec.width||h<spec.height)throw Error('Artboard backing raster has invalid dimensions'+suffix);
    if(w!==rw||h!==rh)throw Error('Native and reported artboard raster dimensions disagree'+suffix);
    const total=w*h*bytes,limit=256*1024*1024;
    if(!Number.isSafeInteger(total)||total>limit)throw Error('Artboard backing bitmap requires '+(total/1048576).toFixed(1)+' MiB; current limit is 256 MiB per bitmap (RGB/'+(bytes===8?16:8)+')'+suffix);
}
// Artboard pixel layers may have a larger native raster domain than their visible
// bounds. Match the native format and extent, and copy only the artboard region.
function mr3ArtboardMapper(doc,node,target,spec){
    let original=null,region=null,lastSource=null,lastResult=null;
    function init(){
        const {RasterInterfaceApi}=require('affinity:dom'),{RasterFormat}=require('/rasterobject.js');
        if(!mr3Fits(node,target,spec))throw Error('Grain layer bounds changed before raster mapping');
        const ri=RasterInterfaceApi.fromNode(node.handle),w=RasterInterfaceApi.getWidth(ri),h=RasterInterfaceApi.getHeight(ri);
        const bytes=doc.format.value===RasterFormat.RGBA16.value?8:4;
        mr3CheckBackingRaster(w,h,node.rasterWidth,node.rasterHeight,spec,bytes);
        const domain=Array.from(RasterInterfaceApi.getDomainTransform(ri).data),local=Array.from(node.localToSpreadTransform.data);
        const valid=t=>t.length===6&&t.every(Number.isFinite);
        const translation=t=>valid(t)&&mr3Near(t[0],1)&&mr3Near(t[1],0)&&mr3Near(t[3],0)&&mr3Near(t[4],1);
        const equal=(a,b)=>valid(a)&&valid(b)&&a.every((v,i)=>mr3Near(v,b[i]));
        const compose=(a,b)=>[
            a[0]*b[0]+a[1]*b[3],a[0]*b[1]+a[1]*b[4],a[0]*b[2]+a[1]*b[5]+a[2],
            a[3]*b[0]+a[4]*b[3],a[3]*b[1]+a[4]*b[4],a[3]*b[2]+a[4]*b[5]+a[5]
        ];
        let layer=null;
        if(!translation(domain)||!valid(local))throw Error('Artboard raster domain is not a finite pixel-aligned translation. No bitmap replacement was attempted.');
        if(!translation(local)){
            // Resized artboards may carry a scale that is exactly cancelled by
            // the raster node transform. Require the composed transform to agree
            // with the native domain; the alpha bounds are verified below.
            layer=Array.from(node.transform.data);
            if(!valid(layer)||!equal(compose(local,layer),domain))throw Error('Artboard raster has an uncompensated transform. No bitmap replacement was attempted.');
        }
        const bitmap=node.createCompatibleBitmap(true);
        if(bitmap.width!==w||bitmap.height!==h||bitmap.format.value!==doc.format.value)throw Error('Artboard compatible bitmap does not match native raster dimensions or format');
        const buffer=bitmap.createCompatibleBuffer(true);
        if(buffer.buffer.byteLength!==w*h*bytes)throw Error('Unexpected artboard raster buffer layout');
        const pixels=bytes===8?new Uint16Array(buffer.buffer):new Uint8Array(buffer.buffer),opaque=bytes===8?65535:255;
        let x0=w,y0=h,x1=-1,y1=-1,count=0;
        for(let y=0,i=3;y<h;y++)for(let x=0;x<w;x++,i+=4){
            const alpha=pixels[i];if(!alpha)continue;
            if(alpha!==opaque)throw Error('Artboard grain has partial alpha; cannot safely map the raster');
            if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;count++;
        }
        if(x1-x0+1!==spec.width||y1-y0+1!==spec.height||count!==spec.width*spec.height)throw Error('Artboard grain alpha region does not match its visible bounds');
        const matches=(tx,ty)=>mr3Near(spec.x-tx,x0)&&mr3Near(spec.y-ty,y0);
        if(!matches(domain[2],domain[5])&&(layer||!matches(domain[2]+local[2],domain[5]+local[5])))throw Error('Artboard raster transform and alpha region disagree; no bitmap replacement was attempted');
        original=bitmap;region={w,h,x:x0,y:y0,bytes,domain,local,layer};
    }
    function map(bitmap){
        if(!region)init();
        const {w,h,x,y,bytes}=region;
        if(bitmap.width!==spec.width||bitmap.height!==spec.height)throw Error('Generated grain dimensions do not match artboard');
        if(!mr3Fits(node,target,spec)||node.rasterWidth!==w||node.rasterHeight!==h)throw Error('Artboard raster changed during editing');
        const ri=require('affinity:dom').RasterInterfaceApi,handle=ri.fromNode(node.handle);
        if(ri.getWidth(handle)!==w||ri.getHeight(handle)!==h)throw Error('Native raster extent changed during editing');
        const sameTransform=(t,expected)=>{const a=Array.from(t.data);return a.length===expected.length&&a.every((v,i)=>mr3Near(v,expected[i]));};
        if(!sameTransform(ri.getDomainTransform(handle),region.domain)||!sameTransform(node.localToSpreadTransform,region.local)||(region.layer&&!sameTransform(node.transform,region.layer)))throw Error('Native raster transform changed during editing');
        if(bitmap===lastSource&&lastResult)return lastResult;
        lastSource=null;lastResult=null;
        const src=mr3Convert(bitmap,doc.format).createCompatibleBuffer(true),dst=original.createCompatibleBuffer(true);
        if(src.buffer.byteLength!==spec.width*spec.height*bytes||dst.buffer.byteLength!==w*h*bytes)throw Error('Unexpected replacement buffer layout');
        const from=new Uint8Array(src.buffer),to=new Uint8Array(dst.buffer),rowBytes=spec.width*bytes;
        for(let j=0;j<spec.height;j++)to.set(from.subarray(j*rowBytes,(j+1)*rowBytes),((y+j)*w+x)*bytes);
        const result=dst.createCompatibleBitmap(true);
        if(result.width!==w||result.height!==h||result.format.value!==doc.format.value)throw Error('Replacement bitmap does not match native raster');
        lastSource=bitmap;lastResult=result;return result;
    }
    return {map,release(){original=null;region=null;lastSource=null;lastResult=null;}};
}
function mr3Command(doc,node,o,bitmap,old,target,position=true){
    const {CompoundCommandBuilder,DocumentCommand}=require('/commands.js'),{BlendMode}=require('affinity:common'),{NodeMoveType,NodeChildType}=require('affinity:dom');
    const c=CompoundCommandBuilder.create(),s=node.selfSelection;
    if(position){
        const roots=target.parent.children.toArray(),top=roots[roots.length-1];
        if(top&&!top.isSameNode(node))c.addCommand(DocumentCommand.createMoveNodes(s,top,NodeMoveType.After,NodeChildType.Main));
    }
    if(bitmap){
        if(target.board&&(bitmap.width!==node.rasterWidth||bitmap.height!==node.rasterHeight||bitmap.format.value!==doc.format.value))throw Error('Artboard replacement bitmap does not match native raster');
        c.addCommand(DocumentCommand.createReplaceBitmap(s,mr3Convert(bitmap,doc.format)));
    }
    c.addCommand(DocumentCommand.createSetBlendMode(s,BlendMode.LinearLight,false));
    c.addCommand(DocumentCommand.createSetOpacity(s,o.amount));
    c.addCommand(DocumentCommand.createSetBlendRanges(s,mr3Ranges(node,o)));
    c.addCommand(DocumentCommand.createSetVisibility(s,true));
    c.addCommand(DocumentCommand.createSetTagValueForKey(s,MR3_TAG,JSON.stringify(o)));
    c.addCommand(DocumentCommand.createSetTagValueForKey(s,'MRFilmGrain3.engine',MR3_VERSION));
    if(old)c.addCommand(DocumentCommand.createSetVisibility(old.selfSelection,false));
    return c.createCommand();
}
// Initial insertion at spread level is retained; subsequent edits are in-place.
function mr3Create(doc,target,spec,o,bitmap,old){
    const {RasterNodeDefinition}=require('/nodes.js'),{Transform}=require('/geometry.js'),{AddChildNodesCommandBuilder,InsertionMode,DocumentCommand}=require('/commands.js'),{NodeChildType,NodeMoveType}=require('affinity:dom');
    const history=doc.history.position;
    if(bitmap.width!==spec.width||bitmap.height!==spec.height)throw Error('Generated bitmap dimensions do not match the target');
    try{
        const def=RasterNodeDefinition.create(doc.format);def.bitmap=mr3Convert(bitmap,doc.format);
        def.transform=Transform.createTranslate(spec.x,spec.y);def.userDescription='MR Film Grain 3';
        const b=AddChildNodesCommandBuilder.create();
        b.setInsertionTarget(target.board?doc.currentSpread:target.parent);b.setInsertionMode(InsertionMode.Inside_AtBack);
        b.addRasterNode(def);const add=b.createCommand(false,NodeChildType.Main);doc.executeCommand(add,false);
        const node=add.newNodes[0];
        if(!node||!node.isRasterNode)throw Error('Insertion did not return a pixel layer');
        if(target.board&&!node.parent.isSameNode(target.parent)){
            if(!node.parent.isSameNode(doc.currentSpread))throw Error('Unexpected insertion parent');
            doc.executeCommand(DocumentCommand.createMoveNodes(node.selfSelection,target.parent,NodeMoveType.Inside,NodeChildType.Main),false);
        }
        if(!mr3Fits(node,target,spec))throw Error('Pixel layer has invalid raster dimensions, parent or spread bounds after insertion');
        doc.executeCommand(mr3Command(doc,node,o,null,old,target),false);
        return node;
    }catch(e){if(doc.history.position>history)mr3Rewind(doc,history);throw e;}
}
function mr3Rewind(doc,checkpoint){
    const start=doc.history.position;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(checkpoint)||start<checkpoint)throw Error('Invalid grain history checkpoint');
    while(doc.history.position>checkpoint){
        const before=doc.history.position;doc.undo();
        if(doc.history.position>=before||doc.history.position<checkpoint)throw Error('Could not restore grain history checkpoint');
    }
}
function mr3DeleteCommand(node){
    const {DocumentCommand}=require('/commands.js');
    if(!node.hasKey(MR3_TAG))throw Error('Refusing to remove an untagged layer');
    const selection=node.selfSelection;
    if(typeof DocumentCommand.createDeleteNodes==='function'){
        try{const command=DocumentCommand.createDeleteNodes(selection,true);if(command)return command;}catch(e){}
    }
    const native=require('affinity:commands').DocumentCommandApi;
    if(!native||typeof native.createDeleteNodesCommand!=='function'||!selection.handle)throw Error('Grain layer removal is unavailable in this Affinity version');
    const handle=native.createDeleteNodesCommand(selection.handle,true);
    if(!handle)throw Error('Could not create grain layer removal command');
    const command=new DocumentCommand(handle);
    if(command.handle!==handle)throw Error('Could not verify grain layer removal command');
    return command;
}
function mr3CommitSettings(doc,node,o,bitmap,target,remove){
    const {CompoundCommandBuilder}=require('/commands.js');
    const c=CompoundCommandBuilder.create();
    c.addCommand(mr3Command(doc,node,o,bitmap,null,target,!target.board));
    for(const old of remove){
        if(!old||old.isSameNode(node))continue;
        if(!old.parent.isSameNode(target.parent))throw Error('Superseded grain layer moved unexpectedly');
        c.addCommand(mr3DeleteCommand(old));
    }
    doc.executeCommand(c.createCommand(),false);
}
function mr3Dialog(){
    const {Document}=require('/document.js'),{Dialog,DialogResult,UnitType}=require('/dialog.js');
    const doc=Document.current;if(!doc)throw Error('Open a document first.');
    const {RasterFormat}=require('/rasterobject.js');
    if(doc.format.value!==RasterFormat.RGBA8.value&&doc.format.value!==RasterFormat.RGBA16.value)throw Error('MR Film Grain supports RGB/8 and RGB/16 documents. Convert your document to one of these formats before running.');
    const target=mr3Target(doc);if(!target)return;
    const spec=mr3Spec(doc,target),old=mr3Layer(target);
    const renderer=mr3Renderer(spec.width,spec.height),initial=mr3Read(old),history=doc.history.position;
    const largeCanvas=spec.width*spec.height>=8000000;
    const effective=o=>mr3RenderOptions(o,spec.width,spec.height),textureKey=o=>mr3TextureKey(effective(o)),bitmapFor=o=>renderer.bitmap(effective(o));
    const initialKey=textureKey(initial);
    let node=old,accepted=false,active=false,ownedHistory=history,replacedForBounds=false,mapper=null;
    try{
        if(!node||!mr3Fits(node,target,spec)){
            node=mr3Create(doc,target,spec,initial,bitmapFor(initial),old);
            if(largeCanvas)renderer.releaseBitmap();
            replacedForBounds=Boolean(old);
        }
        ownedHistory=doc.history.position;
        if(target.board)mapper=mr3ArtboardMapper(doc,node,target,spec);
        const replacementFor=o=>{const bitmap=bitmapFor(o);return mapper?mapper.map(bitmap):bitmap;};
        const dlg=Dialog.create('MR Film Grain '+MR3_VERSION);dlg.initialWidth=850;
        const add=(g,label,value,min,max,precision=0,slider=true)=>{const c=g.addUnitValueEditor(label,UnitType.Number,UnitType.Number,value,min,max).setPrecision(precision);if(slider)c.setShowPopupSlider(true);return c;};
        const pcol=dlg.addColumn(),scol=dlg.addColumn(),global=dlg.addColumn();
        const presetGroup=global.addGroup('Preset');
        const initialPreset=mr3PresetIndex(initial);
        const preset=presetGroup.addComboBox('Style',['Custom',...MR3_PRESETS.map(p=>p[0])],initialPreset);
        const reset=typeof presetGroup.addButton==='function'?presetGroup.addButton('Reset to defaults'):null;
        if(!reset)presetGroup.addStaticText('Reset','Select Default under Style');
        const globalGroup=global.addGroup('Strength and color');
        const amount=add(globalGroup,'Amount (%)',initial.amount*100,0,100),color=add(globalGroup,'Chroma (%)',initial.color*100,0,100),colorScale=add(globalGroup,'Chroma scale (% of grain)',initial.colorScale*100,25,300),polarity=add(globalGroup,'Polarity (%)',initial.polarity*100,-100,100);
        const contrast=add(globalGroup,'Contrast (0–300%)',initial.contrast*100,0,300);
        const relative=globalGroup.addSwitch('Scale relative to canvas',initial.relativeScale);
        const live=globalGroup.addSwitch('Live texture preview',true);
        const initialAmountControl=amount.value;
        const response=global.addGroup('Tonal response (%)');
        const tones=['Blacks','Shadows','Midtones','Highlights','Whites'].map((n,i)=>add(response,n,initial.tones[i]*100,0,100));
        const info=global.addGroup();info.addStaticText('Canvas',spec.width+' × '+spec.height+' px');
        if(spec.artboard)info.addStaticText('Artboard',spec.artboard);
        info.addStaticText('Version',MR3_VERSION);
        info.addStaticText('Scale','Scale 1 approximates Affinity’s Add Noise grain size.');
        const pg=pcol.addGroup('Primary grain'),sg=scol.addGroup('Secondary grain');
        const mix=add(sg,'Secondary mix (%)',initial.mix*100,0,100);
        const engine=(g,p)=>{
            const c={type:g.addComboBox('Type',MR3_TYPES,MR3_TYPES.indexOf(p.type)),size:add(g,'Scale',p.size,0.1,128,2,false),seed:add(g,'Seed',p.seed,1,2147483647,0,false)};
            const labels={density:'Density / coverage',variation:'Size variation',clustering:'Clustering',irregularity:'Irregularity',softness:'Softness',bandwidth:'Bandwidth / shaping',anisotropy:'Directionality',persistence:'Persistence'};
            for(const k of Object.keys(labels))c[k]=add(g,labels[k]+' (%)',p[k]*100,0,100);
            c.orientation=add(g,'Orientation (°)',p.orientation,0,180,0);
            c.octaves=add(g,'Octaves',p.octaves,1,6,0);
            c.lacunarity=add(g,'Lacunarity',p.lacunarity,1.1,3,2);
            return c;
        };
        const P=engine(pg,initial.primary),S=engine(sg,initial.secondary);
        const enabledState=new Map(),visibleState=new Map();
        const visible=function(c,on){
            if(visibleState.get(c)===on)return;
            try{if(typeof c.setIsVisible==='function')c.setIsVisible(on);else if('isVisible' in c)c.isVisible=on;else return;visibleState.set(c,on);}catch(e){}
        };
        const enabled=function(c,on){
            if(enabledState.get(c)===on)return;enabledState.set(c,on);
            // Wrapper availability varies between SDK revisions. Fall back to
            // visible controls rather than blocking the entire dialog.
            try{if(typeof c.setIsEnabled==='function')c.setIsEnabled(on);else if('isEnabled' in c)c.isEnabled=on;}catch(e){}
        };
        const updateEnabled=function(c,on){
            const keys=MR3_ENGINE_CONTROLS[MR3_TYPES[c.type.selectedIndex]]||[];
            for(const k of Object.keys(c)){const relevantControl=['type','size','seed'].includes(k)||keys.includes(k);enabled(c[k],on&&relevantControl);visible(c[k],relevantControl);}
        };
        const readEngine=function(c){
            const p={type:MR3_TYPES[c.type.selectedIndex],size:c.size.value,seed:c.seed.value,orientation:c.orientation.value,octaves:c.octaves.value,lacunarity:c.lacunarity.value};
            for(const k of ['density','variation','clustering','irregularity','softness','bandwidth','anisotropy','persistence'])p[k]=c[k].value/100;
            return p;
        };
        const read=function(){return mr3Validate({primary:readEngine(P),secondary:readEngine(S),mix:mix.value/100,amount:amount.value===initialAmountControl&&!presetUsed?initial.amount:amount.value/100,contrast:contrast.value/100,color:color.value/100,colorScale:colorScale.value/100,polarity:polarity.value/100,relativeScale:Boolean(relative.value),tones:tones.map(c=>c.value/100)});};
        let busy=false,pending=false,displayKey=JSON.stringify([initial,true]),previewError=null,lastPreset=initialPreset,presetSnapshot=null,presetUsed=false,resetRequested=false,writingControls=false,lastOperation='dialog-ready';
        const setNumber=(c,v)=>{if(Math.abs(c.value-v)<=1e-8)return;if(typeof c.setValue==='function')c.setValue(v);else c.value=v;if(Math.abs(c.value-v)>0.0051)throw Error('Preset value could not be applied by this Affinity version');};
        const setIndex=(c,v)=>{if(c.selectedIndex===v)return;if(typeof c.setSelectedIndex==='function')c.setSelectedIndex(v);else c.selectedIndex=v;if(c.selectedIndex!==v)throw Error('Preset selector could not be updated by this Affinity version');};
        const writeEngine=(c,p)=>{setIndex(c.type,MR3_TYPES.indexOf(p.type));for(const k of ['size','seed','orientation','octaves','lacunarity'])setNumber(c[k],p[k]);for(const k of ['density','variation','clustering','irregularity','softness','bandwidth','anisotropy','persistence'])setNumber(c[k],p[k]*100);};
        const writePreset=(o)=>{writingControls=true;try{writeEngine(P,o.primary);writeEngine(S,o.secondary);setNumber(mix,o.mix*100);setNumber(amount,o.amount*100);setNumber(contrast,o.contrast*100);setNumber(color,o.color*100);setNumber(colorScale,o.colorScale*100);setNumber(polarity,o.polarity*100);for(let i=0;i<tones.length;i++)setNumber(tones[i],o.tones[i]*100);}finally{writingControls=false;}};
        const presetKey=o=>JSON.stringify({...o,relativeScale:false});
        const syncPreset=()=>{const index=preset.selectedIndex;if(index!==lastPreset){lastPreset=index;if(index>0){presetUsed=true;writePreset(mr3Preset(index-1));presetSnapshot=presetKey(read());}else presetSnapshot=null;}else if(index>0&&presetSnapshot!==presetKey(read())){lastPreset=0;presetSnapshot=null;writingControls=true;try{setIndex(preset,0);}finally{writingControls=false;}}};
        if(initialPreset>0)presetSnapshot=presetKey(read());
        const syncReset=()=>{
            if(!resetRequested)return;
            resetRequested=false;presetUsed=true;lastPreset=1;writePreset(mr3Defaults());writingControls=true;try{if(relative.value){if(typeof relative.setValue==='function')relative.setValue(false);else relative.value=false;}setIndex(preset,1);}finally{writingControls=false;}presetSnapshot=presetKey(read());
        };
        const updateUI=function(){updateEnabled(P,mix.value<100);updateEnabled(S,mix.value>0);enabled(colorScale,color.value>0);};
        const preview=function(){
            if(!active||previewError||writingControls)return;
            if(busy){pending=true;return;}
            busy=true;
            try{
                do{
                pending=false;
                lastOperation='sync-controls';syncReset();syncPreset();updateUI();const o=read(),key=textureKey(o),nextDisplayKey=JSON.stringify([o,Boolean(live.value)]);
                if(nextDisplayKey===displayKey)break;
                lastOperation='texture-or-appearance-preview';
                const bitmap=!live.value||key===initialKey?null:replacementFor(o);
                doc.executeCommand(mr3Command(doc,node,o,bitmap,null,target,!target.board),true);
                displayKey=nextDisplayKey;lastOperation='preview-complete';
                if(pending&&JSON.stringify([read(),Boolean(live.value)])===displayKey)pending=false;
                }while(active&&pending);
            }catch(e){if(String(e).includes('DISPOSED')){active=false;return;}previewError=e;console.log('MR Film Grain preview failed: '+String(e));}finally{busy=false;}
        };
        updateUI();active=true;dlg.onControlValueChangedHandler=preview;
        if(reset)reset.onValueChangedHandler=()=>{if(!active||previewError)return;resetRequested=true;preview();};
        let result;
        try{result=dlg.runModal();}
        catch(e){
            if(String(e)!=='Error: ABORTED'&&String(e)!=='ABORTED')throw e;
            console.log('MR Film Grain: Affinity aborted the dialog during '+lastOperation+' ('+spec.width+' × '+spec.height+'). Changes were not applied.');
            if(previewError)throw previewError;
            return;
        }
        active=false;
        if(mr3OK(result,DialogResult)){
            if(previewError)throw previewError;
            syncReset();syncPreset();
            const o=read(),changed=textureKey(o)!==initialKey;
            doc.clearPreviews();
            const remove=replacedForBounds?[old]:[];
            const bitmap=changed?replacementFor(o):null;
            if(doc.history.position!==ownedHistory)throw Error('Document history changed unexpectedly before grain commit');
            mr3CommitSettings(doc,node,o,bitmap,target,remove);
            ownedHistory=doc.history.position;accepted=true;
        }
    }finally{
        active=false;
        if(mapper)mapper.release();
        renderer.release();
        doc.clearPreviews();
        if(!accepted&&doc.history.position===ownedHistory&&ownedHistory>history)mr3Rewind(doc,history);
    }

}
mr3Dialog();
