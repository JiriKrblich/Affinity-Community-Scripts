/**
 * name: Turbulent Displacement
 * description: Applies a turbulent displacement effect to selected vector curves in Affinity. Adjust the amount and size of the displacement and use the seed to generate different variations. Depending on the settings, filled shapes can develop holes and break up into smaller, individual shapes. The result is a fully editable Bézier curve. The original artwork remains untouched. Inspired by Studio Staru's SS Turbulent Displace for Adobe Illustrator.
 * version: 1.1.2
 * author: Nerdbert
 */

'use strict';

/*
 * Turbulent Trace for Affinity 3
 *
 * Applies a turbulent displacement effect to selected vector curves.
 * Inspired by Studio Staru's SS Turbulent Displace for Adobe Illustrator.
 *
 * USAGE
 * Select one or more curves and run the script.
 * Adjust the parameters using the live preview.
 * Click OK to create editable copies or Cancel to discard the preview.
 *
 * PARAMETERS
 * Amount  – Strength of the displacement.
 * Size    – Size of the waves. Smaller values create finer details.
 * Seed    – Changes the pattern. The same seed reproduces the same result.
 *
 * NOTES
 * Filled shapes can develop holes and break up into smaller shapes.
 * Expand strokes first if you want to distort their outlines.
 * The original curves remain untouched.
 * Maximum of 4,096 nodes per displacement.
 */

const MAX_NODES = 4096;

// Each shear moves along a wavefront. Its inverse is the same shear with
// negative amplitude. The field therefore has no folds, even at the seam.
function makeField(strength, wavelength, seed) {
    function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const tau = 2 * Math.PI;
    const angle = random() * tau;
    const waves = [0.48, 0.36, 0.24, 0.16].map((weight, i) => {
        const theta = angle + i * 2.4 + (random() - 0.5) * 0.5;
        return {
            nx: Math.cos(theta), ny: Math.sin(theta), phase: random() * tau,
            k: tau * 0.72 * 1.38 ** i / wavelength, amplitude: weight * strength
        };
    });

    // Transport the handle as a tangent using the derivative of each shear.
    return function warp({ x, y }, handle) {
        let dx = handle ? handle.x - x : 0, dy = handle ? handle.y - y : 0;
        for (const { nx, ny, phase, k, amplitude } of waves) {
            const t = k * (nx * x + ny * y) + phase;
            const offset = amplitude * Math.sin(t);
            x -= ny * offset;
            y += nx * offset;
            if (handle) {
                const slope = amplitude * k * Math.cos(t) * (nx * dx + ny * dy);
                dx -= ny * slope;
                dy += nx * slope;
            }
        }
        return handle ? [{ x, y }, { x: x + dx, y: y + dy }] : { x, y };
    };
}

