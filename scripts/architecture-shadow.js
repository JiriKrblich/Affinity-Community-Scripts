'use strict';

// Architecture Shadow 4.7 — experimental Affinity 3.3.3 JavaScript.
// Author: https://pedroazambujavarela.net
// Select any mixture of objects. Closed, filled contours cast shadows;
// open curves, strokes and unsupported objects are ignored.
// The originals are preserved.
// Each selected wall is processed independently; no Boolean Add is required.
// Blur is optional and off by default. If enabled, it is calculated from
// distance along each casting edge, without Field Blur pins or plugins.
// CURVE_TOLERANCE_PX is intentionally fixed here for tinkerers.
(function () {
    const { Document } = require('/document.js');
    const { Application } = require('/application.js');
    const { Environment } = require('/environment.js');
    const { File } = require('/fs.js');
    const { Dialog, DialogResult } = require('/dialog.js');
    const { UnitType } = require('/units.js');
    const { CurveBuilder, PolyCurve, Polygon, Transform } = require('/geometry.js');
    const { PolyCurveNodeDefinition, ImageNodeDefinition, ContainerNodeDefinition,
        NodeChildType } = require('/nodes.js');
    const { PixelBuffer, RasterFormat } = require('/rasterobject.js');
    const { FillDescriptor } = require('/fills.js');
    const { SVG11 } = require('/colours.js');
    const { LineStyleDescriptor } = require('/linestyle.js');
    const { BlendMode } = require('affinity:common');
    const { DocumentCommand: C, CompoundCommandBuilder, AddChildNodesCommandBuilder,
        NodeMoveType } = require('/commands.js');

    const CURVE_TOLERANCE_PX = 0.1;
    const BLUR_LEVELS = 16;
    // At growth 1 the blur increases linearly with shadow distance. Values
    // below 1 increase blur earlier while leaving the wall contact sharp.
    const DEFAULT_BLUR_GROWTH = 1.5;
    // Gradual attenuation stops the far end reading as one flat grey slab.
    const DEFAULT_FAR_FADE_PERCENT = 45;
    const MAX_BITMAP_PIXELS = 12000000;
    const TARGET_BITMAP_PIXELS = 4000000;
    const SAMPLES = [[0.25,0.25],[0.75,0.25],[0.25,0.75],[0.75,0.75]];
    const PRESET_ANGLES=[0,45,90,135,180,225,270,315];

    function presetIndexForAngle(value) {
        const index=PRESET_ANGLES.findIndex(n=>Math.abs(n-value)<0.01);
        return index<0?0:index+1;
    }

    function snapAngle(value) {
        return Math.max(0,Math.min(360,Math.round(value/45)*45));
    }

    function normalizedSettings(s) {
        if (!s) return null;
        const normalized={...s,snap45:typeof s.snap45==='boolean' ? s.snap45 :
            Math.abs(s.angle-snapAngle(s.angle))<0.01};
        return validSettings(normalized) ? normalized : null;
    }

    function validSettings(s) {
        return !!s && Number.isFinite(s.stamp) && Number.isFinite(s.angle) &&
            s.angle>=0 && s.angle<=360 && Number.isFinite(s.lengthMm) && s.lengthMm>0 &&
            Number.isFinite(s.blurMm) && s.blurMm>=0 &&
            Number.isFinite(s.growth) && s.growth>=0.3 && s.growth<=6 &&
            Number.isFinite(s.fade) && s.fade>=0 && s.fade<=100 &&
            Number.isFinite(s.opacity) && s.opacity>=0 && s.opacity<=100 &&
            typeof s.hard==='boolean' && typeof s.snap45==='boolean';
    }

    function settingsDescription(s) {
        const values=[s.stamp,s.angle,s.lengthMm,s.blurMm,s.growth,
            s.fade,s.opacity,s.hard?1:0,s.snap45?1:0].join(',');
        return 'Architecture Shadow — '+(s.hard?'hard':'soft')+' [AS10:'+values+']';
    }

    function settingsContainerDescription(s) {
        return 'Architecture Shadow Settings '+settingsDescription(s).match(/\[AS10:[^\]]+\]/)[0];
    }

    function saveSettingsContainer(doc,parent,settings) {
        const description=settingsContainerDescription(settings);
        let existing=null;
        try {
            existing=parent.children.toArray().find(node=>node.isContainerNode &&
                typeof node.userDescription==='string' &&
                /^Architecture Shadow Settings \[AS(?:9|10):/.test(node.userDescription));
        } catch (e) { console.log('Could not inspect settings container: '+e.message); }
        if (existing) {
            try {
                existing.userDescription=description;
                if (existing.userDescription===description) return true;
            } catch (e) { console.log('Could not update settings container: '+e.message); }
        }
        try {
            const def=ContainerNodeDefinition.create(description);
            const add=AddChildNodesCommandBuilder.create();
            add.setInsertionTarget(parent);
            add.addContainerNode(def);
            doc.executeCommand(add.createCommand(false,NodeChildType.Main),false);
            return parent.children.toArray().some(node=>node.isContainerNode &&
                node.userDescription===description);
        } catch (e) {
            console.log('Could not create settings container: '+e.message);
            return false;
        }
    }

    function parseSettings(description) {
        const match=typeof description==='string' && description.match(/\[AS(9|10):([^\]]+)\]/);
        if (!match) return null;
        const parts=match[2].split(',').map(Number);
        if (parts.length!==(match[1]==='10'?9:8) || parts.some(v=>!Number.isFinite(v))) return null;
        const [stamp,angle,lengthMm,blurMm,growth,fade,opacity,hard,snap45]=parts;
        if ((hard!==0 && hard!==1) || (match[1]==='10' && snap45!==0 && snap45!==1))
            return null;
        return normalizedSettings({stamp,angle,lengthMm,blurMm,growth,fade,opacity,
            hard:hard===1,snap45:match[1]==='10'?snap45===1:undefined});
    }

    function loadLastSettings(doc) {
        let latest=normalizedSettings(globalThis.__architectureShadowSoftLast);
        try {
            if (Environment.permissions.fileSystem) {
                const fromFile=normalizedSettings(JSON.parse(File.readAll(settingsPath()).toString()));
                if (fromFile && (!latest || fromFile.stamp>latest.stamp))
                    latest=fromFile;
            }
        } catch (e) { /* No saved file yet, or file access failed. */ }
        function visit(node) {
            let found=null;
            try { found=parseSettings(node.userDescription); } catch (e) { /* Root nodes may have no description. */ }
            if (found && (!latest || found.stamp>latest.stamp)) latest=found;
            let children=null;
            try { children=node.children?.toArray(); } catch (e) { /* Ignore unsupported child lists. */ }
            if (children) children.forEach(visit);
        }
        try { visit(doc.rootNode); } catch (e) {
            console.log('Could not read previous shadow settings: '+e.message);
        }
        return latest;
    }

    function settingsPath() {
        const desktop=Application.userDesktopPath;
        return desktop+(desktop.endsWith('/')?'':'/')+'.architecture-shadow-settings.json';
    }

    function saveFileSettings(settings) {
        let file=null;
        try {
            if (!Environment.permissions.fileSystem) return false;
            file=File.create(settingsPath(),'wb');
            file.writeString(JSON.stringify(settings));
            file.close();
            return true;
        } catch (e) {
            try { if (file) file.close(); } catch (ignore) {}
            console.log('Could not save shadow settings file: '+e.message);
            return false;
        }
    }

    function rememberSettings(doc,settings,spread) {
        try { globalThis.__architectureShadowSoftLast=settings; } catch (ignore) {}
        function write(node) {
            if (!node) return false;
            const old=typeof node.userDescription==='string' ? node.userDescription : '';
            const other=old.replace(/(?:\n)?Architecture Shadow — (?:hard|soft) \[AS(?:9|10):[^\]]+\]/g,'').trimEnd();
            const next=other+(other?'\n':'')+settingsDescription(settings);
            node.userDescription=next;
            return node.userDescription===next;
        }
        let inRoot=false,inSpread=false;
        try { inRoot=write(doc.rootNode); }
        catch (e) { console.log('Document-root settings unavailable: '+e.message); }
        try { if (spread?.isSpreadNode) inSpread=write(spread); }
        catch (e) { console.log('Spread settings unavailable: '+e.message); }
        saveFileSettings(settings);
        if (!inRoot && !inSpread) console.log('Settings were not stored in document metadata.');
        return inRoot || inSpread;
    }

    function removeLegacySettingsMarker(node) {
        if (!node || node.isSpreadNode || node.isDocumentNode) return false;
        try {
            const before=node.userDescription;
            if (typeof before!=='string') return false;
            const after=before.replace(/(?:\n)?Architecture Shadow — (?:hard|soft) \[AS(?:9|10):[^\]]+\]/g,'').trimEnd();
            if (after===before) return false;
            node.userDescription=after;
            return node.userDescription===after;
        } catch (e) { console.log('Could not remove an older settings marker: '+e.message); }
        return false;
    }

    function getSources(selected) {
        const candidates = [];
        let skipped = 0;
        function sameNode(a,b) {
            if (a===b) return true;
            try { return !!a && !!b && a.isSameNode(b); }
            catch (e) { return false; }
        }
        function collect(node) {
            if (!node || candidates.some(n=>sameNode(n,node))) return;
            try {
                if (node.isPolyCurveNode || node.isShapeNode) {
                    const pc=node.polyCurve;
                    if (node.hasBrushFill && pc && pc.curveCount>0)
                        { candidates.push(node); return; }
                }
            } catch (e) {
                // A single unreadable imported object must not stop the set.
            }
            try {
                const children=node.children?.toArray();
                if (children?.length) { children.forEach(collect); return; }
            } catch (e) { /* Ignore this one object. */ }
            skipped++;
        }
        selected.forEach(collect);
        if (!candidates.length)
            throw new Error('No closed, filled wall contours were found in the selection.');
        const sources=[];
        for (const node of candidates) {
            try {
                const curve=node.polyCurve.clone().transform(node.baseToSpreadTransform);
                const loops=polygonise(curve);
                if (loops.length) sources.push({node,loops}); else skipped++;
            } catch (e) { skipped++; }
        }
        if (!sources.length)
            throw new Error('No usable closed, filled wall contours were found in the selection.');
        // A document may contain selected objects on several pages. Use the
        // first usable page and ignore contours on other pages.
        function spreadOf(node) {
            try {
                for (let current=node;current;current=current.parent)
                    if (current.isSpreadNode || current.isArtboardNode) return current;
            } catch (e) { /* Skip an object with a broken parent chain. */ }
            return null;
        }
        const firstSpread=spreadOf(sources[0].node);
        const samePage=sources.filter(s=>sameNode(spreadOf(s.node),firstSpread));
        skipped+=sources.length-samePage.length;
        if (!samePage.length)
            throw new Error('No usable wall contours share a page.');
        function contains(ancestor,node) {
            for (let current=node;current;current=current.parent)
                if (sameNode(current,ancestor)) return true;
            return false;
        }
        let parent=samePage[0].node.parent;
        while (parent && !samePage.every(s=>contains(parent,s.node))) parent=parent.parent;
        if (!parent) throw new Error('Selected walls have no common container.');
        const originalParent=parent;
        function childUnder(node) {
            let child=node;
            while (child.parent && !sameNode(child.parent,parent)) child=child.parent;
            return child;
        }
        // Imported DWG compounds are VectorNodes, not GroupNodes. A shadow
        // inserted inside one is clipped to the compound's own geometry.
        // Move up through groups and compounds to the containing layer/page.
        while (parent.parent && (parent.isGroupNode ||
            (!parent.isContainerNode && !parent.isSpreadNode && !parent.isArtboardNode)))
            parent=parent.parent;
        if (parent.isDocumentNode)
            throw new Error('Select walls on the same page or artboard.');
        const siblings=parent.children.toArray();
        // Affinity lists children back to front. Before the backmost selected
        // sibling is below every selected wall and outside any selected group.
        const insertionIndex=Math.min(...samePage.map(s=>
            siblings.findIndex(n=>sameNode(n,childUnder(s.node)))));
        if (insertionIndex<0) throw new Error('Could not locate the selected walls in their container.');
        const loops=[];
        samePage.forEach((source,id)=>source.loops.forEach(loop=>
            loops.push({pts:loop.pts,sign:loop.sign,sourceId:id})));
        return {loops,parent,originalParent,insertionIndex,count:samePage.length,skipped};
    }

    function polygonise(source) {
        const loops = [];
        let pointsTotal = 0;
        for (let i = 0; i < source.curveCount; i++) {
            let curve,polygon;
            try {
                curve=source.at(i);
                if (!curve.isClosed) continue;
                polygon=new Polygon(curve.generatePolygon(CURVE_TOLERANCE_PX));
            } catch (e) { continue; }
            const pts = [];
            try {
                for (let j = 0; j < polygon.pointCount; j++) {
                    const p = polygon.getPoint(j);
                    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Invalid curve coordinates.');
                    if (!pts.length || Math.hypot(p.x-pts[pts.length-1].x,p.y-pts[pts.length-1].y)>1e-7)
                        pts.push({x:p.x,y:p.y});
                }
            } catch (e) { continue; }
            if (pts.length>1 && Math.hypot(pts[0].x-pts[pts.length-1].x,
                pts[0].y-pts[pts.length-1].y)<1e-7) pts.pop();
            if (pts.length<3) continue;
            pointsTotal += pts.length;
            if (pointsTotal>6000) throw new Error('Too many curve segments. Increase CURVE_TOLERANCE_PX.');
            const area2 = pts.reduce((sum,p,j)=>{
                const q=pts[(j+1)%pts.length]; return sum+p.x*q.y-q.x*p.y;
            },0);
            if (Math.abs(area2)<1e-8) continue;
            loops.push({pts, sign:Math.sign(area2)});
        }
        // An otherwise valid object may contain only open or degenerate parts.
        return loops;
    }

    function inside(points, x, y) {
        let hit = false;
        for (let i=0,j=points.length-1; i<points.length; j=i++) {
            const a=points[i], b=points[j];
            if ((a.y>y)!==(b.y>y) && x < (b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) hit=!hit;
        }
        return hit;
    }

    function rasterise(loops, dx, dy, maxBlurRadius) {
        const quads=[];
        let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
        for (const loop of loops) {
            for (const p of loop.pts) {
                minX=Math.min(minX,p.x,p.x+dx); minY=Math.min(minY,p.y,p.y+dy);
                maxX=Math.max(maxX,p.x,p.x+dx); maxY=Math.max(maxY,p.y,p.y+dy);
            }
            const pts=loop.pts;
            for (let i=0;i<pts.length;i++) {
                const a=pts[i], b=pts[(i+1)%pts.length];
                if (loop.sign*((b.y-a.y)*dx-(b.x-a.x)*dy)<=1e-8) continue;
                const cross=(b.x-a.x)*dy-(b.y-a.y)*dx;
                if (Math.abs(cross)<1e-10) continue;
                const polygon=[a,b,{x:b.x+dx,y:b.y+dy},{x:a.x+dx,y:a.y+dy}];
                quads.push({polygon,a,b,cross,
                    minX:Math.min(...polygon.map(p=>p.x)),maxX:Math.max(...polygon.map(p=>p.x)),
                    minY:Math.min(...polygon.map(p=>p.y)),maxY:Math.max(...polygon.map(p=>p.y))});
            }
        }
        if (!quads.length) throw new Error('No casting edges found for this direction.');
        // Three box passes extend to the requested visible blur radius.
        const pad=Math.ceil(maxBlurRadius)+4;
        const originX=Math.floor(minX)-pad, originY=Math.floor(minY)-pad;
        const width=Math.ceil(maxX)+pad-originX, height=Math.ceil(maxY)+pad-originY;
        if (!Number.isSafeInteger(width*height) || width*height>MAX_BITMAP_PIXELS)
            throw new Error('The soft shadow bitmap is too large. Reduce blur or select fewer walls.');
        const coverage=new Uint8Array(width*height);
        const depth=new Uint8Array(width*height);
        // Each wall has its own even-odd cap. XOR across independent walls
        // would wrongly erase their overlapping shadows.
        const capMap=new Map();
        for (const loop of loops) {
            const id=loop.sourceId??0;
            if (!capMap.has(id)) capMap.set(id,{loops:[],minX:Infinity,maxX:-Infinity,
                minY:Infinity,maxY:-Infinity});
            const cap=capMap.get(id);
            cap.loops.push(loop);
            for (const p of loop.pts) {
                cap.minX=Math.min(cap.minX,p.x+dx); cap.maxX=Math.max(cap.maxX,p.x+dx);
                cap.minY=Math.min(cap.minY,p.y+dy); cap.maxY=Math.max(cap.maxY,p.y+dy);
            }
        }
        const caps=Array.from(capMap.values());
        const active=[],activeCaps=[];
        for (let py=0;py<height;py++) {
            const sy=originY+py;
            active.length=0;activeCaps.length=0;
            for (const q of quads) if (sy+1>=q.minY && sy<=q.maxY) active.push(q);
            for (const cap of caps) if (sy+1>=cap.minY && sy<=cap.maxY) activeCaps.push(cap);
            if (!active.length && !activeCaps.length) continue;
            for (let px=0;px<width;px++) {
                const sx=originX+px;
                let count=0, distSum=0;
                for (const [ox,oy] of SAMPLES) {
                    const x=sx+ox,y=sy+oy;
                    let t=Infinity;
                    for (const cap of activeCaps) if (x>=cap.minX && x<=cap.maxX &&
                        y>=cap.minY && y<=cap.maxY) {
                        let parity=false;
                        for (const loop of cap.loops)
                            if (inside(loop.pts,x-dx,y-dy)) parity=!parity;
                        if (parity) {t=1;break;}
                    }
                    for (const q of active) {
                        if (x<q.minX || x>q.maxX || y<q.minY || y>q.maxY) continue;
                        if (inside(q.polygon,x,y)) {
                            const value=((q.b.x-q.a.x)*(y-q.a.y)-
                                (q.b.y-q.a.y)*(x-q.a.x))/q.cross;
                            t=Math.min(t,Math.max(0,Math.min(1,value)));
                        }
                    }
                    if (Number.isFinite(t)) {count++;distSum+=t;}
                }
                if (count) {
                    const idx=py*width+px;
                    coverage[idx]=Math.round(count*255/SAMPLES.length);
                    depth[idx]=Math.round(255*distSum/count);
                }
            }
        }
        return {coverage,depth,width,height,originX,originY};
    }

    function estimatePixels(loops,dx,dy,blur,scale) {
        let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
        for (const loop of loops) for (const p of loop.pts) {
            minX=Math.min(minX,p.x,p.x+dx); minY=Math.min(minY,p.y,p.y+dy);
            maxX=Math.max(maxX,p.x,p.x+dx); maxY=Math.max(maxY,p.y,p.y+dy);
        }
        const pad=Math.ceil(blur*scale)+4;
        return (Math.ceil(maxX*scale)+pad-Math.floor(minX*scale)+pad)*
            (Math.ceil(maxY*scale)+pad-Math.floor(minY*scale)+pad);
    }

    function chooseRasterScale(loops,dx,dy,blur) {
        const fullSize=estimatePixels(loops,dx,dy,blur,1);
        if (!Number.isFinite(fullSize) || fullSize<=0)
            throw new Error('Invalid shadow dimensions.');
        let scale=Math.min(1,Math.sqrt(TARGET_BITMAP_PIXELS/fullSize));
        while (estimatePixels(loops,dx,dy,blur,scale)>TARGET_BITMAP_PIXELS)
            scale*=0.98;
        return scale;
    }

    function rasteriseAdaptive(loops,dx,dy,blur) {
        const scale=chooseRasterScale(loops,dx,dy,blur);
        const scaled=scale===1 ? loops : loops.map(loop=>({sign:loop.sign,
            sourceId:loop.sourceId,
            pts:loop.pts.map(p=>({x:p.x*scale,y:p.y*scale}))}));
        const raster=rasterise(scaled,dx*scale,dy*scale,blur*scale);
        raster.scale=scale;
        return raster;
    }

    function measureRenderRate(loops,dx,dy,blur,growth,fade) {
        const fullSize=estimatePixels(loops,dx,dy,blur,1);
        let scale=Math.min(1,Math.sqrt(65536/fullSize));
        while (estimatePixels(loops,dx,dy,blur,scale)>65536) scale*=0.98;
        const sampleLoops=scale===1 ? loops : loops.map(loop=>({sign:loop.sign,
            sourceId:loop.sourceId,
            pts:loop.pts.map(p=>({x:p.x*scale,y:p.y*scale}))}));
        const start=Date.now();
        const sample=rasterise(sampleLoops,dx*scale,dy*scale,blur*scale);
        const geometryMs=Date.now()-start;
        const blurStart=Date.now();
        variableBlur(sample.coverage,sample.depth,sample.width,sample.height,
            blur*scale,growth,fade);
        const blurMs=Date.now()-blurStart;
        return (Math.max(1,geometryMs)+Math.max(1,blurMs))/
            (sample.width*sample.height);
    }

    function estimatedWait(loops,dx,dy,blur,rate) {
        const scale=chooseRasterScale(loops,dx,dy,blur);
        const pixels=estimatePixels(loops,dx,dy,blur,scale);
        const seconds=Math.max(1,Math.ceil(pixels*rate*1.3/1000));
        return seconds<60 ? `Approx. ${seconds} s` :
            `Approx. ${Math.ceil(seconds/60)} min`;
    }

    function boxHorizontal(input,output,w,h,r) {
        const divisor=2*r+1;
        for (let y=0;y<h;y++) {
            const row=y*w; let sum=0;
            for (let x=0;x<Math.min(w,r+1);x++) sum+=input[row+x];
            for (let x=0;x<w;x++) {
                output[row+x]=sum/divisor;
                if (x>=r) sum-=input[row+x-r];
                if (x+r+1<w) sum+=input[row+x+r+1];
            }
        }
    }
    function boxVertical(input,output,w,h,r) {
        const divisor=2*r+1;
        for (let x=0;x<w;x++) {
            let sum=0;
            for (let y=0;y<Math.min(h,r+1);y++) sum+=input[y*w+x];
            for (let y=0;y<h;y++) {
                output[y*w+x]=sum/divisor;
                if (y>=r) sum-=input[(y-r)*w+x];
                if (y+r+1<h) sum+=input[(y+r+1)*w+x];
            }
        }
    }
    function variableBlurOutput(coverage,depth,w,h,maxBlurRadius,
        growth=DEFAULT_BLUR_GROWTH,farFade=DEFAULT_FAR_FADE_PERCENT/100) {
        const n=w*h, output=new Float32Array(n);
        if (!Number.isFinite(maxBlurRadius) || maxBlurRadius<0 ||
            !Number.isFinite(growth) || growth<0.3 || growth>6 ||
            !Number.isFinite(farFade) || farFade<0 || farFade>1)
            throw new Error('Invalid blur radius, growth, or fade.');
        if (maxBlurRadius===0) {
            for (let i=0;i<n;i++) output[i]=(coverage[i]/255)*
                (1-farFade*Math.pow(depth[i]/255,0.55));
            return output;
        }
        // The blur radius belongs to the output pixel. Outside the hard
        // silhouette, extend depth by a coverage-weighted smooth field.
        // A nearest-pixel field produced visible Voronoi seams at corners.
        const depthField=new Uint8Array(depth);
        const source=new Float32Array(n), fieldWeight=new Float32Array(n),
            fieldValue=new Float32Array(n), scratch=new Float32Array(n);
        let any=false;
        for (let i=0;i<n;i++) {
            source[i]=coverage[i]/255;
            fieldWeight[i]=source[i];
            fieldValue[i]=source[i]*depth[i]/255;
            if (coverage[i]) any=true;
        }
        if (!any) return output;
        const fieldRadius=Math.max(1,Math.ceil(maxBlurRadius/3));
        for (let pass=0;pass<3;pass++) {
            boxHorizontal(fieldWeight,scratch,w,h,fieldRadius);
            boxVertical(scratch,fieldWeight,w,h,fieldRadius);
            boxHorizontal(fieldValue,scratch,w,h,fieldRadius);
            boxVertical(scratch,fieldValue,w,h,fieldRadius);
        }
        for (let i=0;i<n;i++) if (fieldWeight[i]>1e-8) {
            const smoothDepth=Math.round(255*Math.max(0,Math.min(1,
                fieldValue[i]/fieldWeight[i])));
            // Use the same continuous field on both sides of the translated
            // cap. Keep the raw, smaller depth at casting edges so contact
            // stays sharp. This removes the visible original-offset seam.
            depthField[i]=coverage[i] ? Math.min(depth[i],smoothDepth) : smoothDepth;
        }
        // Interpolate between neighbouring radii to avoid visible bands.
        const lower=new Uint8Array(256), fraction=new Float32Array(256);
        const fadeFactor=new Float32Array(256);
        for (let d=0;d<256;d++) {
            const position=Math.pow(d/255,growth)*(BLUR_LEVELS-1);
            lower[d]=Math.floor(position);
            fraction[d]=position-lower[d];
            // Fade also starts early; every positive depth loses some density.
            fadeFactor[d]=1-farFade*Math.pow(d/255,0.55);
        }
        const layer=new Float32Array(n);
        for (let level=0;level<BLUR_LEVELS;level++) {
            layer.set(source);
            // Three equal box passes approximate a Gaussian. The box radius
            // is roughly sigma; the full visible support is three radii.
            const radius=Math.round((maxBlurRadius/3)*level/(BLUR_LEVELS-1));
            if (radius>0) for (let pass=0;pass<3;pass++) {
                boxHorizontal(layer,scratch,w,h,radius);
                boxVertical(scratch,layer,w,h,radius);
            }
            for (let i=0;i<n;i++) {
                const lo=lower[depthField[i]],f=fraction[depthField[i]];
                const weight=level===lo ? 1-f : level===lo+1 ? f : 0;
                if (weight>0) output[i]+=layer[i]*weight;
            }
        }
        for (let i=0;i<n;i++) output[i]*=fadeFactor[depthField[i]];
        return output;
    }

    function variableBlurSource(coverage,depth,w,h,maxBlurRadius,
        growth=DEFAULT_BLUR_GROWTH,farFade=DEFAULT_FAR_FADE_PERCENT/100) {
        const n=w*h, output=new Float32Array(n);
        if (!Number.isFinite(maxBlurRadius) || maxBlurRadius<0 ||
            !Number.isFinite(growth) || growth<0.3 || growth>6 ||
            !Number.isFinite(farFade) || farFade<0 || farFade>1)
            throw new Error('Invalid blur radius, growth, or fade.');
        if (maxBlurRadius===0) {
            for (let i=0;i<n;i++) output[i]=(coverage[i]/255)*
                (1-farFade*Math.pow(depth[i]/255,0.55));
            return output;
        }
        // Each covered pixel deposits its density into two neighbouring blur
        // levels. Blur those deposits, then sum them. Choosing radius from an
        // *output* pixel left unblurred gaps around convex corners and ends.
        // Source-side deposition also has no exterior depth-field boundary.
        const lower=new Uint8Array(256), fraction=new Float32Array(256);
        const fadeFactor=new Float32Array(256);
        for (let d=0;d<256;d++) {
            const position=Math.pow(d/255,growth)*(BLUR_LEVELS-1);
            lower[d]=Math.floor(position);
            fraction[d]=position-lower[d];
            // Fade also starts early; every positive depth loses some density.
            fadeFactor[d]=1-farFade*Math.pow(d/255,0.55);
        }
        const layer=new Float32Array(n), scratch=new Float32Array(n);
        for (let level=0;level<BLUR_LEVELS;level++) {
            layer.fill(0);
            for (let i=0;i<n;i++) if (coverage[i]) {
                const d=depth[i],lo=lower[d],f=fraction[d];
                const weight=level===lo ? 1-f : level===lo+1 ? f : 0;
                if (weight>0) layer[i]=(coverage[i]/255)*fadeFactor[d]*weight;
            }
            // Three equal box passes approximate a Gaussian. The box radius
            // is roughly sigma; the full visible support is three radii.
            const radius=Math.round((maxBlurRadius/3)*level/(BLUR_LEVELS-1));
            if (radius>0) for (let pass=0;pass<3;pass++) {
                boxHorizontal(layer,scratch,w,h,radius);
                boxVertical(scratch,layer,w,h,radius);
            }
            for (let i=0;i<n;i++) output[i]+=layer[i];
        }
        return output;
    }

    function variableBlur(coverage,depth,w,h,maxBlurRadius,
        growth=DEFAULT_BLUR_GROWTH,farFade=DEFAULT_FAR_FADE_PERCENT/100) {
        const base=variableBlurOutput(coverage,depth,w,h,maxBlurRadius,growth,farFade);
        if (maxBlurRadius===0) return base;
        const fill=variableBlurSource(coverage,depth,w,h,maxBlurRadius,growth,farFade);
        // Keep the validated interior fade. Add a restrained share of the
        // source-side penumbra where the output field dropped it at ends.
        // The upper limit avoids an opaque rim where several casts overlap.
        for (let i=0;i<base.length;i++) if (fill[i]>base[i])
            base[i]=Math.min(0.97,base[i]+0.25*(fill[i]-base[i]));
        return base;
    }

    function addBitmap(doc, parent, insertionIndex, raster, alpha, opacity,
        preview=false,settings=null) {
        const {width:w,height:h,originX,originY}=raster;
        const buffer=PixelBuffer.create(w,h,RasterFormat.RGBA8);
        const bytes=new Uint8Array(buffer.buffer);
        for (let i=0,j=0;i<alpha.length;i++,j+=4) {
            bytes[j]=0;bytes[j+1]=0;bytes[j+2]=0;
            bytes[j+3]=Math.round(255*Math.max(0,Math.min(1,alpha[i])));
        }
        const bitmap=buffer.createCompatibleBitmap(true);
        const def=ImageNodeDefinition.create(RasterFormat.RGB8);
        def.bitmap=bitmap;
        const scale=raster.scale||1;
        def.transform=parent.localToSpreadTransform.inverted.multiply(
            Transform.createTranslate(originX/scale,originY/scale).multiply(
                Transform.createScale(1/scale)));
        def.userDescription=preview ? 'Architecture Shadow — footprint preview' :
            settings ? settingsDescription(settings) : 'Architecture Shadow — raster';
        const add=AddChildNodesCommandBuilder.create();
        add.setInsertionTarget(parent);
        add.addImageNode(def);
        const all=CompoundCommandBuilder.create();
        all.addCommand(add.createCommand(true,NodeChildType.Main));
        all.addCommand(C.createSetBlendMode(null,BlendMode.Multiply,false));
        all.addCommand(C.createSetOpacity(null,opacity/100));
        const anchor=parent.children.toArray()[insertionIndex];
        if (anchor) all.addCommand(C.createMoveNodes(null,anchor,NodeMoveType.Before,NodeChildType.Main));
        doc.executeCommand(all.createCommand(),preview);
    }

    function outlinePaths(loops,dx,dy) {
        const paths=[];
        function path(points,closed) { paths.push({points,closed}); }
        for (const loop of loops) {
            const pts=loop.pts,n=pts.length;
            // Translated wall edge and casting edges bound the hard footprint.
            path(pts.map(p=>({x:p.x+dx,y:p.y+dy})),true);
            const casts=[];
            for (let i=0;i<n;i++) {
                const a=pts[i],b=pts[(i+1)%n];
                casts[i]=loop.sign*((b.y-a.y)*dx-(b.x-a.x)*dy)>1e-8;
                if (casts[i]) path([a,b],false);
            }
            // Only silhouette transition vertices need connector lines.
            for (let i=0;i<n;i++) if (casts[(i+n-1)%n]!==casts[i]) {
                const p=pts[i];
                path([p,{x:p.x+dx,y:p.y+dy}],false);
            }
        }
        return paths;
    }

    function addOutlinePreview(doc,parent,insertionIndex,loops,dx,dy) {
        const poly=PolyCurve.create();
        const paths=outlinePaths(loops,dx,dy);
        if (!paths.length) throw new Error('No outline could be made for this direction.');
        for (const {points,closed} of paths) {
            const builder=CurveBuilder.create().beginXY(points[0].x,points[0].y);
            for (let i=1;i<points.length;i++) builder.lineToXY(points[i].x,points[i].y);
            poly.addCurve((closed ? builder.close() : builder).createCurve());
        }
        const none=FillDescriptor.createNone();
        const def=PolyCurveNodeDefinition.create(poly,none,
            FillDescriptor.createSolid(SVG11.blue),
            LineStyleDescriptor.createDefault(1),none);
        def.transform=parent.localToSpreadTransform.inverted;
        def.userDescription='Architecture Shadow — footprint outline';
        const add=AddChildNodesCommandBuilder.create();
        add.setInsertionTarget(parent);
        add.addPolyCurveNode(def);
        const all=CompoundCommandBuilder.create();
        all.addCommand(add.createCommand(true,NodeChildType.Main));
        const anchor=parent.children.toArray()[insertionIndex];
        if (anchor) all.addCommand(C.createMoveNodes(null,anchor,NodeMoveType.Before,NodeChildType.Main));
        doc.executeCommand(all.createCommand(),true);
    }

    function main() {
        const doc=Document.current;
        if (!doc) throw new Error('Open a document first.');
        const selected=doc.selection.nodes.toArray();
        if (!selected.length) throw new Error('Select the wall curves first.');
        const initialHistory=doc.history.position;
        const prepared=getSources(selected);
        const loops=prepared.loops;
        const toPx=doc.unitValueConverter.getConversionFactor(UnitType.Millimetre,UnitType.Pixel);
        if (!Number.isFinite(toPx) || toPx<=0) throw new Error('Cannot convert millimetres to pixels.');
        const last=loadLastSettings(doc);
        const dlg=Dialog.create('Architecture Shadow');
        const column=dlg.addColumn();
        const group=column.addGroup('Shadow');
        const angle=group.addUnitValueEditor('Angle (°)',UnitType.Number,UnitType.Number,
            last?.angle??45,0,360).setPrecision(1).setShowPopupSlider(true)
            .setDescription('Shadow direction on the page: 0° right, 90° down, 180° left, 270° up.');
        const preset=group.addComboBox('Angle preset',
            ['Custom',...PRESET_ANGLES.map(n=>n+'°')],presetIndexForAngle(angle.value))
            .setDescription('Choose a 45° preset to fill the Angle field, or type any angle directly.');
        const length=group.addUnitValueEditor('Length on page',UnitType.Pixel,doc.units,
            Math.min(1000,Math.max(0.01,(last?.lengthMm??10)*toPx)),0.01,1000)
            .setPrecision(2).setShowPopupSlider(true)
            .setDescription('Distance from the wall to the far end of the hard shadow footprint.');
        const soft=group.addSwitch('Blur shadow edges',false)
            .setDescription('Off creates a solid shadow without blur or far-end fade.');
        const blur=group.addUnitValueEditor('Max edge softness',UnitType.Pixel,doc.units,
            Math.min(500,Math.max(0,(last?.blurMm??10)*toPx)),0,500)
            .setPrecision(2).setShowPopupSlider(true)
            .setDescription('Maximum visible blur spread at the far end of the shadow.');
        const growth=group.addUnitValueEditor('Blur growth',UnitType.Number,UnitType.Number,
            last?.growth??DEFAULT_BLUR_GROWTH,0.3,6).setPrecision(1).setShowPopupSlider(true)
            .setDescription('Below 1: blur widens early. Above 1: blur stays tight near the wall and widens later.');
        const fade=group.addUnitValueEditor('Far-end fade (%)',UnitType.Number,UnitType.Number,
            last?.fade??DEFAULT_FAR_FADE_PERCENT,0,100).setShowPopupSlider(true)
            .setDescription('Reduction of shadow density with distance from the wall; 0% leaves it uniform.');
        const opacity=group.addUnitValueEditor('Opacity (%)',UnitType.Number,UnitType.Number,
            last?.opacity??50,0,100).setShowPopupSlider(true)
            .setDescription('Overall strength of the shadow layer, after the distance fade.');
        const filled=group.addSwitch('Filled preview',false)
            .setDescription('Draw the shadow footprint as a fill while adjusting it; slower than the outline preview.');
        const previewText=group.addStaticText('Preview','Footprint only.');
        const timing=group.addStaticText('Soft render after OK','Off — solid shadow.');
        const status=group.addStaticText('Status','').setIsVisible(false);
        let rateSoft=null,rateSoftMeasured=false;
        let softFade=fade.value;
        let updating=false,lastPreviewKey=null;
        let previousAngle=angle.value,previousPreset=preset.selectedIndex;
        function updatePreview() {
            if (updating) return;
            updating=true;
            let attempted=false;
            try {
                if (preset.selectedIndex!==previousPreset && preset.selectedIndex>0)
                    angle.value=PRESET_ANGLES[preset.selectedIndex-1];
                else if (angle.value!==previousAngle)
                    preset.selectedIndex=presetIndexForAngle(angle.value);
                previousAngle=angle.value;
                previousPreset=preset.selectedIndex;
                const key=[angle.value,length.value,filled.value,
                    filled.value ? opacity.value : 0].join('|');
                const direction=angle.value*Math.PI/180;
                const px=length.value*Math.cos(direction);
                const py=length.value*Math.sin(direction);
                if (![px,py].every(Number.isFinite) || length.value<=0)
                    throw new Error('Invalid angle or length.');
                blur.isEnabled=soft.value;
                growth.isEnabled=soft.value;
                if (!soft.value) {
                    if (fade.isEnabled) softFade=fade.value;
                    fade.value=0;
                    fade.isEnabled=false;
                } else {
                    if (!fade.isEnabled) fade.value=softFade;
                    fade.isEnabled=true;
                    softFade=fade.value;
                }
                const effectiveBlur=soft.value?blur.value:0;
                if (soft.value && effectiveBlur>0 && !rateSoftMeasured) {
                    rateSoftMeasured=true;
                    try {
                        rateSoft=measureRenderRate(loops,px,py,effectiveBlur,
                            growth.value,fade.value/100);
                    } catch (e) { console.log('Blur timing sample unavailable: '+e.message); }
                }
                timing.text=!soft.value ? 'Off — solid shadow.' : effectiveBlur===0 ?
                    'Off — radius is zero.' : rateSoft===null ?
                    'Time varies with document size.' :
                    estimatedWait(loops,px,py,effectiveBlur,rateSoft);
                previewText.text=soft.value ? 'Footprint only; blur after OK.' :
                    'Footprint only; solid after OK.';
                // Blur, growth and fade do not affect the geometric footprint.
                if (key===lastPreviewKey) return;
                if (filled.value) {
                    const shape=rasteriseAdaptive(loops,px,py,0);
                    doc.clearPreviews();
                    attempted=true;
                    addBitmap(doc,prepared.parent,prepared.insertionIndex,shape,
                        shape.coverage,opacity.value,true);
                } else {
                    doc.clearPreviews();
                    attempted=true;
                    addOutlinePreview(doc,prepared.parent,prepared.insertionIndex,
                        loops,px,py);
                }
                status.isVisible=false;
                lastPreviewKey=key;
            } catch (e) {
                if (attempted) doc.clearPreviews();
                status.text='Preview: '+e.message;
                status.isVisible=true;
                lastPreviewKey=null;
            } finally { updating=false; }
        }
        dlg.onControlValueChangedHandler=updatePreview;
        let answer;
        try {
            updatePreview();
            answer=dlg.runModal();
        } finally { doc.clearPreviews(); }
        if ((answer?.value??answer)!==DialogResult.Ok.value) return;
        const r=angle.value*Math.PI/180;
        const dx=length.value*Math.cos(r),dy=length.value*Math.sin(r);
        if (![dx,dy,blur.value,opacity.value].every(Number.isFinite) || length.value<=0 || blur.value<0)
            throw new Error('Invalid shadow parameters.');
        const effectiveBlur=soft.value?blur.value:0;
        const effectiveFade=soft.value?fade.value/100:0;
        const settings={stamp:Date.now(),angle:angle.value,lengthMm:length.value/toPx,
            blurMm:blur.value/toPx,growth:growth.value,fade:soft.value?fade.value:softFade,
            opacity:opacity.value,hard:!soft.value,snap45:false};
        let spread=prepared.parent;
        while (spread && !spread.isSpreadNode) spread=spread.parent;
        rememberSettings(doc,settings,spread);
        const raster=rasteriseAdaptive(loops,dx,dy,effectiveBlur);
        const alpha=variableBlur(raster.coverage,raster.depth,raster.width,raster.height,
            effectiveBlur*raster.scale,growth.value,effectiveFade);
        try {
            addBitmap(doc,prepared.parent,prepared.insertionIndex,raster,alpha,
                opacity.value,false,settings);
            if (!saveSettingsContainer(doc,prepared.parent,settings))
                console.log('The shadow was created, but settings could not be retained in a separate document layer.');
            if (prepared.originalParent!==prepared.parent)
                removeLegacySettingsMarker(prepared.originalParent);
        }
        catch (e) {
            if (doc.history.position!==initialHistory) doc.history.position=initialHistory;
            throw e;
        }
        console.log('Architecture Shadow Soft: '+prepared.count+' curves accepted, '+prepared.skipped+
            ' skipped; '+raster.width+'×'+raster.height+' px raster at '+
            (100*raster.scale).toFixed(1)+'% resolution. Originals preserved.');
    }
    if (typeof ARCH_SHADOW_SOFT_TEST === 'function')
        ARCH_SHADOW_SOFT_TEST({getSources,settingsDescription,parseSettings,
            loadLastSettings,saveFileSettings,rememberSettings,removeLegacySettingsMarker,
            saveSettingsContainer,
            settingsContainerDescription,snapAngle,presetIndexForAngle,normalizedSettings,
            rasterise,rasteriseAdaptive,estimatePixels,
            chooseRasterScale,measureRenderRate,estimatedWait,variableBlur,inside,outlinePaths});
    else {
        try { main(); }
        catch (e) { console.log('Architecture Shadow Soft — ERROR: '+e.message); alert(e.message); }
    }
})();