function mix(a, b, t = 0.5) {
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

function pointAt({ start, c1, c2, end }, t) {
    const u = 1 - t, a = u ** 3, b = 3 * t * u * u, c = 3 * t * t * u, d = t ** 3;
    return {
        x: a * start.x + b * c1.x + c * c2.x + d * end.x,
        y: a * start.y + b * c1.y + c * c2.y + d * end.y
    };
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function samePoint(a, b) {
    return a.x === b.x && a.y === b.y;
}

function distort(paths, strength, wavelength, seed) {
    if (strength === 0) return paths;
    if (![strength, wavelength, seed].every(Number.isFinite) || wavelength <= 0)
        throw new Error('Ungültige Parameter.');
    const warp = makeField(strength, wavelength, seed);
    let remaining = MAX_NODES;

    function fit(s, output, depth = 0) {
        const { start: a, c1: b, c2: c, end: d } = s;
        const length = distance(a, b) + distance(b, c) + distance(c, d);
        if (!Number.isFinite(length) || depth > 24)
            throw new Error('Die Kurve enthält ungültige oder zu große Koordinaten.');
        if (remaining < 1)
            throw new RangeError('Über 4096 Knoten. Größe erhöhen oder weniger Kurven auswählen.');

        // Keep probes closer than the shortest wave to avoid aliasing.
        if (length <= wavelength * 0.6) {
            // With a retracted handle the next control point gives the
            // limiting tangent. Expose a short handle and test its error too.
            const [start, c1] = warp(a, samePoint(a, b) ? mix(a, c, 0.02) : b);
            const [end, c2] = warp(d, samePoint(d, c) ? mix(d, b, 0.02) : c);
            const candidate = { start, c1, c2, end };
            const fits = [0.25, 0.5, 0.75].every(t =>
                distance(pointAt(candidate, t), warp(pointAt(s, t))) <= 0.3);
            if (fits) {
                output.push(candidate);
                remaining--;
                return;
            }
        }

        // Exact de Casteljau split of the source cubic, never the approximation.
        const ab = mix(a, b), bc = mix(b, c), cd = mix(c, d);
        const left = mix(ab, bc), right = mix(bc, cd), mid = mix(left, right);
        fit({ start: a, c1: ab, c2: left, end: mid }, output, depth + 1);
        fit({ start: mid, c1: right, c2: cd, end: d }, output, depth + 1);
    }

    return paths.map(({ closed, segments }) => {
        const output = [];
        if (!closed) remaining--; // An open path has one more anchor than segments.
        function append(s) {
            const { start, c1, c2, end } = s;
            // Affinity returns straight lines with both handles retracted.
            if (samePoint(start, c1) && samePoint(end, c2)) {
                if (samePoint(start, end)) return;
                s = { start, c1: mix(start, end, 1 / 3), c2: mix(end, start, 1 / 3), end };
            }
            fit(s, output);
        }
        for (const s of segments) append(s);
        if (closed && segments.length) {
            const start = segments[segments.length - 1].end, end = segments[0].start;
            if (!samePoint(start, end)) append({ start, c1: start, c2: end, end });
        }
        if (!output.length) throw new Error('Die Auswahl enthält eine Kurve ohne Länge.');
        return { closed, segments: output };
    });
}

// Sample the source fill at displaced positions. Unlike transporting anchors,
// this permits several disjoint output regions to sample the same source.
function noiseField(seed) {
    const table = new Float64Array(512);
    for (let i=0; i<512; i+=2) {
        seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
        const angle = 2*Math.PI*seed/4294967296;
        table[i] = Math.cos(angle);
        table[i+1] = Math.sin(angle);
    }
    function dot(i,j,x,y) {
        let h = Math.imul(i,374761393) + Math.imul(j,668265263);
        h = Math.imul(h ^ (h>>>13),1274126177);
        const k = (h>>>23)&510;
        return table[k]*x+table[k+1]*y;
    }
    function fade(t) { return t*t*t*(t*(t*6-15)+10); }
    function layer(x,y) {
        const i=Math.floor(x), j=Math.floor(y);
        x-=i; y-=j;
        const u=fade(x), v=fade(y);
        return (1-v)*((1-u)*dot(i,j,x,y)+u*dot(i+1,j,x-1,y))
              + v*((1-u)*dot(i,j+1,x,y-1)+u*dot(i+1,j+1,x-1,y-1));
    }
    // Rotate the second octave to avoid repeated alignment with the axes.
    return (x,y) => layer(x,y)+0.48*layer(1.6*x-1.2*y+7.7,1.2*x+1.6*y-3.1);
}

function bounds(paths) {
    let l=Infinity, r=-Infinity, t=Infinity, b=-Infinity;
    for (const path of paths) for (const s of path.segments)
        for (const p of [s.start,s.c1,s.c2,s.end]) {
            l=Math.min(l,p.x); r=Math.max(r,p.x);
            t=Math.min(t,p.y); b=Math.max(b,p.y);
        }
    const span=Math.max(r-l,b-t);
    if (!(span>0 && Number.isFinite(span))) throw new Error('Ungültige Kurvengröße.');
    return {l,r,t,b,span};
}

// Bucket line segments by height. The horizontal ray uses half-open intervals
// so a shared vertex counts exactly once. Flatten only for the inside test.
function fillTest(paths, odd, box, step) {
    const bins=Array.from({length:Math.ceil((box.b-box.t)/step)+1},()=>[]);
    function edge(a,b) {
        if (a.y===b.y) return;
        const dir=a.y<b.y ? 1 : -1;
        if (dir<0) [a,b]=[b,a];
        const e={a,b,dir,slope:(b.x-a.x)/(b.y-a.y)};
        const end=Math.floor((b.y-box.t)/step);
        for (let i=Math.floor((a.y-box.t)/step);i<=end;i++) bins[i].push(e);
    }
    function flatten(a,b,c,d,depth) {
        if (depth>=14 || (samePoint(a,b) && samePoint(c,d)) ||
            Math.max(distance(b,mix(a,d,1/3)),distance(c,mix(a,d,2/3)))<step*0.08)
            return edge(a,d);
        const ab=mix(a,b), bc=mix(b,c), cd=mix(c,d);
        const left=mix(ab,bc), right=mix(bc,cd), mid=mix(left,right);
        flatten(a,ab,left,mid,depth+1);
        flatten(mid,right,cd,d,depth+1);
    }
    for (const {segments} of paths) {
        for (const s of segments) flatten(s.start,s.c1,s.c2,s.end,0);
        edge(segments[segments.length-1].end,segments[0].start);
    }
    return (x,y)=>{
        if (x<box.l || x>box.r || y<box.t || y>box.b) return false;
        let winding=0;
        for (const {a,b,dir,slope} of bins[Math.floor((y-box.t)/step)])
            if (a.y<=y && y<b.y && x<a.x+(y-a.y)*slope) winding+=dir;
        return odd ? (winding&1)!==0 : winding!==0;
    };
}

// Simplify both halves of a closed ring, then fit short, tangent-aligned
// handles. Limit their length near narrow necks and on tiny components.
function ringPath(points, step) {
    const n=points.length;
    let far=0, twiceArea=0;
    for (let i=1;i<n;i++) {
        const a=points[i-1], b=points[i], o=points[0];
        if (distance(o,b)>distance(o,points[far])) far=i;
        twiceArea+=(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
    }
    if (Math.abs(twiceArea)<2*step*step) return null;
    const anchors=[];
    function reduce(i,j) {
        const a=points[i], b=points[j%n], dx=b.x-a.x, dy=b.y-a.y;
        let max=0.46*step, split=-1;
        for (let k=i+1;k<j;k++) {
            const p=points[k], t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy);
            const error=distance(p,mix(a,b,Math.max(0,Math.min(1,t))));
            if (error>max) { max=error; split=k; }
        }
        if (split<0) anchors.push(a);
        else { reduce(i,split); reduce(split,j); }
    }
    reduce(0,far); reduce(far,n);
    const m=anchors.length;
    if (m<3) return null;
    const handles=anchors.map((p,i)=>{
        const a=anchors[(i+m-1)%m], b=anchors[(i+1)%m];
        const u=distance(p,a), v=distance(p,b), h=0.16*Math.min(u,v);
        const x=h*((p.x-a.x)/u+(b.x-p.x)/v), y=h*((p.y-a.y)/u+(b.y-p.y)/v);
        return {out:{x:p.x+x,y:p.y+y}, in:{x:p.x-x,y:p.y-y}};
    });
    return {closed:true,segments:anchors.map((start,i)=>{
        const j=(i+1)%m;
        return {start,c1:handles[i].out,c2:handles[j].in,end:anchors[j]};
    })};
}

function trace(paths, odd, field) {
    const box=bounds(paths), {step,amp,scale,noise,origin}=field;
    const inside=fillTest(paths,odd,box,step);
    const pad=Math.ceil(amp/step)+2;
    const w=Math.ceil((box.r-box.l)/step)+2*pad+1;
    const h=Math.ceil((box.b-box.t)/step)+2*pad+1;
    const left=box.l-pad*step, top=box.t-pad*step;
    const clamp=v=>Math.max(-1,Math.min(1,v));
    function filled(i,j) {
        const x=left+i*step, y=top+j*step;
        const u=(x-origin.l)/scale+0.371, v=(y-origin.t)/scale+0.825;
        return inside(x+amp*clamp(noise(u,v)),y+amp*clamp(noise(u+43.5,v+81.2)));
    }
    const samples=new Uint8Array(w*h);
    for (let j=1;j<h-1;j++) for (let i=1;i<w-1;i++) samples[j*w+i]=filled(i,j);

    // Directed marching squares. Grid edges have unique integer IDs so
    // neighbouring cells share the exact same crossing. Keep fill on the right.
    const next=new Map();
    for (let j=0;j<h-1;j++) for (let i=0;i<w-1;i++) {
        const k=j*w+i, a=samples[k], b=samples[k+1], c=samples[k+w+1], d=samples[k+w];
        if (a===b && b===c && c===d) continue;
        const ids=[2*k,2*k+3,2*(k+w),2*k+1], corners=[a,b,c,d];
        const saddle=a===c && b===d;
        const adjacent=!saddle || filled(i+0.5,j+0.5);
        for (let e=0;e<4;e++) if (corners[e] && !corners[(e+1)%4]) {
            let f=(e+(adjacent?1:3))%4;
            while (corners[f]===corners[(f+1)%4]) f=(f+1)%4;
            next.set(ids[e],ids[f]);
        }
    }
    const result=[];
    for (const first of next.keys()) {
        const points=[];
        let id=first;
        do {
            const k=id>>1, i=k%w, j=Math.floor(k/w), v=id&1;
            let lo=0, hi=1;
            for (let n=0;n<5;n++) {
                const mid=(lo+hi)/2;
                if (+filled(i+(1-v)*mid,j+v*mid)===samples[k]) lo=mid;
                else hi=mid;
            }
            const t=(lo+hi)/2;
            points.push({x:left+(i+(1-v)*t)*step,y:top+(j+v*t)*step});
            const to=next.get(id);
            if (to===undefined) throw new Error('Offene Kontur beim Nachzeichnen.');
            next.delete(id);
            id=to;
        } while (id!==first);
        const path=ringPath(points,step);
        if (path) result.push(path);
    }
    if (!result.length) throw new Error('Keine Fläche aufgelöst. Größe erhöhen oder Stärke senken.');
    return result;
}

function displace(shapes, amount, size, seed) {
    if (amount===0) return shapes.map(s=>s.paths);
    if (![amount,size,seed].every(Number.isFinite) || amount<0 || amount>60 || size<4)
        throw new Error('Ungültige Parameter.');
    const origin=bounds(shapes.flatMap(s=>s.paths));
    const scale=origin.span*size/100, amp=origin.span*amount/100;
    const field={origin,amp,scale,noise:noiseField(seed),step:origin.span/320};
    let remaining=MAX_NODES;
    return shapes.map(({paths,filled,odd})=>{
        const faces=paths.filter(p=>filled && p.closed);
        const strokes=paths.filter(p=>!filled || !p.closed);
        const out=faces.length ? trace(faces,odd,field) : [];
        if (strokes.length) out.push(...distort(strokes,amp,scale,seed));
        for (const p of out) remaining-=p.segments.length+(p.closed?0:1);
        if (remaining<0) throw new RangeError('Über 4096 Knoten. Größe erhöhen oder Stärke senken.');
        return out;
    });
}

function snapshot(doc) {
    if (!doc) throw new Error('Bitte zuerst ein Dokument öffnen.');
    const nodes = doc.selection.nodes.toArray();
    if (!nodes.length) throw new Error('Bitte eine oder mehrere Kurven auswählen.');
    const issues = [];
    for (const n of nodes) {
        if (n.isLocked) issues.push(n.description + ' – gesperrt');
        else if (!n.isPolyCurveNode || n.isArtboardEnabled || n.pictureFrameEnabled || !n.curvesInterface.isMutable)
            issues.push(n.description + ' – keine editierbare Kurve');
    }
    if (issues.length) throw new Error('Auswahl prüfen. Es wurde nichts geändert.\n' + issues.join('\n'));

    // Work in spread coordinates so even transformed objects share a field.
    // Selection comes top first, the command inserts bottom first.
    const sources = nodes.reverse().map((node,index) => {
        const original = node.polyCurve.clone();
        const transform = node.baseToSpreadTransform;
        const paths = [];
        for (const curve of original.clone().transform(transform)) {
            const segments = curve.beziers.toArray();
            if (!segments.length) throw new Error(node.description + ' – leere Teilkurve.');
            paths.push({ closed: curve.isClosed, segments });
        }
        if (!paths.length) throw new Error(node.description + ' – leere Kurve.');
        const winding = node.curvesInterface.windingOrder;
        return { node, original, paths, index, transform, inverse: node.spreadToBaseTransform,
            name: node.userDescription, copyName: (node.description || 'Kurve') + ' – Turbulent Trace',
            winding, odd: winding.value === 0, filled: !!node.brushFillDescriptor?.fill?.isVisible };
    });
    return sources;
}

function rebuild(source, paths) {
    const { CurveBuilder, PolyCurve } = require('/geometry.js');
    const poly = PolyCurve.create();
    for (const { closed, segments } of paths[source.index]) {
        const start = segments[0].start;
        const builder = CurveBuilder.create().beginXY(start.x, start.y);
        for (const { c1, c2, end } of segments)
            builder.addBezierXY(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
        if (closed) builder.close();
        poly.addCurve(builder.createCurve());
    }
    return poly.transform(source.inverse);
}

// A single native duplicate keeps each fill rule and selects all copies.
// Stage and restore within the same compound command. A separate selection
// command after commit would consume a second undo step in Affinity 3.3.4.
function duplicateMixed(sources, result) {
    const { DocumentCommand, createCompoundCommand, NodeMoveType, NodeChildType } = require('/commands.js');
    const { Selection } = require('/selections.js');
    const nodes = sources.map(s => s.node);
    const top = nodes[nodes.length - 1];
    const selection = Selection.create(top.document, nodes);
    const stage = [], restore = [];
    for (const source of sources) {
        const { node, original, name, copyName } = source;
        if (result) {
            stage.push(DocumentCommand.createSetCurves(node.curvesInterface, rebuild(source, result)));
            restore.push(DocumentCommand.createSetCurves(node.curvesInterface, original.clone()));
        }
        stage.push(DocumentCommand.createSetDescription(node.selfSelection, copyName));
        restore.push(DocumentCommand.createSetDescription(node.selfSelection, name));
    }
    const duplicate = DocumentCommand.createTransform(selection, null, { duplicateNodes: true });
    const commands = [...stage, duplicate, ...restore];
    // Keep siblings together above the originals without reparenting nested curves.
    if (nodes.every(node => node.parent?.isSameNode(top.parent)))
        commands.push(DocumentCommand.createMoveNodes(undefined, top, NodeMoveType.After, NodeChildType.Main));
    return createCompoundCommand(commands);
}

function copyCommand(sources, strength, wavelength, seed) {
    const { AddChildNodesCommandBuilder, DocumentCommand, createCompoundCommand } = require('/commands.js');
    const { PolyCurveNodeDefinition } = require('/nodes.js');
    const result = strength === 0 ? null : displace(sources, strength, wavelength, seed);
    const winding = sources[0].winding;
    if (sources.some(s => s.winding.value !== winding.value))
        return duplicateMixed(sources, result);

    const copies = AddChildNodesCommandBuilder.create();
    copies.forcePixelAlignment = false;
    for (const source of sources) {
        const { node, transform, copyName } = source;
        // Zero bypasses both coordinate transforms and the curve builder.
        const poly = result ? rebuild(source, result) : source.original.clone();
        const def = PolyCurveNodeDefinition.create(poly, node.brushFillDescriptor, node.penFillDescriptor,
            node.lineStyleDescriptor, node.transparencyFillDescriptor);
        def.transform = transform;
        def.userDescription = copyName;
        copies.addNode(def);
    }
    return createCompoundCommand([copies.createCommand(true), DocumentCommand.createSetWindingMode(undefined, winding)]);
}

function main() {
    const { Document } = require('/document.js');
    const { Dialog, DialogResult } = require('/dialog.js');
    const { UnitType } = require('/units.js');
    const doc = Document.current;
    const input = snapshot(doc);
    const dialog = Dialog.create('Turbulent Trace');
    dialog.initialWidth = 340;
    const group = dialog.addColumn().addGroup('Turbulent');
    const slider = (label, value, min, max, precision = 0) => group
        .addUnitValueEditor(label, UnitType.Number, UnitType.Number, value, min, max)
        .setPrecision(precision).setShowPopupSlider();
    const strength = slider('Stärke (%)', 8, 0, 60, 1);
    const wavelength = slider('Größe (%)', 35, 4, 100, 1);
    const seed = slider('Seed', 1, 0, 9999);
    const status = group.addStaticText('', 'OK erstellt Kurvenkopien.');
    const build = () => copyCommand(input, strength.value, wavelength.value, Math.round(seed.value));
    function preview() {
        try {
            doc.executeCommand(build(), true);
            status.text = 'OK erstellt Kurvenkopien.';
        } catch (error) {
            doc.clearPreviews();
            status.text = error instanceof RangeError ? 'Zu viele Knoten. Größe erhöhen.' : 'Vorschau nicht möglich.';
        }
    }
    dialog.onControlValueChangedHandler = preview;
    try {
        preview();
        const result = dialog.runModal();
        if ((result?.value ?? result) === DialogResult.Ok.value)
            doc.executeCommand(build(), false);
    } finally {
        doc.clearPreviews();
    }
}

if (typeof process !== 'undefined' && process.versions?.node) {
    module.exports = { distort, displace };
} else {
    try {
        main();
    } catch (error) {
        alert('Turbulent Trace\n' + error.message);
    }
}
